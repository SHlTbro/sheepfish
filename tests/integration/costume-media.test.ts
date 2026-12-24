import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  createCostume,
  deleteCostume,
  getPublicCostumeBySlug,
  listPublicCostumes,
} from "@/domain/costume";
import {
  createExternalVideoLink,
  deleteCostumeMedia,
  deleteExternalVideoLink,
  listAdminCostumeMedia,
  listAdminExternalVideoLinks,
  reorderCostumeGalleryPhotos,
  updateExternalVideoLink,
  uploadCostumeGalleryPhoto,
  uploadCostumeShortClip,
  uploadExternalVideoLinkCover,
} from "@/domain/costume-media";
import { MAX_SHORT_CLIP_BYTES } from "@/domain/costume-media-shared";
import { updateOwnerProfile } from "@/domain/profile";
import { getRuntime, resetRuntimeForTests } from "@/lib/runtime";
import { POST as loginRoute } from "@/app/api/admin/auth/login/route";
import { DELETE as deleteAdminCostumeRoute } from "@/app/api/admin/costumes/[id]/route";
import {
  GET as listCostumeMediaRoute,
  PATCH as reorderCostumeMediaRoute,
  POST as uploadCostumeMediaRoute,
} from "@/app/api/admin/costumes/[id]/media/route";
import { DELETE as deleteCostumeMediaRoute } from "@/app/api/admin/costumes/[id]/media/[mediaId]/route";
import {
  GET as listCostumeLinksRoute,
  POST as createCostumeLinkRoute,
} from "@/app/api/admin/costumes/[id]/links/route";
import {
  DELETE as deleteCostumeLinkRoute,
  PUT as updateCostumeLinkRoute,
} from "@/app/api/admin/costumes/[id]/links/[linkId]/route";
import {
  DELETE as deleteLinkCoverRoute,
  POST as uploadLinkCoverRoute,
} from "@/app/api/admin/costumes/[id]/links/cover/route";
import { GET as getMediaRoute } from "@/app/api/media/[...key]/route";
import { GET as listPublicCostumesRoute } from "@/app/api/public/costumes/route";
import { GET as getPublicCostumeRoute } from "@/app/api/public/costumes/[slug]/route";
import {
  createTestContext,
  makeTestJpeg,
  makeTestPng,
  TEST_DATABASE_URL,
  truncateAllTables,
  type TestContext,
} from "./helpers/test-env";
import {
  makeFakeQuickTimeMov,
  makeStaticGif,
  makeStaticWebp,
  makeTestGif,
  makeTestMp4,
  makeTestWebp,
} from "./helpers/media-fixtures";

function extractSessionCookie(
  res: Response,
  cookieName = "sheepfish_admin_session"
): string | null {
  const setCookie = res.headers.get("set-cookie");
  if (!setCookie) return null;
  const match = setCookie.match(new RegExp(`${cookieName}=([^;]+)`));
  return match?.[1] ?? null;
}

async function createSampleCostume(
  db: TestContext["db"],
  overrides?: { slug?: string; publishStatus?: "draft" | "published" | "archived" }
) {
  const res = await createCostume({
    db,
    input: {
      slug: overrides?.slug ?? "furina-media-test",
      title: "芙宁娜 枫丹实拍测试套组",
      characterName: "芙宁娜",
      ipSeries: "原神",
      sizeLabel: "M码",
      baseRentPrice: 120,
      depositAmount: 50,
      securityDepositAmount: 300,
      descriptionNotes: "测试实拍图与外链",
      publishStatus: overrides?.publishStatus ?? "published",
      sortOrder: 1,
    },
  });
  if (!res.ok) {
    throw new Error(`Failed to create sample costume: ${res.code}`);
  }
  return res.costume;
}

