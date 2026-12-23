import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { uploadImage } from "@/domain/media";
import {
  getAdminOwnerProfile,
  getPublicOwnerProfile,
  updateOwnerProfile,
  updateOwnerProfileImage,
} from "@/domain/profile";
import {
  createTestContext,
  makeTestJpeg,
  makeTestPng,
  type TestContext,
} from "./helpers/test-env";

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

  it("converts PNG and JPEG uploads to WebP and rejects spoofed, oversized, and corrupt-body images", async () => {
    const pngBuffer = await makeTestPng(200, 120);
    const pngUploaded = await uploadImage({
      storage: ctx.storage,
      buffer: pngBuffer,
      folder: "profile",
    });
    expect(pngUploaded.ok).toBe(true);
    if (!pngUploaded.ok) return;
    expect(pngUploaded.key).toMatch(/^profile\/.+\.webp$/);

    const jpegBuffer = await makeTestJpeg(160, 100);
    const jpegUploaded = await uploadImage({
      storage: ctx.storage,
      buffer: jpegBuffer,
      folder: "profile",
    });
    expect(jpegUploaded.ok).toBe(true);
    if (!jpegUploaded.ok) return;

    const storedJpeg = await ctx.storage.getObject(jpegUploaded.key);
    expect(storedJpeg?.contentType).toBe("image/webp");
    expect((await sharp(storedJpeg!.body).metadata()).format).toBe("webp");

    const filesBefore = await fs.readdir(ctx.storageDir, { recursive: true });
    expect(
      await uploadImage({
        storage: ctx.storage,
        buffer: Buffer.from("<script>alert(1)</script>", "utf8"),
        folder: "profile",
      })
    ).toEqual({ ok: false, code: "INVALID_IMAGE_TYPE" });

    const corruptPng = Buffer.from(pngBuffer);
    const idatPos = corruptPng.indexOf(Buffer.from("IDAT"));
    expect(idatPos).toBeGreaterThan(0);
    for (const offset of [6, 7, 8]) {
      corruptPng.writeUInt8(corruptPng.readUInt8(idatPos + offset) ^ 0xff, idatPos + offset);
    }
    expect(
      await uploadImage({
        storage: ctx.storage,
        buffer: corruptPng,
        folder: "profile",
      })
    ).toEqual({ ok: false, code: "INVALID_IMAGE_TYPE" });

    const filesAfter = await fs.readdir(ctx.storageDir, { recursive: true });
    expect(filesAfter).toEqual(filesBefore);

    expect(
      await uploadImage({
        storage: ctx.storage,
        buffer: pngBuffer,
        folder: "profile",
        maxBytes: 10,
      })
    ).toEqual({ ok: false, code: "FILE_TOO_LARGE" });
  });

  it("persists Owner Profile edits, clears blank announcement, rejects NUL bytes, and projects sanitized PublicOwnerProfile", async () => {
    const nulRejected = await updateOwnerProfile({
      db: ctx.db,
      input: { displayName: "ok\u0000bad" },
    });
    expect(nulRejected.ok).toBe(false);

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
    expect((await getPublicOwnerProfile(ctx.db)).announcement).toBeNull();
  });

  it("uploads avatar, qqQr, and wechatQr images and leaves zero orphan files under concurrent avatar uploads", async () => {
    const qqRes = await updateOwnerProfileImage({
      db: ctx.db,
      storage: ctx.storage,
      slot: "qqQr",
      buffer: await makeTestJpeg(90, 90),
    });
    expect(qqRes.ok).toBe(true);
    if (!qqRes.ok) return;
    expect(qqRes.profile.qqQrUrl).toMatch(/^\/api\/media\/profile\/qqQr\/.+\.webp$/);

    const wxRes = await updateOwnerProfileImage({
      db: ctx.db,
      storage: ctx.storage,
      slot: "wechatQr",
      buffer: await makeTestPng(90, 90),
    });
    expect(wxRes.ok).toBe(true);
    if (!wxRes.ok) return;
    expect(wxRes.profile.wechatQrUrl).toMatch(/^\/api\/media\/profile\/wechatQr\/.+\.webp$/);

    const avatarBuf = await makeTestPng(80, 80);
    const concurrent = await Promise.all(
      Array.from({ length: 4 }, () =>
        updateOwnerProfileImage({
          db: ctx.db,
          storage: ctx.storage,
          slot: "avatar",
          buffer: avatarBuf,
        })
      )
    );
    expect(concurrent.every((r) => r.ok)).toBe(true);

    const finalProfile = await getAdminOwnerProfile(ctx.db);
    const avatarDir = path.join(ctx.storageDir, "profile", "avatar");
    const filesRemaining = await fs.readdir(avatarDir);
    expect(filesRemaining).toHaveLength(1);
    expect(finalProfile.avatarObjectKey).toBe(`profile/avatar/${filesRemaining[0]}`);
  });

  it("rejects traversal, directory keys, and overlong keys safely in local storage adapter", async () => {
    const png = await makeTestPng(20, 20);
    await uploadImage({ storage: ctx.storage, buffer: png, folder: "profile/avatar" });

    expect(await ctx.storage.getObject("../package.json")).toBeNull();
    expect(await ctx.storage.getObject("profile")).toBeNull();
    expect(await ctx.storage.getObject("profile/avatar")).toBeNull();
    expect(await ctx.storage.getObject(`${"a".repeat(300)}.webp`)).toBeNull();

    await expect(
      ctx.storage.putObject({
        key: "../escape.webp",
        body: Buffer.from("x"),
        contentType: "image/webp",
      })
    ).rejects.toThrow();
  });
});
