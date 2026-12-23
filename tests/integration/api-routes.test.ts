import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { resetRuntimeForTests, getRuntime } from "@/lib/runtime";
import { GET as getHealth } from "@/app/api/health/route";
import { GET as getPublicProfileRoute } from "@/app/api/public/profile/route";
import { POST as loginRoute } from "@/app/api/admin/auth/login/route";
import { POST as logoutRoute } from "@/app/api/admin/auth/logout/route";
import { POST as passwordRoute } from "@/app/api/admin/auth/password/route";
import {
  GET as getAdminProfileRoute,
  PUT as updateAdminProfileRoute,
} from "@/app/api/admin/profile/route";
import { POST as uploadProfileImageRoute } from "@/app/api/admin/profile/image/route";
import { GET as getMediaRoute } from "@/app/api/media/[...key]/route";
import {
  makeTestPng,
  TEST_DATABASE_URL,
  truncateSlice1Tables,
} from "./helpers/test-env";

function extractSessionCookie(res: Response, cookieName = "sheepfish_admin_session"): string | null {
  const setCookie = res.headers.get("set-cookie");
  if (!setCookie) return null;
  const match = setCookie.match(new RegExp(`${cookieName}=([^;]+)`));
  return match?.[1] ?? null;
}

describe("HTTP API Route Boundaries seam (real PostgreSQL + real local storage)", () => {
  let tempStorageDir: string;
  const savedEnv: Record<string, string | undefined> = {};

  beforeAll(async () => {
    for (const key of [
      "DATABASE_URL",
      "STORAGE_DRIVER",
      "LOCAL_STORAGE_DIR",
      "ADMIN_BOOTSTRAP_USERNAME",
      "ADMIN_BOOTSTRAP_PASSWORD",
      "COOKIE_SECURE",
    ]) {
      savedEnv[key] = process.env[key];
    }

    tempStorageDir = await fs.mkdtemp(path.join(os.tmpdir(), "sheepfish-api-storage-"));
    process.env.DATABASE_URL = TEST_DATABASE_URL;
    process.env.STORAGE_DRIVER = "local";
    process.env.LOCAL_STORAGE_DIR = tempStorageDir;
    process.env.ADMIN_BOOTSTRAP_USERNAME = "admin";
    process.env.ADMIN_BOOTSTRAP_PASSWORD = "bootstrap-password-123";
    process.env.COOKIE_SECURE = "auto";
    await resetRuntimeForTests();
    await getRuntime();
  });

  beforeEach(async () => {
    const rt = await getRuntime();
    await truncateSlice1Tables(rt.db);
    await resetRuntimeForTests();
    await getRuntime();
  });

  afterAll(async () => {
    await resetRuntimeForTests();
    await fs.rm(tempStorageDir, { recursive: true, force: true });
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });

  it("returns 200 from GET /api/health against live PostgreSQL", async () => {
    const res = await getHealth();
    expect(res.status).toBe(200);
    const json = (await res.json()) as { status: string; database: string };
    expect(json).toEqual({ status: "ok", database: "connected" });
  });

  it("rejects all unauthenticated admin API requests with 401", async () => {

    expect(
      (await getAdminProfileRoute(new NextRequest("http://127.0.0.1/api/admin/profile"))).status
    ).toBe(401);
    expect(
      (
        await updateAdminProfileRoute(
          new NextRequest("http://127.0.0.1/api/admin/profile", {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ displayName: "hacker" }),
          })
        )
      ).status
    ).toBe(401);
    expect(
      (
        await uploadProfileImageRoute(
          new NextRequest("http://127.0.0.1/api/admin/profile/image", { method: "POST" })
        )
      ).status
    ).toBe(401);
    expect(
      (
        await passwordRoute(
          new NextRequest("http://127.0.0.1/api/admin/auth/password", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ currentPassword: "a", newPassword: "new-password-123" }),
          })
        )
      ).status
    ).toBe(401);
  });

  it("sets Secure cookie automatically under HTTPS, rejects NUL bytes with field issues, and returns 404 on directory/long media keys", async () => {
    const nulLogin = await loginRoute(
      new NextRequest("http://127.0.0.1/api/admin/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: "admin\u0000", password: "x" }),
      })
    );
    expect(nulLogin.status).toBe(400);
    const nulJson = (await nulLogin.json()) as { issues?: Record<string, string> };
    expect(nulJson.issues?.username).toBeTruthy();

    const httpsLogin = await loginRoute(
      new NextRequest("https://cos.example.com/api/admin/auth/login", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-proto": "https",
        },
        body: JSON.stringify({ username: "admin", password: "bootstrap-password-123" }),
      })
    );
    expect(httpsLogin.status).toBe(200);
    const httpsCookieHeader = (httpsLogin.headers.get("set-cookie") ?? "").toLowerCase();
    expect(httpsCookieHeader).toContain("httponly");
    expect(httpsCookieHeader).toContain("samesite=lax");
    expect(httpsCookieHeader).toContain("secure");

    const token1 = extractSessionCookie(httpsLogin);
    expect(token1).toBeTruthy();

    const nulProfile = await updateAdminProfileRoute(
      new NextRequest("http://127.0.0.1/api/admin/profile", {
        method: "PUT",
        headers: {
          "content-type": "application/json",
          cookie: `sheepfish_admin_session=${token1}`,
        },
        body: JSON.stringify({ displayName: "bad\u0000name" }),
      })
    );
    expect(nulProfile.status).toBe(400);

    const updateRes = await updateAdminProfileRoute(
      new NextRequest("http://127.0.0.1/api/admin/profile", {
        method: "PUT",
        headers: {
          "content-type": "application/json",
          cookie: `sheepfish_admin_session=${token1}`,
        },
        body: JSON.stringify({
          displayName: "羊鱼次元衣橱",
          douyinHandle: "@sheepfish",
          announcement: "暑期漫展档期开放",
          qqNumber: "888888",
          wechatId: "sheepfish_cos",
          defaultWatermarkText: "抖音@sheepfish",
        }),
      })
    );
    expect(updateRes.status).toBe(200);

    const png = await makeTestPng(64, 64);
    const formData = new FormData();
    formData.append("slot", "avatar");
    formData.append("file", new File([new Uint8Array(png)], "avatar.png", { type: "image/png" }));

    const uploadRes = await uploadProfileImageRoute(
      new NextRequest("http://127.0.0.1/api/admin/profile/image", {
        method: "POST",
        headers: { cookie: `sheepfish_admin_session=${token1}` },
        body: formData,
      })
    );
    expect(uploadRes.status).toBe(200);
    const uploadJson = (await uploadRes.json()) as { profile: { avatarUrl: string } };

    const mediaKeyParts = uploadJson.profile.avatarUrl.replace(/^\/api\/media\//, "").split("/");
    const mediaRes = await getMediaRoute(
      new NextRequest(`http://127.0.0.1${uploadJson.profile.avatarUrl}`),
      { params: Promise.resolve({ key: mediaKeyParts }) }
    );
    expect(mediaRes.status).toBe(200);
    expect(mediaRes.headers.get("content-type")).toBe("image/webp");

    // Directory and overlong keys must return 404, never 500
    const dirRes = await getMediaRoute(new NextRequest("http://127.0.0.1/api/media/profile"), {
      params: Promise.resolve({ key: ["profile"] }),
    });
    expect(dirRes.status).toBe(404);

    const longRes = await getMediaRoute(
      new NextRequest(`http://127.0.0.1/api/media/${"a".repeat(300)}.webp`),
      { params: Promise.resolve({ key: [`${"a".repeat(300)}.webp`] }) }
    );
    expect(longRes.status).toBe(404);

    // Public profile exposes sanitized projection only
    const publicRes = await getPublicProfileRoute();
    expect(publicRes.status).toBe(200);
    const publicJson = (await publicRes.json()) as Record<string, unknown>;
    expect(publicJson.displayName).toBe("羊鱼次元衣橱");
    expect(publicJson.defaultWatermarkText).toBeUndefined();
    expect(publicJson.avatarObjectKey).toBeUndefined();

    // Password change rotates token and revokes token1 immediately
    const pwRes = await passwordRoute(
      new NextRequest("http://127.0.0.1/api/admin/auth/password", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: `sheepfish_admin_session=${token1}`,
        },
        body: JSON.stringify({
          currentPassword: "bootstrap-password-123",
          newPassword: "rotated-password-999",
        }),
      })
    );
    expect(pwRes.status).toBe(200);
    const token2 = extractSessionCookie(pwRes);
    expect(token2).toBeTruthy();
    expect(token2).not.toBe(token1);

    expect(
      (
        await getAdminProfileRoute(
          new NextRequest("http://127.0.0.1/api/admin/profile", {
            headers: { cookie: `sheepfish_admin_session=${token1}` },
          })
        )
      ).status
    ).toBe(401);

    expect(
      (
        await getAdminProfileRoute(
          new NextRequest("http://127.0.0.1/api/admin/profile", {
            headers: { cookie: `sheepfish_admin_session=${token2}` },
          })
        )
      ).status
    ).toBe(200);

    await logoutRoute(
      new NextRequest("http://127.0.0.1/api/admin/auth/logout", {
        method: "POST",
        headers: { cookie: `sheepfish_admin_session=${token2}` },
      })
    );
    expect(
      (
        await getAdminProfileRoute(
          new NextRequest("http://127.0.0.1/api/admin/profile", {
            headers: { cookie: `sheepfish_admin_session=${token2}` },
          })
        )
      ).status
    ).toBe(401);
  });
});
