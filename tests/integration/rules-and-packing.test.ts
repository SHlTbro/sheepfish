import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  createPackingStep,
  createRuleSection,
  deletePackingStep,
  deleteRuleSection,
  deleteUnreferencedPackingImage,
  ensureDefaultRulesAndPacking,
  listAdminPackingSteps,
  listAdminRuleSections,
  listPublicPackingSteps,
  listPublicRuleSections,
  updatePackingStep,
  updateRuleSection,
  uploadPackingImage,
} from "@/domain/rules";
import {
  computeNextSortOrder,
  computeSwapSortOrders,
  parseSortOrderInput,
} from "@/lib/admin-order";
import { getRuntime, resetRuntimeForTests } from "@/lib/runtime";
import { POST as loginRoute } from "@/app/api/admin/auth/login/route";
import { GET as getMediaRoute } from "@/app/api/media/[...key]/route";
import { GET as getPublicRulesRoute } from "@/app/api/public/rules/route";
import { GET as getPublicPackingRoute } from "@/app/api/public/packing/route";
import {
  GET as getAdminRulesRoute,
  POST as createAdminRuleRoute,
} from "@/app/api/admin/rules/route";
import {
  DELETE as deleteAdminRuleRoute,
  PUT as updateAdminRuleRoute,
} from "@/app/api/admin/rules/[id]/route";
import {
  GET as getAdminPackingRoute,
  POST as createAdminPackingRoute,
} from "@/app/api/admin/packing/route";
import {
  DELETE as deleteAdminPackingRoute,
  PUT as updateAdminPackingRoute,
} from "@/app/api/admin/packing/[id]/route";
import {
  DELETE as deletePackingImageRoute,
  POST as uploadPackingImageRoute,
} from "@/app/api/admin/packing/image/route";
import {
  createTestContext,
  makeTestPng,
  TEST_DATABASE_URL,
  truncateSlice1Tables,
  type TestContext,
} from "./helpers/test-env";

function extractSessionCookie(res: Response, cookieName = "sheepfish_admin_session"): string | null {
  const setCookie = res.headers.get("set-cookie");
  if (!setCookie) return null;
  const match = setCookie.match(new RegExp(`${cookieName}=([^;]+)`));
  return match?.[1] ?? null;
}