describe("Slice 3 Costume Media & External Video Links domain seam (real PostgreSQL + local storage)", () => {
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

  it("converts JPEG/PNG gallery photos to WebP and produces measurably different pixels when watermark is enabled vs disabled", async () => {
    await updateOwnerProfile({
      db: ctx.db,
      input: {
        displayName: "羊鱼衣橱",
        douyinHandle: "@sheepfish_cos",
        defaultWatermarkText: "抖音 @sheepfish_cos <防盗水印>",
      },
    });
    const costume = await createSampleCostume(ctx.db);
    const sourceJpeg = await makeTestJpeg(320, 420, { r: 195, g: 120, b: 155 });

    const plainRes = await uploadCostumeGalleryPhoto({
      db: ctx.db,
      storage: ctx.storage,
      costumeId: costume.id,
      buffer: sourceJpeg,
      watermarkEnabled: false,
    });
    expect(plainRes.ok).toBe(true);
    if (!plainRes.ok) return;

    const watermarkedRes = await uploadCostumeGalleryPhoto({
      db: ctx.db,
      storage: ctx.storage,
      costumeId: costume.id,
      buffer: sourceJpeg,
      watermarkEnabled: true,
    });
    expect(watermarkedRes.ok).toBe(true);
    if (!watermarkedRes.ok) return;

    expect(plainRes.media.mimeType).toBe("image/webp");
    expect(plainRes.media.watermarked).toBe(false);
    expect(watermarkedRes.media.mimeType).toBe("image/webp");
    expect(watermarkedRes.media.watermarked).toBe(true);

    const plainStored = await ctx.storage.getObject(plainRes.media.objectKey);
    const watermarkedStored = await ctx.storage.getObject(watermarkedRes.media.objectKey);
    expect(plainStored).not.toBeNull();
    expect(watermarkedStored).not.toBeNull();
    if (!plainStored || !watermarkedStored) return;

    const plainMeta = await sharp(plainStored.body).metadata();
    const watermarkedMeta = await sharp(watermarkedStored.body).metadata();
    expect(plainMeta.format).toBe("webp");
    expect(watermarkedMeta.format).toBe("webp");

    expect(plainStored.body.equals(watermarkedStored.body)).toBe(false);

    const plainPixels = await sharp(plainStored.body).ensureAlpha().raw().toBuffer();
    const watermarkedPixels = await sharp(watermarkedStored.body).ensureAlpha().raw().toBuffer();
    expect(plainPixels.length).toBe(watermarkedPixels.length);

    let changedChannels = 0;
    for (let i = 0; i < plainPixels.length; i += 1) {
      if (Math.abs((plainPixels[i] ?? 0) - (watermarkedPixels[i] ?? 0)) >= 4) {
        changedChannels += 1;
      }
    }
    expect(changedChannels).toBeGreaterThan(200);
  });

  it("validates short_clip formats (MP4/GIF/WebP <= 15MB), rejects > 15MB and spoofed/MOV files without DB or storage writes, and cleans up replaced clips", async () => {
    const costume = await createSampleCostume(ctx.db);

    const oversizeBuffer = Buffer.alloc(MAX_SHORT_CLIP_BYTES + 16, 0);
    Buffer.from("ftypisom", "ascii").copy(oversizeBuffer, 4);
    const oversizeRes = await uploadCostumeShortClip({
      db: ctx.db,
      storage: ctx.storage,
      costumeId: costume.id,
      buffer: oversizeBuffer,
    });
    expect(oversizeRes).toEqual({ ok: false, code: "FILE_TOO_LARGE" });

    const spoofedText = await uploadCostumeShortClip({
      db: ctx.db,
      storage: ctx.storage,
      costumeId: costume.id,
      buffer: Buffer.from("not a real video file at all"),
    });
    expect(spoofedText).toEqual({ ok: false, code: "INVALID_CLIP_TYPE" });

    const fakeMov = await uploadCostumeShortClip({
      db: ctx.db,
      storage: ctx.storage,
      costumeId: costume.id,
      buffer: makeFakeQuickTimeMov(),
    });
    expect(fakeMov).toEqual({ ok: false, code: "INVALID_CLIP_TYPE" });

    const afterRejected = await listAdminCostumeMedia({ db: ctx.db, costumeId: costume.id });
    expect(afterRejected.shortClip).toBeNull();

    const gifRes = await uploadCostumeShortClip({
      db: ctx.db,
      storage: ctx.storage,
      costumeId: costume.id,
      buffer: await makeTestGif(),
    });
    expect(gifRes.ok).toBe(true);
    if (!gifRes.ok) return;
    expect(gifRes.media.mimeType).toBe("image/gif");
    const gifKey = gifRes.media.objectKey;
    expect(await ctx.storage.getObject(gifKey)).not.toBeNull();

    const webpRes = await uploadCostumeShortClip({
      db: ctx.db,
      storage: ctx.storage,
      costumeId: costume.id,
      buffer: await makeTestWebp(),
    });
    expect(webpRes.ok).toBe(true);
    if (!webpRes.ok) return;
    expect(webpRes.media.mimeType).toBe("image/webp");
    expect(await ctx.storage.getObject(gifKey)).toBeNull();
    const webpKey = webpRes.media.objectKey;

    const mp4Res = await uploadCostumeShortClip({
      db: ctx.db,
      storage: ctx.storage,
      costumeId: costume.id,
      buffer: makeTestMp4(),
    });
    expect(mp4Res.ok).toBe(true);
    if (!mp4Res.ok) return;
    expect(mp4Res.media.mimeType).toBe("video/mp4");
    expect(await ctx.storage.getObject(webpKey)).toBeNull();
    expect(await ctx.storage.getObject(mp4Res.media.objectKey)).not.toBeNull();
  });

  it("supports gallery reordering, deletes storage object on media delete, and cascades storage cleanup when deleting a costume", async () => {
    const costume = await createSampleCostume(ctx.db);
    const p1 = await uploadCostumeGalleryPhoto({
      db: ctx.db,
      storage: ctx.storage,
      costumeId: costume.id,
      buffer: await makeTestPng(120, 160, { r: 240, g: 80, b: 100 }),
      watermarkEnabled: false,
    });
    const p2 = await uploadCostumeGalleryPhoto({
      db: ctx.db,
      storage: ctx.storage,
      costumeId: costume.id,
      buffer: await makeTestPng(120, 160, { r: 60, g: 140, b: 220 }),
      watermarkEnabled: true,
      watermarkText: "自定义角标",
    });
    const p3 = await uploadCostumeGalleryPhoto({
      db: ctx.db,
      storage: ctx.storage,
      costumeId: costume.id,
      buffer: await makeTestPng(120, 160, { r: 80, g: 200, b: 120 }),
      watermarkEnabled: false,
    });
    const clip = await uploadCostumeShortClip({
      db: ctx.db,
      storage: ctx.storage,
      costumeId: costume.id,
      buffer: makeTestMp4(),
    });
    const cover = await uploadExternalVideoLinkCover({
      db: ctx.db,
      storage: ctx.storage,
      costumeId: costume.id,
      buffer: await makeTestJpeg(160, 120),
    });

    expect(p1.ok && p2.ok && p3.ok && clip.ok && cover.ok).toBe(true);
    if (!p1.ok || !p2.ok || !p3.ok || !clip.ok || !cover.ok) return;

    const link = await createExternalVideoLink({
      db: ctx.db,
      costumeId: costume.id,
      input: {
        platform: "douyin",
        title: "芙宁娜漫展试穿正片",
        url: "https://www.douyin.com/video/7400000000000000001",
        shareToken: "8.90 复制打开抖音看看芙宁娜试穿",
        coverImageUrl: cover.publicUrl,
        coverObjectKey: cover.key,
        sortOrder: 10,
      },
    });
    expect(link.ok).toBe(true);
    if (!link.ok) return;

    const reordered = await reorderCostumeGalleryPhotos({
      db: ctx.db,
      costumeId: costume.id,
      orderedIds: [p2.media.id, p1.media.id, p3.media.id],
    });
    expect(reordered.ok).toBe(true);
    if (!reordered.ok) return;
    expect(reordered.galleryPhotos.map((m) => m.id)).toEqual([
      p2.media.id,
      p1.media.id,
      p3.media.id,
    ]);

    const lookbook = await listPublicCostumes({ db: ctx.db });
    expect(lookbook.items[0]?.coverImageUrl).toBe(p2.media.publicUrl);
    expect(lookbook.items[0]?.hasShortClip).toBe(true);

    const delSingle = await deleteCostumeMedia({
      db: ctx.db,
      storage: ctx.storage,
      costumeId: costume.id,
      mediaId: p3.media.id,
    });
    expect(delSingle).toEqual({ ok: true, id: p3.media.id });
    expect(await ctx.storage.getObject(p3.media.objectKey)).toBeNull();

    const delCostume = await deleteCostume({
      db: ctx.db,
      storage: ctx.storage,
      id: costume.id,
    });
    expect(delCostume).toEqual({ ok: true });

    expect(await ctx.storage.getObject(p1.media.objectKey)).toBeNull();
    expect(await ctx.storage.getObject(p2.media.objectKey)).toBeNull();
    expect(await ctx.storage.getObject(clip.media.objectKey)).toBeNull();
    expect(await ctx.storage.getObject(cover.key)).toBeNull();
  });

  it("enforces safe external video link URLs (rejects javascript:, data:, control chars) and cleans up covers on update/delete", async () => {
    const costume = await createSampleCostume(ctx.db);

    for (const badUrl of [
      "javascript:alert(1)",
      "JAVASCRIPT:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "https://www.douyin.com/video/1\nEvil: true",
      "ftp://example.com/video.mp4",
    ]) {
      const badRes = await createExternalVideoLink({
        db: ctx.db,
        costumeId: costume.id,
        input: {
          platform: "douyin",
          title: "恶意链接测试",
          url: badUrl,
          shareToken: "",
        },
      });
      expect(badRes.ok).toBe(false);
      if (!badRes.ok && badRes.code === "VALIDATION_ERROR") {
        expect(badRes.issues.url).toBeTruthy();
      }
    }

    const cover1 = await uploadExternalVideoLinkCover({
      db: ctx.db,
      storage: ctx.storage,
      costumeId: costume.id,
      buffer: await makeTestPng(120, 90, { r: 220, g: 50, b: 100 }),
    });
    const cover2 = await uploadExternalVideoLinkCover({
      db: ctx.db,
      storage: ctx.storage,
      costumeId: costume.id,
      buffer: await makeTestPng(120, 90, { r: 50, g: 120, b: 220 }),
    });
    expect(cover1.ok && cover2.ok).toBe(true);
    if (!cover1.ok || !cover2.ok) return;

    const created = await createExternalVideoLink({
      db: ctx.db,
      costumeId: costume.id,
      input: {
        platform: "xiaohongshu",
        title: "小红书细节开箱",
        url: "https://www.xiaohongshu.com/explore/1234567890",
        shareToken: "【小红书口令】复制查看",
        coverImageUrl: cover1.publicUrl,
        coverObjectKey: cover1.key,
        sortOrder: 10,
      },
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const updated = await updateExternalVideoLink({
      db: ctx.db,
      storage: ctx.storage,
      costumeId: costume.id,
      linkId: created.link.id,
      input: {
        platform: "douyin",
        title: "抖音更新版正片",
        url: "https://v.douyin.com/i123456/",
        shareToken: "更新口令",
        coverImageUrl: cover2.publicUrl,
        coverObjectKey: cover2.key,
        sortOrder: 5,
      },
    });
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(await ctx.storage.getObject(cover1.key)).toBeNull();
    expect(await ctx.storage.getObject(cover2.key)).not.toBeNull();

    const list = await listAdminExternalVideoLinks({ db: ctx.db, costumeId: costume.id });
    expect(list).toHaveLength(1);
    expect(list[0]?.title).toBe("抖音更新版正片");

    const deleted = await deleteExternalVideoLink({
      db: ctx.db,
      storage: ctx.storage,
      costumeId: costume.id,
      linkId: created.link.id,
    });
    expect(deleted).toEqual({ ok: true, id: created.link.id });
    expect(await ctx.storage.getObject(cover2.key)).toBeNull();
  });

  it("strips objectKey and coverObjectKey from public costume detail projections", async () => {
    const costume = await createSampleCostume(ctx.db, { slug: "public-sanitized-check" });
    const photo = await uploadCostumeGalleryPhoto({
      db: ctx.db,
      storage: ctx.storage,
      costumeId: costume.id,
      buffer: await makeTestPng(100, 100),
      watermarkEnabled: true,
    });
    const clip = await uploadCostumeShortClip({
      db: ctx.db,
      storage: ctx.storage,
      costumeId: costume.id,
      buffer: makeTestMp4(),
    });
    const cover = await uploadExternalVideoLinkCover({
      db: ctx.db,
      storage: ctx.storage,
      costumeId: costume.id,
      buffer: await makeTestPng(100, 80),
    });
    expect(photo.ok && clip.ok && cover.ok).toBe(true);
    if (!photo.ok || !clip.ok || !cover.ok) return;

    await createExternalVideoLink({
      db: ctx.db,
      costumeId: costume.id,
      input: {
        platform: "douyin",
        title: "实拍正片",
        url: "https://www.douyin.com/video/1",
        shareToken: "复制打开抖音",
        coverImageUrl: cover.publicUrl,
        coverObjectKey: cover.key,
      },
    });

    const detail = await getPublicCostumeBySlug({ db: ctx.db, slug: "public-sanitized-check" });
    expect(detail).not.toBeNull();
    if (!detail) return;

    expect(detail.galleryPhotos).toHaveLength(1);
    expect(detail.shortClip).not.toBeNull();
    expect(detail.externalVideoLinks).toHaveLength(1);

    const serialized = JSON.stringify(detail);
    expect(serialized).not.toContain("objectKey");
    expect(serialized).not.toContain("coverObjectKey");
  });
});

describe("Slice 3 HTTP API Route Boundaries & Range Streaming seam (real PostgreSQL + local storage)", () => {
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

    tempStorageDir = await fs.mkdtemp(path.join(os.tmpdir(), "sheepfish-slice3-api-"));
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
    await truncateAllTables(rt.db);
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

  async function loginAsAdmin(): Promise<string> {
    const loginRes = await loginRoute(
      new NextRequest("http://127.0.0.1/api/admin/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          username: "admin",
          password: "bootstrap-password-123",
        }),
      })
    );
    expect(loginRes.status).toBe(200);
    const cookie = extractSessionCookie(loginRes);
    expect(cookie).toBeTruthy();
    return cookie!;
  }

  it("rejects all unauthenticated Slice 3 admin media and link endpoints with 401", async () => {
    const ctxId = { params: Promise.resolve({ id: "1" }) };
    const ctxMedia = { params: Promise.resolve({ id: "1", mediaId: "1" }) };
    const ctxLink = { params: Promise.resolve({ id: "1", linkId: "1" }) };

    expect(
      (
        await listCostumeMediaRoute(
          new NextRequest("http://127.0.0.1/api/admin/costumes/1/media"),
          ctxId
        )
      ).status
    ).toBe(401);

    expect(
      (
        await uploadCostumeMediaRoute(
          new NextRequest("http://127.0.0.1/api/admin/costumes/1/media", { method: "POST" }),
          ctxId
        )
      ).status
    ).toBe(401);

    expect(
      (
        await reorderCostumeMediaRoute(
          new NextRequest("http://127.0.0.1/api/admin/costumes/1/media", {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ orderedIds: [1] }),
          }),
          ctxId
        )
      ).status
    ).toBe(401);

    expect(
      (
        await deleteCostumeMediaRoute(
          new NextRequest("http://127.0.0.1/api/admin/costumes/1/media/1", {
            method: "DELETE",
          }),
          ctxMedia
        )
      ).status
    ).toBe(401);

    expect(
      (
        await listCostumeLinksRoute(
          new NextRequest("http://127.0.0.1/api/admin/costumes/1/links"),
          ctxId
        )
      ).status
    ).toBe(401);

    expect(
      (
        await createCostumeLinkRoute(
          new NextRequest("http://127.0.0.1/api/admin/costumes/1/links", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({}),
          }),
          ctxId
        )
      ).status
    ).toBe(401);

    expect(
      (
        await updateCostumeLinkRoute(
          new NextRequest("http://127.0.0.1/api/admin/costumes/1/links/1", {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({}),
          }),
          ctxLink
        )
      ).status
    ).toBe(401);

    expect(
      (
        await deleteCostumeLinkRoute(
          new NextRequest("http://127.0.0.1/api/admin/costumes/1/links/1", {
            method: "DELETE",
          }),
          ctxLink
        )
      ).status
    ).toBe(401);

    expect(
      (
        await uploadLinkCoverRoute(
          new NextRequest("http://127.0.0.1/api/admin/costumes/1/links/cover", {
            method: "POST",
          }),
          ctxId
        )
      ).status
    ).toBe(401);

    expect(
      (
        await deleteLinkCoverRoute(
          new NextRequest("http://127.0.0.1/api/admin/costumes/1/links/cover", {
            method: "DELETE",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ objectKey: "costumes/1/link-covers/a.webp" }),
          }),
          ctxId
        )
      ).status
    ).toBe(401);
  });

  it("handles multipart photo/clip upload, 413 oversize rejection, 400 javascript: link rejection, HTTP Range 206 MP4 streaming, public DTO projection, and cascade delete", async () => {
    const token = await loginAsAdmin();
    const rt = await getRuntime();
    const costume = await createSampleCostume(rt.db, { slug: "http-range-costume" });
    const cookieHeader = `sheepfish_admin_session=${token}`;
    const ctxId = { params: Promise.resolve({ id: String(costume.id) }) };

    const photoForm = new FormData();
    photoForm.set("kind", "gallery_photo");
    photoForm.set("watermarkEnabled", "true");
    photoForm.set(
      "file",
      new File([new Uint8Array(await makeTestPng(200, 260))], "detail.png", {
        type: "image/png",
      })
    );
    const photoRes = await uploadCostumeMediaRoute(
      new NextRequest(`http://127.0.0.1/api/admin/costumes/${costume.id}/media`, {
        method: "POST",
        headers: { cookie: cookieHeader },
        body: photoForm,
      }),
      ctxId
    );
    expect(photoRes.status).toBe(201);
    const photoJson = (await photoRes.json()) as {
      media: { id: number; objectKey: string; publicUrl: string; watermarked: boolean };
    };
    expect(photoJson.media.watermarked).toBe(true);

    const mp4Bytes = makeTestMp4();
    const clipForm = new FormData();
    clipForm.set("kind", "short_clip");
    clipForm.set(
      "file",
      new File([new Uint8Array(mp4Bytes)], "tryon.mp4", { type: "video/mp4" })
    );
    const clipRes = await uploadCostumeMediaRoute(
      new NextRequest(`http://127.0.0.1/api/admin/costumes/${costume.id}/media`, {
        method: "POST",
        headers: { cookie: cookieHeader },
        body: clipForm,
      }),
      ctxId
    );
    expect(clipRes.status).toBe(201);
    const clipJson = (await clipRes.json()) as {
      media: { id: number; objectKey: string; publicUrl: string; mimeType: string };
    };
    expect(clipJson.media.mimeType).toBe("video/mp4");

    const segments = clipJson.media.objectKey.split("/");
    const fullVideoRes = await getMediaRoute(
      new NextRequest(`http://127.0.0.1${clipJson.media.publicUrl}`),
      { params: Promise.resolve({ key: segments }) }
    );
    expect(fullVideoRes.status).toBe(200);
    expect(fullVideoRes.headers.get("content-type")).toBe("video/mp4");
    expect(fullVideoRes.headers.get("accept-ranges")).toBe("bytes");
    expect(fullVideoRes.headers.get("content-length")).toBe(String(mp4Bytes.length));

    const rangeRes = await getMediaRoute(
      new NextRequest(`http://127.0.0.1${clipJson.media.publicUrl}`, {
        headers: { range: "bytes=0-63" },
      }),
      { params: Promise.resolve({ key: segments }) }
    );
    expect(rangeRes.status).toBe(206);
    expect(rangeRes.headers.get("accept-ranges")).toBe("bytes");
    expect(rangeRes.headers.get("content-range")).toBe(`bytes 0-63/${mp4Bytes.length}`);
    expect(rangeRes.headers.get("content-length")).toBe("64");
    const rangeBody = Buffer.from(await rangeRes.arrayBuffer());
    expect(rangeBody.equals(mp4Bytes.subarray(0, 64))).toBe(true);

    const invalidRangeRes = await getMediaRoute(
      new NextRequest(`http://127.0.0.1${clipJson.media.publicUrl}`, {
        headers: { range: "bytes=99999-100000" },
      }),
      { params: Promise.resolve({ key: segments }) }
    );
    expect(invalidRangeRes.status).toBe(416);

    const oversizeBytes = Buffer.alloc(MAX_SHORT_CLIP_BYTES + 1, 0);
    Buffer.from("ftypisom", "ascii").copy(oversizeBytes, 4);
    const oversizeForm = new FormData();
    oversizeForm.set("kind", "short_clip");
    oversizeForm.set(
      "file",
      new File([new Uint8Array(oversizeBytes)], "too-big.mp4", { type: "video/mp4" })
    );
    const oversizeRes = await uploadCostumeMediaRoute(
      new NextRequest(`http://127.0.0.1/api/admin/costumes/${costume.id}/media`, {
        method: "POST",
        headers: { cookie: cookieHeader },
        body: oversizeForm,
      }),
      ctxId
    );
    expect(oversizeRes.status).toBe(413);

    const badLinkRes = await createCostumeLinkRoute(
      new NextRequest(`http://127.0.0.1/api/admin/costumes/${costume.id}/links`, {
        method: "POST",
        headers: { cookie: cookieHeader, "content-type": "application/json" },
        body: JSON.stringify({
          platform: "douyin",
          title: "XSS 测试",
          url: "javascript:alert(1)",
          shareToken: "",
        }),
      }),
      ctxId
    );
    expect(badLinkRes.status).toBe(400);

    const goodLinkRes = await createCostumeLinkRoute(
      new NextRequest(`http://127.0.0.1/api/admin/costumes/${costume.id}/links`, {
        method: "POST",
        headers: { cookie: cookieHeader, "content-type": "application/json" },
        body: JSON.stringify({
          platform: "douyin",
          title: "抖音上身实拍",
          url: "https://www.douyin.com/video/123456",
          shareToken: "复制此口令打开抖音",
        }),
      }),
      ctxId
    );
    expect(goodLinkRes.status).toBe(201);

    const publicListRes = await listPublicCostumesRoute(
      new NextRequest("http://127.0.0.1/api/public/costumes")
    );
    expect(publicListRes.status).toBe(200);
    const publicListJson = (await publicListRes.json()) as {
      items: Array<{ slug: string; coverImageUrl: string | null; hasShortClip: boolean }>;
    };
    expect(publicListJson.items[0]).toMatchObject({
      slug: "http-range-costume",
      coverImageUrl: photoJson.media.publicUrl,
      hasShortClip: true,
    });

    const publicDetailRes = await getPublicCostumeRoute(
      new NextRequest("http://127.0.0.1/api/public/costumes/http-range-costume"),
      { params: Promise.resolve({ slug: "http-range-costume" }) }
    );
    expect(publicDetailRes.status).toBe(200);
    const publicDetailText = await publicDetailRes.text();
    expect(publicDetailText).not.toContain("objectKey");
    expect(publicDetailText).not.toContain("coverObjectKey");

    const delCostumeRes = await deleteAdminCostumeRoute(
      new NextRequest(`http://127.0.0.1/api/admin/costumes/${costume.id}`, {
        method: "DELETE",
        headers: { cookie: cookieHeader },
      }),
      ctxId
    );
    expect(delCostumeRes.status).toBe(200);
    expect(await rt.storage.getObject(photoJson.media.objectKey)).toBeNull();
    expect(await rt.storage.getObject(clipJson.media.objectKey)).toBeNull();
  });

  it("enforces interrogate security regressions: spoofed MP4/GIF/WebP, control-char watermark, link scope/cover consistency, userinfo URLs, concurrent short_clip uploads, and RFC 9110 Range handling", async () => {
    const token = await loginAsAdmin();
    const rt = await getRuntime();
    const costume = await createSampleCostume(rt.db, { slug: "regression-costume" });
    const cookieHeader = `sheepfish_admin_session=${token}`;
    const ctxId = { params: Promise.resolve({ id: String(costume.id) }) };

    const ftypCompatQt = Buffer.alloc(20);
    ftypCompatQt.writeUInt32BE(20, 0);
    Buffer.from("ftypisom", "ascii").copy(ftypCompatQt, 4);
    Buffer.from("qt  ", "ascii").copy(ftypCompatQt, 16);
    expect(
      await uploadCostumeShortClip({
        db: rt.db,
        storage: rt.storage,
        costumeId: costume.id,
        buffer: ftypCompatQt,
      })
    ).toEqual({ ok: false, code: "INVALID_CLIP_TYPE" });

    const ftypScript = Buffer.concat([
      Buffer.from([0, 0, 0, 16]),
      Buffer.from("ftypisom\x00\x00\x02\x00<script>alert(1)</script>", "ascii"),
    ]);
    expect(
      await uploadCostumeShortClip({
        db: rt.db,
        storage: rt.storage,
        costumeId: costume.id,
        buffer: ftypScript,
      })
    ).toEqual({ ok: false, code: "INVALID_CLIP_TYPE" });

    expect(
      await uploadCostumeShortClip({
        db: rt.db,
        storage: rt.storage,
        costumeId: costume.id,
        buffer: await makeStaticGif(),
      })
    ).toEqual({ ok: false, code: "INVALID_CLIP_TYPE" });

    expect(
      await uploadCostumeShortClip({
        db: rt.db,
        storage: rt.storage,
        costumeId: costume.id,
        buffer: await makeStaticWebp(),
      })
    ).toEqual({ ok: false, code: "INVALID_CLIP_TYPE" });

    const gifPolyglot = Buffer.concat([
      await makeTestGif(),
      Buffer.from("<script>alert(1)</script>", "ascii"),
    ]);
    expect(
      await uploadCostumeShortClip({
        db: rt.db,
        storage: rt.storage,
        costumeId: costume.id,
        buffer: gifPolyglot,
      })
    ).toEqual({ ok: false, code: "INVALID_CLIP_TYPE" });

    const pngWithCtrlWm = await uploadCostumeGalleryPhoto({
      db: rt.db,
      storage: rt.storage,
      costumeId: costume.id,
      buffer: await makeTestPng(120, 160, { r: 210, g: 140, b: 170 }),
      watermarkEnabled: true,
      watermarkText: "bad\x07wm",
    });
    expect(pngWithCtrlWm.ok).toBe(true);

    const concurrentClips = await Promise.all([
      uploadCostumeShortClip({
        db: rt.db,
        storage: rt.storage,
        costumeId: costume.id,
        buffer: makeTestMp4(),
      }),
      uploadCostumeShortClip({
        db: rt.db,
        storage: rt.storage,
        costumeId: costume.id,
        buffer: await makeTestGif(),
      }),
      uploadCostumeShortClip({
        db: rt.db,
        storage: rt.storage,
        costumeId: costume.id,
        buffer: await makeTestWebp(),
      }),
    ]);
    expect(concurrentClips.every((res) => res.ok)).toBe(true);

    const finalMedia = await listAdminCostumeMedia({ db: rt.db, costumeId: costume.id });
    expect(finalMedia.shortClip).not.toBeNull();
    if (finalMedia.shortClip) {
      const segments = finalMedia.shortClip.objectKey.split("/");
      const multiRangeRes = await getMediaRoute(
        new NextRequest(`http://127.0.0.1${finalMedia.shortClip.publicUrl}`, {
          headers: { range: "bytes=0-1, 2-3" },
        }),
        { params: Promise.resolve({ key: segments }) }
      );
      expect(multiRangeRes.status).toBe(200);

      const hugeEndRes = await getMediaRoute(
        new NextRequest(`http://127.0.0.1${finalMedia.shortClip.publicUrl}`, {
          headers: { range: "bytes=0-99999999999999999999999" },
        }),
        { params: Promise.resolve({ key: segments }) }
      );
      expect(hugeEndRes.status).toBe(206);
      expect(hugeEndRes.headers.get("content-range")).toBe(
        `bytes 0-${finalMedia.shortClip.sizeBytes - 1}/${finalMedia.shortClip.sizeBytes}`
      );
    }

    const uploadedCover = await uploadExternalVideoLinkCover({
      db: rt.db,
      storage: rt.storage,
      costumeId: costume.id,
      buffer: await makeTestPng(80, 80, { r: 80, g: 120, b: 200 }),
    });
    expect(uploadedCover.ok).toBe(true);
    if (!uploadedCover.ok) return;

    const mismatchLink = await createExternalVideoLink({
      db: rt.db,
      costumeId: costume.id,
      input: {
        platform: "douyin",
        title: "错配封面",
        url: "https://www.douyin.com/video/111",
        coverImageUrl: uploadedCover.publicUrl,
        coverObjectKey: null,
      },
    });
    expect(mismatchLink.ok).toBe(false);

    const userinfoUrlLink = await createExternalVideoLink({
      db: rt.db,
      costumeId: costume.id,
      input: {
        platform: "douyin",
        title: "伪装域",
        url: "https://www.douyin.com@evil.example/fake",
      },
    });
    expect(userinfoUrlLink.ok).toBe(false);

    const packingLink = await createExternalVideoLink({
      db: rt.db,
      costumeId: costume.id,
      scope: "costume_packing",
      input: {
        platform: "xiaohongshu",
        title: "打包专用外链",
        url: "https://www.xiaohongshu.com/explore/pack123",
      },
    });
    expect(packingLink.ok).toBe(true);
    if (!packingLink.ok) return;

    const hijackPutRes = await updateCostumeLinkRoute(
      new NextRequest(`http://127.0.0.1/api/admin/costumes/${costume.id}/links/${packingLink.link.id}`, {
        method: "PUT",
        headers: { cookie: cookieHeader, "content-type": "application/json" },
        body: JSON.stringify({
          platform: "xiaohongshu",
          title: "被劫持",
          url: "https://www.xiaohongshu.com/explore/hijack",
        }),
      }),
      { params: Promise.resolve({ id: String(costume.id), linkId: String(packingLink.link.id) }) }
    );
    expect(hijackPutRes.status).toBe(404);

    const hijackDelRes = await deleteCostumeLinkRoute(
      new NextRequest(`http://127.0.0.1/api/admin/costumes/${costume.id}/links/${packingLink.link.id}`, {
        method: "DELETE",
        headers: { cookie: cookieHeader },
      }),
      { params: Promise.resolve({ id: String(costume.id), linkId: String(packingLink.link.id) }) }
    );
    expect(hijackDelRes.status).toBe(404);

    const oversizedHeaderRes = await uploadCostumeMediaRoute(
      new NextRequest(`http://127.0.0.1/api/admin/costumes/${costume.id}/media`, {
        method: "POST",
        headers: {
          cookie: cookieHeader,
          "content-length": String(MAX_SHORT_CLIP_BYTES + 2 * 1024 * 1024),
        },
        body: "tiny",
      }),
      ctxId
    );
    expect(oversizedHeaderRes.status).toBe(413);
  });
});
