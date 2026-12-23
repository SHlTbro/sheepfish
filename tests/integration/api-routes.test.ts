import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { NextRequest } from "next/server";
import { sql } from "drizzle-orm";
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
import { TEST_DATABASE_URL } from "./helpers/test-env";

function extractSessionCookie(res: Response, cookieName = "sheepfish_admin_session"): string | null {
  const setCookie = res.headers.get("set-cookie");
  if (!setCookie) return null;
  const match = setCookie.match(new RegExp(`${cookieName}=([^;]+)`));
  return match?.[1] ?? null;
}

describe("HTTP API Route Boundaries seam (real PostgreSQL + real local storage)", () => {
  let tempStorageDir: string;

  beforeAll(async () => {
    tempStorageDir = await fs.mkdtemp(path.join(os.tmpdir(), "sheepfish-api-storage-"));
    process.env.DATABASE_URL = TEST_DATABASE_URL;
    process.env.STORAGE_DRIVER = "local";
    process.env.LOCAL_STORAGE_DIR = tempStorageDir;
    process.env.ADMIN_BOOTSTRAP_USERNAME = "admin";
    process.env.ADMIN_BOOTSTRAP_PASSWORD = "bootstrap-password-123";
    await resetRuntimeForTests();
    await getRuntime();
  });

  beforeEach(async () => {
    const rt = await getRuntime();
    await rt.db.execute(
      sql`TRUNCATE TABLE admin_sessions, admin_users, owner_profile RESTART IDENTITY CASCADE`
    );
    await resetRuntimeForTests();
    await getRuntime();
  });

  afterAll(async () => {
    await resetRuntimeForTests();
    await fs.rm(tempStorageDir, { recursive: true, force: true });
  });

  it("returns 200 from GET /api/health against live PostgreSQL", async () => {
    const res = await getHealth();
    expect(res.status).toBe(200);
    const json = (await res.json()) as { status: string; database: string };
    expect(json).toEqual({ status: "ok", database: "connected" });
  });

  it("rejects unauthenticated requests to all admin API endpoints with 401", async () => {
    const profileGet = await getAdminProfileRoute(
      new NextRequest("http://127.0.0.1/api/admin/profile")
    );
    expect(profileGet.status).toBe(401);

    const profilePut = await updateAdminProfileRoute(
      new NextRequest("http://127.0.0.1/api/admin/profile", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ displayName: "hacker" }),
      })
    );
    expect(profilePut.status).toBe(401);

    const imagePost = await uploadProfileImageRoute(
      new NextRequest("http://127.0.0.1/api/admin/profile/image", {
        method: "POST",
      })
    );
    expect(imagePost.status).toBe(401);

    const passwordPost = await passwordRoute(
      new NextRequest("http://127.0.0.1/api/admin/auth/password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ currentPassword: "a", newPassword: "new-password-123" }),
      })
    );
    expect(passwordPost.status).toBe(401);
  });

  it("completes login -> edit profile -> upload WebP image -> public sanitized read -> password rotation -> 401 on old token", async () => {
    // Bad login returns 401
    const badLogin = await loginRoute(
      new NextRequest("http://127.0.0.1/api/admin/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: "admin", password: "wrong-password" }),
      })
    );
    expect(badLogin.status).toBe(401);

    // Valid login sets HttpOnly cookie
    const goodLogin = await loginRoute(
      new NextRequest("http://127.0.0.1/api/admin/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: "admin", password: "bootstrap-password-123" }),
      })
    );
    expect(goodLogin.status).toBe(200);
    const setCookieHeader = goodLogin.headers.get("set-cookie") ?? "";
    expect(setCookieHeader.toLowerCase()).toContain("httponly");
    expect(setCookieHeader.toLowerCase()).toContain("samesite=lax");
    const token1 = extractSessionCookie(goodLogin);
    expect(token1).toBeTruthy();

    // Update profile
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

    // Upload real PNG avatar and verify served as WebP via GET /api/media/[...key]
    const png = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 200, g: 70, b: 120 } },
    })
      .png()
      .toBuffer();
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
    expect(uploadJson.profile.avatarUrl).toMatch(/^\/api\/media\/profile\/avatar\/.+\.webp$/);

    const mediaKeyParts = uploadJson.profile.avatarUrl.replace(/^\/api\/media\//, "").split("/");
    const mediaRes = await getMediaRoute(
      new NextRequest(`http://127.0.0.1${uploadJson.profile.avatarUrl}`),
      { params: Promise.resolve({ key: mediaKeyParts }) }
    );
    expect(mediaRes.status).toBe(200);
    expect(mediaRes.headers.get("content-type")).toBe("image/webp");

    // Spoofed non-image upload rejected with 400
    const badForm = new FormData();
    badForm.append("slot", "qqQr");
    badForm.append("file", new File(["not an image"], "fake.png", { type: "image/png" }));
    const badUpload = await uploadProfileImageRoute(
      new NextRequest("http://127.0.0.1/api/admin/profile/image", {
        method: "POST",
        headers: { cookie: `sheepfish_admin_session=${token1}` },
        body: badForm,
      })
    );
    expect(badUpload.status).toBe(400);

    // Public profile exposes sanitized projection only
    const publicRes = await getPublicProfileRoute();
    expect(publicRes.status).toBe(200);
    const publicJson = (await publicRes.json()) as Record<string, unknown>;
    expect(publicJson.displayName).toBe("羊鱼次元衣橱");
    expect(publicJson.avatarUrl).toBe(uploadJson.profile.avatarUrl);
    expect(publicJson.defaultWatermarkText).toBeUndefined();
    expect(publicJson.avatarObjectKey).toBeUndefined();

    // Change password rotates token and invalidates token1 immediately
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

    const oldTokenCheck = await getAdminProfileRoute(
      new NextRequest("http://127.0.0.1/api/admin/profile", {
        headers: { cookie: `sheepfish_admin_session=${token1}` },
      })
    );
    expect(oldTokenCheck.status).toBe(401);

    const newTokenCheck = await getAdminProfileRoute(
      new NextRequest("http://127.0.0.1/api/admin/profile", {
        headers: { cookie: `sheepfish_admin_session=${token2}` },
      })
    );
    expect(newTokenCheck.status).toBe(200);

    // Logout revokes token2
    const logoutRes = await logoutRoute(
      new NextRequest("http://127.0.0.1/api/admin/auth/logout", {
        method: "POST",
        headers: { cookie: `sheepfish_admin_session=${token2}` },
      })
    );
    expect(logoutRes.status).toBe(200);

    const afterLogoutCheck = await getAdminProfileRoute(
      new NextRequest("http://127.0.0.1/api/admin/profile", {
        headers: { cookie: `sheepfish_admin_session=${token2}` },
      })
    );
    expect(afterLogoutCheck.status).toBe(401);
  });
});