describe("Rules & Packing domain seam (real PostgreSQL + real local storage)", () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  beforeEach(async () => {
    await ctx.resetDb();
  });

  afterAll(async () => {
    await ctx.cleanup();
  });

  it("seeds default 7 Rule Sections and 5 Packing Steps idempotently without overwriting edits or re-inserting deleted/disabled cards", async () => {
    const first = await ensureDefaultRulesAndPacking(ctx.db);
    expect(first).toBe(true);

    const [second, third] = await Promise.all([
      ensureDefaultRulesAndPacking(ctx.db),
      ensureDefaultRulesAndPacking(ctx.db),
    ]);
    expect(second).toBe(false);
    expect(third).toBe(false);

    const initialRules = await listAdminRuleSections(ctx.db);
    const initialSteps = await listAdminPackingSteps(ctx.db);
    expect(initialRules).toHaveLength(7);
    expect(initialSteps).toHaveLength(5);

    const categories = new Set(initialRules.map((r) => r.category));
    expect(categories).toEqual(
      new Set(["hygiene", "unboxing", "deposit", "cleaning", "damage", "overdue"])
    );

    const firstRule = initialRules[0];
    const secondRule = initialRules[1];
    const firstStep = initialSteps[0];
    expect(firstRule).toBeDefined();
    expect(secondRule).toBeDefined();
    expect(firstStep).toBeDefined();
    if (!firstRule || !secondRule || !firstStep) return;

    const edited = await updateRuleSection({
      db: ctx.db,
      id: firstRule.id,
      input: {
        category: firstRule.category,
        title: "自定义卫生声明",
        items: ["一客一洗并高温蒸汽护理"],
        isPublished: true,
        sortOrder: firstRule.sortOrder,
      },
    });
    expect(edited.ok).toBe(true);

    const disabled = await updateRuleSection({
      db: ctx.db,
      id: secondRule.id,
      input: {
        category: secondRule.category,
        title: secondRule.title,
        items: secondRule.items,
        isPublished: false,
        sortOrder: secondRule.sortOrder,
      },
    });
    expect(disabled.ok).toBe(true);

    const deleted = await deletePackingStep({
      db: ctx.db,
      storage: ctx.storage,
      id: firstStep.id,
    });
    expect(deleted.ok).toBe(true);

    const rerun = await ensureDefaultRulesAndPacking(ctx.db);
    expect(rerun).toBe(false);

    const afterRules = await listAdminRuleSections(ctx.db);
    const afterSteps = await listAdminPackingSteps(ctx.db);
    expect(afterRules).toHaveLength(7);
    expect(afterRules.find((r) => r.id === firstRule.id)?.title).toBe("自定义卫生声明");
    expect(afterRules.find((r) => r.id === secondRule.id)?.isPublished).toBe(false);
    expect(afterSteps).toHaveLength(4);
    expect(afterSteps.find((s) => s.id === firstStep.id)).toBeUndefined();
  });

  it("supports Rule Section CRUD, ordering, published-only public filtering, and strict input validation", async () => {
    await ensureDefaultRulesAndPacking(ctx.db);

    const createdHidden = await createRuleSection({
      db: ctx.db,
      input: {
        category: "other",
        title: "隐藏内部草稿规则",
        items: ["仅管理员可见的草稿条款"],
        isPublished: false,
        sortOrder: 1,
      },
    });
    expect(createdHidden.ok).toBe(true);
    if (!createdHidden.ok) return;

    const createdVisible = await createRuleSection({
      db: ctx.db,
      input: {
        category: "hygiene",
        title: "置顶特别提醒",
        items: ["收到先录视频", "切勿机洗"],
        isPublished: true,
        sortOrder: 5,
      },
    });
    expect(createdVisible.ok).toBe(true);
    if (!createdVisible.ok) return;

    const publicRules = await listPublicRuleSections(ctx.db);
    expect(publicRules[0]?.title).toBe("置顶特别提醒");
    expect(publicRules.some((r) => r.id === createdHidden.rule.id)).toBe(false);

    const adminRules = await listAdminRuleSections(ctx.db);
    expect(adminRules.some((r) => r.id === createdHidden.rule.id)).toBe(true);

    const emptyTitle = await createRuleSection({
      db: ctx.db,
      input: {
        category: "other",
        title: "   ",
        items: ["条款"],
        isPublished: true,
        sortOrder: 10,
      },
    });
    expect(emptyTitle.ok).toBe(false);
    if (!emptyTitle.ok) {
      expect(emptyTitle.code).toBe("VALIDATION_ERROR");
      expect(emptyTitle.issues.title).toBeTruthy();
    }

    const emptyItems = await createRuleSection({
      db: ctx.db,
      input: {
        category: "other",
        title: "无条款规则",
        items: [],
        isPublished: true,
        sortOrder: 10,
      },
    });
    expect(emptyItems.ok).toBe(false);
    if (!emptyItems.ok) {
      expect(emptyItems.code).toBe("VALIDATION_ERROR");
      expect(emptyItems.issues.items).toBeTruthy();
    }

    const nulTitle = await createRuleSection({
      db: ctx.db,
      input: {
        category: "other",
        title: "bad\u0000rule",
        items: ["ok"],
        isPublished: true,
        sortOrder: 10,
      },
    });
    expect(nulTitle.ok).toBe(false);

    const removed = await deleteRuleSection({ db: ctx.db, id: createdVisible.rule.id });
    expect(removed.ok).toBe(true);
    const missing = await deleteRuleSection({ db: ctx.db, id: 999999 });
    expect(missing).toEqual({ ok: false, code: "NOT_FOUND" });
  });

  it("supports Packing Step CRUD, strips internal objectKeys publicly, cleans up removed/deleted photos from storage, and rejects unsafe URLs", async () => {
    await ensureDefaultRulesAndPacking(ctx.db);

    const png1 = await makeTestPng(80, 80, { r: 220, g: 80, b: 120 });
    const png2 = await makeTestPng(80, 80, { r: 80, g: 160, b: 220 });
    const coverPng = await makeTestPng(80, 80, { r: 100, g: 200, b: 120 });

    const photo1 = await uploadPackingImage({ storage: ctx.storage, buffer: png1, kind: "step" });
    const photo2 = await uploadPackingImage({ storage: ctx.storage, buffer: png2, kind: "step" });
    const cover = await uploadPackingImage({ storage: ctx.storage, buffer: coverPng, kind: "cover" });
    expect(photo1.ok && photo2.ok && cover.ok).toBe(true);
    if (!photo1.ok || !photo2.ok || !cover.ok) return;

    const badJsUrl = await createPackingStep({
      db: ctx.db,
      input: {
        title: "恶意链接测试",
        description: "desc",
        checklistTip: null,
        photos: [],
        videoLinks: [
          {
            platform: "douyin",
            title: "XSS 视频",
            url: "javascript:alert(1)",
            shareToken: "",
            coverImageUrl: null,
            coverObjectKey: null,
          },
        ],
        isPublished: true,
        sortOrder: 1,
      },
    });
    expect(badJsUrl.ok).toBe(false);
    if (!badJsUrl.ok) {
      expect(badJsUrl.code).toBe("VALIDATION_ERROR");
    }

    const badObjectKey = await createPackingStep({
      db: ctx.db,
      input: {
        title: "越权对象键",
        description: "desc",
        checklistTip: null,
        photos: [
          {
            url: "/api/media/profile/avatar/stolen.webp",
            objectKey: "profile/avatar/stolen.webp",
          },
        ],
        videoLinks: [],
        isPublished: true,
        sortOrder: 1,
      },
    });
    expect(badObjectKey.ok).toBe(false);

    const created = await createPackingStep({
      db: ctx.db,
      input: {
        title: "重工大裙撑折叠示范",
        description: "按 8 字折叠法收进专用收纳袋",
        checklistTip: "裙撑钢圈无弯折并套好收纳袋",
        photos: [
          { url: photo1.publicUrl, objectKey: photo1.key },
          { url: photo2.publicUrl, objectKey: photo2.key },
        ],
        videoLinks: [
          {
            platform: "douyin",
            title: "30 秒学会 8 字叠裙撑",
            url: "https://v.douyin.com/example-step/",
            shareToken: "0.28 复制打开抖音，看看【羊鱼打包示范】",
            coverImageUrl: cover.publicUrl,
            coverObjectKey: cover.key,
          },
        ],
        isPublished: true,
        sortOrder: 2,
      },
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const publicSteps = await listPublicPackingSteps(ctx.db);
    const pubMatch = publicSteps.find((s) => s.id === created.step.id);
    expect(pubMatch).toBeDefined();
    expect(pubMatch?.photos).toEqual([{ url: photo1.publicUrl }, { url: photo2.publicUrl }]);
    expect(pubMatch?.videoLinks).toEqual([
      {
        platform: "douyin",
        title: "30 秒学会 8 字叠裙撑",
        url: "https://v.douyin.com/example-step/",
        shareToken: "0.28 复制打开抖音，看看【羊鱼打包示范】",
        coverImageUrl: cover.publicUrl,
      },
    ]);
    expect(JSON.stringify(pubMatch)).not.toContain("objectKey");
    expect(JSON.stringify(pubMatch)).not.toContain("ObjectKey");

    const updated = await updatePackingStep({
      db: ctx.db,
      storage: ctx.storage,
      id: created.step.id,
      input: {
        title: created.step.title,
        description: created.step.description,
        checklistTip: created.step.checklistTip,
        photos: [{ url: photo2.publicUrl, objectKey: photo2.key }],
        videoLinks: created.step.videoLinks,
        isPublished: false,
        sortOrder: 2,
      },
    });
    expect(updated.ok).toBe(true);
    expect(await ctx.storage.getObject(photo1.key)).toBeNull();
    expect(await ctx.storage.getObject(photo2.key)).not.toBeNull();
    expect(await ctx.storage.getObject(cover.key)).not.toBeNull();

    const afterUnpublish = await listPublicPackingSteps(ctx.db);
    expect(afterUnpublish.some((s) => s.id === created.step.id)).toBe(false);

    const deleted = await deletePackingStep({
      db: ctx.db,
      storage: ctx.storage,
      id: created.step.id,
    });
    expect(deleted.ok).toBe(true);
    expect(await ctx.storage.getObject(photo2.key)).toBeNull();
    expect(await ctx.storage.getObject(cover.key)).toBeNull();
  });
});

describe("Rules & Packing HTTP API Route Boundaries seam (real PostgreSQL + real local storage)", () => {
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

    tempStorageDir = await fs.mkdtemp(path.join(os.tmpdir(), "sheepfish-rules-api-storage-"));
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

  it("rejects all unauthenticated admin rules and packing endpoints with 401", async () => {
    expect(
      (await getAdminRulesRoute(new NextRequest("http://127.0.0.1/api/admin/rules"))).status
    ).toBe(401);
    expect(
      (
        await createAdminRuleRoute(
          new NextRequest("http://127.0.0.1/api/admin/rules", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({}),
          })
        )
      ).status
    ).toBe(401);
    expect(
      (
        await updateAdminRuleRoute(
          new NextRequest("http://127.0.0.1/api/admin/rules/1", {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({}),
          }),
          { params: Promise.resolve({ id: "1" }) }
        )
      ).status
    ).toBe(401);
    expect(
      (
        await deleteAdminRuleRoute(
          new NextRequest("http://127.0.0.1/api/admin/rules/1", { method: "DELETE" }),
          { params: Promise.resolve({ id: "1" }) }
        )
      ).status
    ).toBe(401);
    expect(
      (await getAdminPackingRoute(new NextRequest("http://127.0.0.1/api/admin/packing"))).status
    ).toBe(401);
    expect(
      (
        await createAdminPackingRoute(
          new NextRequest("http://127.0.0.1/api/admin/packing", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({}),
          })
        )
      ).status
    ).toBe(401);
    expect(
      (
        await updateAdminPackingRoute(
          new NextRequest("http://127.0.0.1/api/admin/packing/1", {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({}),
          }),
          { params: Promise.resolve({ id: "1" }) }
        )
      ).status
    ).toBe(401);
    expect(
      (
        await deleteAdminPackingRoute(
          new NextRequest("http://127.0.0.1/api/admin/packing/1", { method: "DELETE" }),
          { params: Promise.resolve({ id: "1" }) }
        )
      ).status
    ).toBe(401);
    expect(
      (
        await uploadPackingImageRoute(
          new NextRequest("http://127.0.0.1/api/admin/packing/image", { method: "POST" })
        )
      ).status
    ).toBe(401);
  });

  it("handles full admin CRUD, validation errors (400), WebP image upload/cleanup, and sanitized public responses", async () => {
    const loginRes = await loginRoute(
      new NextRequest("http://127.0.0.1/api/admin/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: "admin", password: "bootstrap-password-123" }),
      })
    );
    expect(loginRes.status).toBe(200);
    const token = extractSessionCookie(loginRes);
    expect(token).toBeTruthy();
    const authHeaders = {
      "content-type": "application/json",
      cookie: `sheepfish_admin_session=${token}`,
    };

    const initPublicRules = await getPublicRulesRoute();
    expect(initPublicRules.status).toBe(200);
    const initRulesBody = (await initPublicRules.json()) as { rules: Array<{ id: number }> };
    expect(initRulesBody.rules).toHaveLength(7);

    const initPublicPacking = await getPublicPackingRoute();
    expect(initPublicPacking.status).toBe(200);
    const initPackingBody = (await initPublicPacking.json()) as { steps: Array<{ id: number }> };
    expect(initPackingBody.steps).toHaveLength(5);

    const badRuleRes = await createAdminRuleRoute(
      new NextRequest("http://127.0.0.1/api/admin/rules", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          category: "other",
          title: "",
          items: [],
          isPublished: true,
          sortOrder: 0,
        }),
      })
    );
    expect(badRuleRes.status).toBe(400);
    const badRuleJson = (await badRuleRes.json()) as { issues?: Record<string, string> };
    expect(badRuleJson.issues?.title).toBeTruthy();
    expect(badRuleJson.issues?.items).toBeTruthy();

    const createHiddenRule = await createAdminRuleRoute(
      new NextRequest("http://127.0.0.1/api/admin/rules", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          category: "other",
          title: "停用规则不应外泄",
          items: ["仅内部可见"],
          isPublished: false,
          sortOrder: 0,
        }),
      })
    );
    expect(createHiddenRule.status).toBe(201);

    const publicRulesAfterHidden = await getPublicRulesRoute();
    const publicRulesText = await publicRulesAfterHidden.text();
    expect(publicRulesText).not.toContain("停用规则不应外泄");

    const badIdRes = await updateAdminRuleRoute(
      new NextRequest("http://127.0.0.1/api/admin/rules/not-a-number", {
        method: "PUT",
        headers: authHeaders,
        body: JSON.stringify({
          category: "other",
          title: "x",
          items: ["y"],
          isPublished: true,
          sortOrder: 0,
        }),
      }),
      { params: Promise.resolve({ id: "not-a-number" }) }
    );
    expect(badIdRes.status).toBe(400);

    const badJsVideoRes = await createAdminPackingRoute(
      new NextRequest("http://127.0.0.1/api/admin/packing", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          title: "非法外链",
          description: "说明",
          checklistTip: null,
          photos: [],
          videoLinks: [
            {
              platform: "douyin",
              title: "bad",
              url: "javascript:alert(1)",
              shareToken: "",
              coverImageUrl: null,
              coverObjectKey: null,
            },
          ],
          isPublished: true,
          sortOrder: 1,
        }),
      })
    );
    expect(badJsVideoRes.status).toBe(400);

    const badUploadForm = new FormData();
    badUploadForm.append(
      "file",
      new File([new TextEncoder().encode("not an image")], "evil.png", { type: "image/png" })
    );
    const badUploadRes = await uploadPackingImageRoute(
      new NextRequest("http://127.0.0.1/api/admin/packing/image", {
        method: "POST",
        headers: { cookie: `sheepfish_admin_session=${token}` },
        body: badUploadForm,
      })
    );
    expect(badUploadRes.status).toBe(400);

    const png = await makeTestPng(100, 100);
    const goodUploadForm = new FormData();
    goodUploadForm.append("kind", "step");
    goodUploadForm.append(
      "file",
      new File([new Uint8Array(png)], "step.png", { type: "image/png" })
    );
    const uploadRes = await uploadPackingImageRoute(
      new NextRequest("http://127.0.0.1/api/admin/packing/image", {
        method: "POST",
        headers: { cookie: `sheepfish_admin_session=${token}` },
        body: goodUploadForm,
      })
    );
    expect(uploadRes.status).toBe(200);
    const uploaded = (await uploadRes.json()) as { url: string; objectKey: string };
    expect(uploaded.objectKey.startsWith("packing/step/")).toBe(true);

    const createdStepRes = await createAdminPackingRoute(
      new NextRequest("http://127.0.0.1/api/admin/packing", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          title: "API 新增步骤",
          description: "API 步骤说明",
          checklistTip: "API 自检项",
          photos: [{ url: uploaded.url, objectKey: uploaded.objectKey }],
          videoLinks: [
            {
              platform: "xiaohongshu",
              title: "小红书装箱笔记",
              url: "https://www.xiaohongshu.com/explore/example123",
              shareToken: "复制打开小红书查看装箱教程",
              coverImageUrl: null,
              coverObjectKey: null,
            },
          ],
          isPublished: true,
          sortOrder: 3,
        }),
      })
    );
    expect(createdStepRes.status).toBe(201);
    const createdStepJson = (await createdStepRes.json()) as { step: { id: number } };

    const publicPackingRes = await getPublicPackingRoute();
    const publicPackingText = await publicPackingRes.text();
    expect(publicPackingText).toContain("API 新增步骤");
    expect(publicPackingText).toContain(uploaded.url);
    expect(publicPackingText).not.toContain("objectKey");
    expect(publicPackingText).not.toContain("coverObjectKey");

    const mediaKeyParts = uploaded.objectKey.split("/");
    const mediaBeforeDelete = await getMediaRoute(
      new NextRequest(`http://127.0.0.1${uploaded.url}`),
      { params: Promise.resolve({ key: mediaKeyParts }) }
    );
    expect(mediaBeforeDelete.status).toBe(200);

    const deleteStepRes = await deleteAdminPackingRoute(
      new NextRequest(`http://127.0.0.1/api/admin/packing/${createdStepJson.step.id}`, {
        method: "DELETE",
        headers: { cookie: `sheepfish_admin_session=${token}` },
      }),
      { params: Promise.resolve({ id: String(createdStepJson.step.id) }) }
    );
    expect(deleteStepRes.status).toBe(200);

    const mediaAfterDelete = await getMediaRoute(
      new NextRequest(`http://127.0.0.1${uploaded.url}`),
      { params: Promise.resolve({ key: mediaKeyParts }) }
    );
    expect(mediaAfterDelete.status).toBe(404);
  });

  it("blocks control chars, data: URLs, /api/media traversal, cross-folder keys, self-deletion on leading slash, cross-step deletion, and cleans unreferenced draft images", async () => {
    expect(
      (
        await deletePackingImageRoute(
          new NextRequest("http://127.0.0.1/api/admin/packing/image", {
            method: "DELETE",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ objectKey: "packing/step/test.webp" }),
          })
        )
      ).status
    ).toBe(401);

    const loginRes = await loginRoute(
      new NextRequest("http://127.0.0.1/api/admin/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: "admin", password: "bootstrap-password-123" }),
      })
    );
    const token = extractSessionCookie(loginRes)!;
    const authHeaders = {
      "content-type": "application/json",
      cookie: `sheepfish_admin_session=${token}`,
    };

    const badPayloads = [
      {
        title: "data URI",
        description: "desc",
        photos: [],
        videoLinks: [
          {
            platform: "douyin",
            title: "bad",
            url: "data:text/html,<script>alert(1)</script>",
            shareToken: "",
            coverImageUrl: null,
            coverObjectKey: null,
          },
        ],
      },
      {
        title: "CRLF video URL",
        description: "desc",
        photos: [],
        videoLinks: [
          {
            platform: "douyin",
            title: "bad",
            url: "https://example.com/foo\r\nbar",
            shareToken: "",
            coverImageUrl: null,
            coverObjectKey: null,
          },
        ],
      },
      {
        title: "Tab scheme URL",
        description: "desc",
        photos: [],
        videoLinks: [
          {
            platform: "douyin",
            title: "bad",
            url: "ht\ttp://example.com/foo",
            shareToken: "",
            coverImageUrl: null,
            coverObjectKey: null,
          },
        ],
      },
      {
        title: "Media traversal",
        description: "desc",
        photos: [
          {
            url: "/api/media/../../admin/rules",
            objectKey: "packing/step/test.webp",
          },
        ],
        videoLinks: [],
      },
      {
        title: "Wrong folder image",
        description: "desc",
        photos: [
          {
            url: "/api/media/profile/avatar/other.webp",
            objectKey: "packing/step/test.webp",
          },
        ],
        videoLinks: [],
      },
      {
        title: "Step key in cover field",
        description: "desc",
        photos: [],
        videoLinks: [
          {
            platform: "douyin",
            title: "wrong folder",
            url: "https://v.douyin.com/ok",
            shareToken: "",
            coverImageUrl: "/api/media/packing/step/a.webp",
            coverObjectKey: "packing/step/a.webp",
          },
        ],
      },
    ];

    for (const badPayload of badPayloads) {
      const res = await createAdminPackingRoute(
        new NextRequest("http://127.0.0.1/api/admin/packing", {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify(badPayload),
        })
      );
      expect(res.status).toBe(400);
    }

    const png = await makeTestPng(80, 80);
    const form = new FormData();
    form.append("kind", "step");
    form.append("file", new File([new Uint8Array(png)], "s.png", { type: "image/png" }));
    const upRes = await uploadPackingImageRoute(
      new NextRequest("http://127.0.0.1/api/admin/packing/image", {
        method: "POST",
        headers: { cookie: `sheepfish_admin_session=${token}` },
        body: form,
      })
    );
    expect(upRes.status).toBe(200);
    const uploaded = (await upRes.json()) as { url: string; objectKey: string };

    const stepARes = await createAdminPackingRoute(
      new NextRequest("http://127.0.0.1/api/admin/packing", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          title: "Step A",
          description: "Desc A",
          photos: [{ url: uploaded.url, objectKey: uploaded.objectKey }],
          videoLinks: [],
          isPublished: true,
          sortOrder: 10,
        }),
      })
    );
    expect(stepARes.status).toBe(201);
    const stepA = ((await stepARes.json()) as { step: { id: number } }).step;

    const leadingSlashUpdateRes = await updateAdminPackingRoute(
      new NextRequest(`http://127.0.0.1/api/admin/packing/${stepA.id}`, {
        method: "PUT",
        headers: authHeaders,
        body: JSON.stringify({
          title: "Step A updated",
          description: "Desc A",
          photos: [{ url: uploaded.url, objectKey: `/${uploaded.objectKey}` }],
          videoLinks: [],
          isPublished: true,
          sortOrder: 10,
        }),
      }),
      { params: Promise.resolve({ id: String(stepA.id) }) }
    );
    expect(leadingSlashUpdateRes.status).toBe(200);
    const updatedStepA = ((await leadingSlashUpdateRes.json()) as {
      step: { photos: Array<{ objectKey: string }> };
    }).step;
    expect(updatedStepA.photos[0]?.objectKey).toBe(uploaded.objectKey);

    const mediaAfterLeadingSlash = await getMediaRoute(
      new NextRequest(`http://127.0.0.1${uploaded.url}`),
      { params: Promise.resolve({ key: uploaded.objectKey.split("/") }) }
    );
    expect(mediaAfterLeadingSlash.status).toBe(200);

    const stepBRes = await createAdminPackingRoute(
      new NextRequest("http://127.0.0.1/api/admin/packing", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          title: "Step B sharing key",
          description: "Desc B",
          photos: [{ url: uploaded.url, objectKey: uploaded.objectKey }],
          videoLinks: [],
          isPublished: true,
          sortOrder: 20,
        }),
      })
    );
    expect(stepBRes.status).toBe(201);
    const stepB = ((await stepBRes.json()) as { step: { id: number } }).step;

    const delBRes = await deleteAdminPackingRoute(
      new NextRequest(`http://127.0.0.1/api/admin/packing/${stepB.id}`, {
        method: "DELETE",
        headers: { cookie: `sheepfish_admin_session=${token}` },
      }),
      { params: Promise.resolve({ id: String(stepB.id) }) }
    );
    expect(delBRes.status).toBe(200);

    const mediaAfterDeleteB = await getMediaRoute(
      new NextRequest(`http://127.0.0.1${uploaded.url}`),
      { params: Promise.resolve({ key: uploaded.objectKey.split("/") }) }
    );
    expect(mediaAfterDeleteB.status).toBe(200);

    const keepReferencedRes = await deletePackingImageRoute(
      new NextRequest("http://127.0.0.1/api/admin/packing/image", {
        method: "DELETE",
        headers: authHeaders,
        body: JSON.stringify({ objectKey: uploaded.objectKey }),
      })
    );
    expect(keepReferencedRes.status).toBe(200);
    expect(await keepReferencedRes.json()).toEqual({ ok: true, deleted: false });

    const orphanForm = new FormData();
    orphanForm.append("kind", "cover");
    orphanForm.append("file", new File([new Uint8Array(png)], "orphan.png", { type: "image/png" }));
    const orphanUpRes = await uploadPackingImageRoute(
      new NextRequest("http://127.0.0.1/api/admin/packing/image", {
        method: "POST",
        headers: { cookie: `sheepfish_admin_session=${token}` },
        body: orphanForm,
      })
    );
    const orphanUploaded = (await orphanUpRes.json()) as { url: string; objectKey: string };

    const deleteOrphanRes = await deletePackingImageRoute(
      new NextRequest("http://127.0.0.1/api/admin/packing/image", {
        method: "DELETE",
        headers: authHeaders,
        body: JSON.stringify({ objectKey: orphanUploaded.objectKey }),
      })
    );
    expect(deleteOrphanRes.status).toBe(200);
    expect(await deleteOrphanRes.json()).toEqual({ ok: true, deleted: true });

    const orphanMediaAfter = await getMediaRoute(
      new NextRequest(`http://127.0.0.1${orphanUploaded.url}`),
      { params: Promise.resolve({ key: orphanUploaded.objectKey.split("/") }) }
    );
    expect(orphanMediaAfter.status).toBe(404);

    const invalidDeleteKeyRes = await deletePackingImageRoute(
      new NextRequest("http://127.0.0.1/api/admin/packing/image", {
        method: "DELETE",
        headers: authHeaders,
        body: JSON.stringify({ objectKey: "profile/avatar/other.webp" }),
      })
    );
    expect(invalidDeleteKeyRes.status).toBe(400);

    const rt = await getRuntime();
    const directInvalid = await deleteUnreferencedPackingImage({
      db: rt.db,
      storage: rt.storage,
      objectKey: "../evil.webp",
    });
    expect(directInvalid).toEqual({ ok: false, code: "INVALID_KEY" });
  });

  it("handles admin sortOrder bounds (0/9999) and invalid input parsing cleanly", () => {
    expect(computeNextSortOrder([{ sortOrder: 9999 }])).toBe(9999);
    expect(computeNextSortOrder([])).toBe(10);
    expect(computeSwapSortOrders({ currentOrder: 0, neighborOrder: 0, direction: -1 })).toEqual({
      nextCurrentOrder: 0,
      nextNeighborOrder: 1,
    });
    expect(
      computeSwapSortOrders({ currentOrder: 9999, neighborOrder: 9999, direction: 1 })
    ).toEqual({
      nextCurrentOrder: 9999,
      nextNeighborOrder: 9998,
    });
    expect(parseSortOrderInput("-")).toBe(0);
    expect(parseSortOrderInput("12000")).toBe(9999);
  });
});
