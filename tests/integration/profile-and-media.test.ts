import fs from "node:fs/promises";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { uploadImage } from "@/domain/media";
import {
  getAdminOwnerProfile,
  getPublicOwnerProfile,
  updateOwnerProfile,
  updateOwnerProfileImage,
} from "@/domain/profile";
import { createTestContext, type TestContext } from "./helpers/test-env";

async function makeTestPng(width = 64, height = 64, color = { r: 210, g: 80, b: 130 }) {
  return sharp({
    create: { width, height, channels: 3, background: color },
  })
    .png()
    .toBuffer();
}

describe("Profile & Base Media Pipeline seam (real PostgreSQL + real local storage)", () => {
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

  it("converts uploaded PNG/JPEG images to WebP and rejects non-image payloads without leaving files", async () => {
    const pngBuffer = await makeTestPng(200, 120);
    const uploaded = await uploadImage({
      storage: ctx.storage,
      buffer: pngBuffer,
      folder: "profile",
    });

    expect(uploaded.ok).toBe(true);
    if (!uploaded.ok) return;
    expect(uploaded.key).toMatch(/^profile\/.+\.webp$/);
    expect(uploaded.publicUrl).toBe(`/api/media/${uploaded.key}`);

    const stored = await ctx.storage.getObject(uploaded.key);
    expect(stored).not.toBeNull();
    expect(stored?.contentType).toBe("image/webp");
    const meta = await sharp(stored!.body).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.width).toBe(200);

    // Reject spoofed non-image file (HTML/JS pretending to be an image)
    const filesBefore = await fs.readdir(ctx.storageDir, { recursive: true });
    const fakePayload = Buffer.from("<script>alert(1)</script>", "utf8");
    const rejected = await uploadImage({
      storage: ctx.storage,
      buffer: fakePayload,
      folder: "profile",
    });
    expect(rejected).toEqual({ ok: false, code: "INVALID_IMAGE_TYPE" });

    const filesAfter = await fs.readdir(ctx.storageDir, { recursive: true });
    expect(filesAfter).toEqual(filesBefore);

    // Reject oversized buffer
    const tooLarge = await uploadImage({
      storage: ctx.storage,
      buffer: pngBuffer,
      folder: "profile",
      maxBytes: 10,
    });
    expect(tooLarge).toEqual({ ok: false, code: "FILE_TOO_LARGE" });
  });

  it("persists Owner Profile edits, clears blank announcement, and projects strictly sanitized PublicOwnerProfile", async () => {
    const updated = await updateOwnerProfile({
      db: ctx.db,
      input: {
        displayName: "羊鱼次元衣橱",
        douyinHandle: "@sheepfish_cos",
        announcement: "五一漫展档期开放预约中",
        qqNumber: "123456789",
        wechatId: "sheepfish_wx",
        defaultWatermarkText: "抖音@sheepfish_cos 盗图必究",
      },
    });
    expect(updated.ok).toBe(true);

    const adminView = await getAdminOwnerProfile(ctx.db);
    expect(adminView.displayName).toBe("羊鱼次元衣橱");
    expect(adminView.defaultWatermarkText).toBe("抖音@sheepfish_cos 盗图必究");

    const publicView = await getPublicOwnerProfile(ctx.db);
    expect(publicView).toEqual({
      displayName: "羊鱼次元衣橱",
      douyinHandle: "@sheepfish_cos",
      avatarUrl: null,
      announcement: "五一漫展档期开放预约中",
      qqNumber: "123456789",
      wechatId: "sheepfish_wx",
      qqQrUrl: null,
      wechatQrUrl: null,
    });
    // Strict key check: no internal admin or storage keys leak
    expect(Object.keys(publicView).sort()).toEqual([
      "announcement",
      "avatarUrl",
      "displayName",
      "douyinHandle",
      "qqNumber",
      "qqQrUrl",
      "wechatId",
      "wechatQrUrl",
    ]);

    // Clearing announcement persists null so public banner hides cleanly
    const cleared = await updateOwnerProfile({
      db: ctx.db,
      input: {
        displayName: "羊鱼次元衣橱",
        douyinHandle: "@sheepfish_cos",
        announcement: "   ",
        qqNumber: "123456789",
        wechatId: "sheepfish_wx",
        defaultWatermarkText: "抖音@sheepfish_cos",
      },
    });
    expect(cleared.ok).toBe(true);
    const afterClear = await getPublicOwnerProfile(ctx.db);
    expect(afterClear.announcement).toBeNull();
  });

  it("uploads avatar and QR images to storage and cleans up previous object keys on replacement", async () => {
    const firstImg = await makeTestPng(80, 80, { r: 20, g: 120, b: 200 });
    const secondImg = await makeTestPng(90, 90, { r: 220, g: 50, b: 90 });

    const firstRes = await updateOwnerProfileImage({
      db: ctx.db,
      storage: ctx.storage,
      slot: "avatar",
      buffer: firstImg,
    });
    expect(firstRes.ok).toBe(true);
    if (!firstRes.ok) return;
    const firstKey = firstRes.profile.avatarObjectKey;
    expect(firstKey).toBeTruthy();
    expect(await ctx.storage.getObject(firstKey!)).not.toBeNull();

    const secondRes = await updateOwnerProfileImage({
      db: ctx.db,
      storage: ctx.storage,
      slot: "avatar",
      buffer: secondImg,
    });
    expect(secondRes.ok).toBe(true);
    if (!secondRes.ok) return;
    const secondKey = secondRes.profile.avatarObjectKey;
    expect(secondKey).toBeTruthy();
    expect(secondKey).not.toBe(firstKey);
    expect(await ctx.storage.getObject(secondKey!)).not.toBeNull();
    // Previous object must be cleaned up
    expect(await ctx.storage.getObject(firstKey!)).toBeNull();
  });

  it("rejects path traversal keys in local storage adapter", async () => {
    expect(await ctx.storage.getObject("../package.json")).toBeNull();
    await expect(
      ctx.storage.putObject({
        key: "../escape.webp",
        body: Buffer.from("x"),
        contentType: "image/webp",
      })
    ).rejects.toThrow();
  });
});
