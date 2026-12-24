import path from "node:path";
import sharp from "sharp";
import { expect, test, type Page } from "@playwright/test";
import { createDatabase } from "@/db";
import { runMigrations } from "@/db/migrate";
import { ensureBootstrapAdmin } from "@/domain/auth";
import { createCostume } from "@/domain/costume";
import { ensureDefaultProfile } from "@/domain/profile";
import { makeTestMp4 } from "../integration/helpers/media-fixtures";
import { truncateAllTables } from "../integration/helpers/test-env";

const E2E_DATABASE_URL =
  process.env.DATABASE_URL ??
  "postgresql://sheepfish:sheepfish@127.0.0.1:5432/sheepfish_test";
const ADMIN_USER = process.env.ADMIN_BOOTSTRAP_USERNAME ?? "admin";
const INITIAL_PASSWORD = process.env.ADMIN_BOOTSTRAP_PASSWORD ?? "sheepfish-e2e-pass1";
const EVIDENCE_DIR = process.env.VERIFY_EVIDENCE_DIR;

async function resetE2eDatabaseAndSeedCostume() {
  const handle = createDatabase(E2E_DATABASE_URL);
  try {
    await runMigrations(handle.db);
    await truncateAllTables(handle.db);
    await ensureBootstrapAdmin({
      db: handle.db,
      username: ADMIN_USER,
      password: INITIAL_PASSWORD,
    });
    await ensureDefaultProfile(handle.db);
    const created = await createCostume({
      db: handle.db,
      input: {
        title: "芙宁娜水神礼服全套",
        characterName: "芙宁娜",
        ipSeries: "原神",
        sizeLabel: "S",
        slug: "furina-media-e2e",
        baseRentPrice: 120,
        depositAmount: 30,
        securityDepositAmount: 200,
        publishStatus: "published",
        sortOrder: 1,
        descriptionNotes: "含礼帽、披肩与胸饰细节",
      },
    });
    if (!created.ok) {
      throw new Error(`Failed to seed costume: ${created.code}`);
    }
    return created.costume;
  } finally {
    await handle.close();
  }
}

async function makePngBuffer(rgb: { r: number; g: number; b: number }): Promise<Buffer> {
  return sharp({
    create: {
      width: 640,
      height: 800,
      channels: 3,
      background: rgb,
    },
  })
    .png()
    .toBuffer();
}

async function assertNoHorizontalOverflow(page: Page) {
  const metrics = await page.evaluate(() => ({
    vw: window.innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.vw + 1);
}

test.describe("Slice 3 Costume media pipeline, watermark, short clip & external links E2E", () => {
  test("uploads photos with watermark, mp4 short clip, and external video links, persists reorder, rejects invalid files, and renders sanitized public showcase", async ({
    browser,
    page,
    baseURL,
  }, testInfo) => {
    const seeded = await resetE2eDatabaseAndSeedCostume();
    const pageErrors: string[] = [];
    const unexpectedHttpErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const text = msg.text();
        if (!text.includes("400 (Bad Request)") && !text.includes("413 (Payload Too Large)")) {
          pageErrors.push(`console.error: ${text}`);
        }
      }
    });
    page.on("response", (res) => {
      const status = res.status();
      if (status < 400) return;
      const url = res.url();
      const expectedNegative =
        (status === 400 || status === 413) && url.includes(`/api/admin/costumes/${seeded.id}/media`);
      if (!expectedNegative) {
        unexpectedHttpErrors.push(`${status} ${url}`);
      }
    });

    const isMobileProject = testInfo.project.name.includes("mobile");
    const pngPlain = await makePngBuffer({ r: 72, g: 130, b: 196 });
    const pngWatermarked = await makePngBuffer({ r: 224, g: 164, b: 184 });
    const pngCover = await makePngBuffer({ r: 100, g: 82, b: 148 });
    const testMp4 = makeTestMp4();

    await page.goto(`/admin/costumes/${seeded.id}`);
    await expect(page).toHaveURL(/\/admin\/login$/);
    await page.getByLabel("管理员账号").fill(ADMIN_USER);
    await page.getByLabel("密码").fill(INITIAL_PASSWORD);
    await page.getByTestId("login-submit").click();
    await expect(page).toHaveURL(/\/admin$/);

    await page.goto(`/admin/costumes/${seeded.id}`);
    await expect(page.getByTestId("costume-media-manager")).toBeVisible();
    if (isMobileProject) {
      await assertNoHorizontalOverflow(page);
    }

    await page.getByTestId("watermark-toggle-checkbox").uncheck();
    await page.getByTestId("gallery-photo-upload-input").setInputFiles({
      name: "plain-detail.png",
      mimeType: "image/png",
      buffer: pngPlain,
    });
    await expect(page.getByTestId("gallery-upload-notice")).toBeVisible();
    await expect(page.locator('[data-testid^="admin-gallery-item-"]')).toHaveCount(1);

    await page.getByTestId("watermark-toggle-checkbox").check();
    await page.getByTestId("watermark-text-input").fill("@羊鱼Cos实拍");
    await page.getByTestId("gallery-photo-upload-input").setInputFiles({
      name: "watermarked-front.png",
      mimeType: "image/png",
      buffer: pngWatermarked,
    });
    await expect(page.locator('[data-testid^="admin-gallery-item-"]')).toHaveCount(2);

    const galleryItemsBeforeMove = page.locator('[data-testid^="admin-gallery-item-"]');
    const firstItemIdBefore = (
      await galleryItemsBeforeMove.nth(0).getAttribute("data-testid")
    )?.replace("admin-gallery-item-", "");
    const secondItemIdBefore = (
      await galleryItemsBeforeMove.nth(1).getAttribute("data-testid")
    )?.replace("admin-gallery-item-", "");
    expect(firstItemIdBefore).toBeTruthy();
    expect(secondItemIdBefore).toBeTruthy();

    await expect(page.getByTestId(`photo-watermark-badge-${secondItemIdBefore}`)).toContainText("水印");

    await page.getByTestId(`gallery-move-up-${secondItemIdBefore}`).click();
    await expect(
      page.locator('[data-testid^="admin-gallery-item-"]').nth(0)
    ).toHaveAttribute("data-testid", `admin-gallery-item-${secondItemIdBefore}`);

    await page.getByTestId("short-clip-upload-input").setInputFiles({
      name: "try-on.mp4",
      mimeType: "video/mp4",
      buffer: testMp4,
    });
    await expect(page.getByTestId("admin-short-clip-preview")).toBeVisible();
    await expect(page.getByTestId("admin-short-clip-video")).toBeVisible();

    await page.getByTestId("link-platform-select").selectOption("douyin");
    await page.getByTestId("link-title-input").fill("芙宁娜全身动态试穿正片");
    await page.getByTestId("link-url-input").fill("https://www.douyin.com/video/7400000000000000001");
    await page.getByTestId("link-token-input").fill("9.12 复制打开抖音，查看羊鱼芙宁娜试穿");
    await page.getByTestId("link-cover-upload-input").setInputFiles({
      name: "douyin-cover.png",
      mimeType: "image/png",
      buffer: pngCover,
    });
    await expect(page.getByTestId("link-cover-preview")).toBeVisible();
    await page.getByTestId("link-submit-button").click();
    await expect(page.getByTestId("external-link-notice")).toBeVisible();
    await expect(page.locator('[data-testid^="admin-external-link-item-"]')).toHaveCount(1);

    await page.getByTestId("link-platform-select").selectOption("xiaohongshu");
    await page.getByTestId("link-title-input").fill("芙宁娜礼帽与配饰特写");
    await page.getByTestId("link-url-input").fill("https://www.xiaohongshu.com/explore/665544332211");
    await page.getByTestId("link-token-input").fill("复制打开小红书看芙宁娜细节笔记");
    await page.getByTestId("link-submit-button").click();
    await expect(page.locator('[data-testid^="admin-external-link-item-"]')).toHaveCount(2);

    await page.getByTestId("gallery-photo-upload-input").setInputFiles({
      name: "spoofed.png",
      mimeType: "image/png",
      buffer: Buffer.from("not-a-real-image-payload"),
    });
    await expect(page.getByTestId("gallery-upload-error")).toBeVisible();
    await expect(page.locator('[data-testid^="admin-gallery-item-"]')).toHaveCount(2);

    const oversizedClip = Buffer.alloc(15 * 1024 * 1024 + 128, 0);
    await page.getByTestId("short-clip-upload-input").setInputFiles({
      name: "too-big.mp4",
      mimeType: "video/mp4",
      buffer: oversizedClip,
    });
    await expect(page.getByTestId("short-clip-upload-error")).toBeVisible();
    await expect(page.getByTestId("admin-short-clip-preview")).toBeVisible();

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator('[data-testid^="admin-gallery-item-"]')).toHaveCount(2);
    await expect(
      page.locator('[data-testid^="admin-gallery-item-"]').nth(0)
    ).toHaveAttribute("data-testid", `admin-gallery-item-${secondItemIdBefore}`);
    await expect(page.getByTestId(`photo-watermark-badge-${secondItemIdBefore}`)).toContainText("水印");
    await expect(page.getByTestId("admin-short-clip-preview")).toBeVisible();
    await expect(page.locator('[data-testid^="admin-external-link-item-"]')).toHaveCount(2);

    if (EVIDENCE_DIR) {
      await page.screenshot({
        path: path.join(EVIDENCE_DIR, `slice3-admin-${testInfo.project.name}.png`),
        fullPage: true,
      });
    }

    const anonContext = await browser.newContext({
      baseURL,
      viewport: isMobileProject ? { width: 390, height: 844 } : { width: 1280, height: 800 },
      isMobile: isMobileProject,
      hasTouch: isMobileProject,
      permissions: ["clipboard-read", "clipboard-write"],
    });
    const anonPage = await anonContext.newPage();
    const anonErrors: string[] = [];
    const mediaStatuses: Array<{ url: string; status: number }> = [];
    anonPage.on("pageerror", (err) => anonErrors.push(err.message));
    anonPage.on("console", (msg) => {
      if (msg.type() === "error") {
        anonErrors.push(`console.error: ${msg.text()}`);
      }
    });
    anonPage.on("response", (res) => {
      if (res.url().includes("/api/media/")) {
        mediaStatuses.push({ url: res.url(), status: res.status() });
      }
    });

    await anonPage.goto("/");
    const coverImg = anonPage.getByTestId("costume-cover-furina-media-e2e");
    await expect(coverImg).toBeVisible();
    await expect
      .poll(() =>
        coverImg.evaluate((el) => (el instanceof HTMLImageElement ? el.naturalWidth : 0))
      )
      .toBeGreaterThan(0);
    await expect(anonPage.getByTestId("costume-short-clip-badge-furina-media-e2e")).toBeVisible();
    if (isMobileProject) {
      await assertNoHorizontalOverflow(anonPage);
    }

    await anonPage.getByTestId("costume-card-furina-media-e2e").click();
    await expect(anonPage).toHaveURL(/\/costumes\/furina-media-e2e$/);
    if (isMobileProject) {
      await assertNoHorizontalOverflow(anonPage);
    }

    await expect(anonPage.getByTestId("costume-short-clip-video")).toBeVisible();
    const clipSrc = await anonPage.getByTestId("costume-short-clip-video").getAttribute("src");
    expect(clipSrc).toMatch(/^\/api\/media\//);
    const rangeRes = await anonPage.request.get(`${baseURL}${clipSrc}`, {
      headers: { Range: "bytes=0-15" },
    });
    expect(rangeRes.status()).toBe(206);

    await anonPage.getByTestId("media-tab-gallery").click();
    await expect(anonPage.getByTestId("gallery-counter")).toContainText("1 / 2");
    await expect
      .poll(() =>
        anonPage
          .getByTestId("gallery-active-image")
          .evaluate((el) => (el instanceof HTMLImageElement ? el.naturalWidth : 0))
      )
      .toBeGreaterThan(0);

    await anonPage.getByTestId("gallery-thumb-1").click();
    await expect(anonPage.getByTestId("gallery-counter")).toContainText("2 / 2");

    await anonPage.getByTestId("gallery-zoom-button").click();
    await expect(anonPage.getByTestId("costume-photo-lightbox")).toBeVisible();
    await anonPage.getByTestId("lightbox-close-button").click();
    await expect(anonPage.getByTestId("costume-photo-lightbox")).toBeHidden();

    const linksSection = anonPage.getByTestId("costume-external-links");
    await expect(linksSection).toBeVisible();
    const douyinCard = linksSection.locator("article").filter({ hasText: "芙宁娜全身动态试穿正片" });
    await expect(douyinCard).toBeVisible();
    const douyinCover = douyinCard.locator("img");
    await expect
      .poll(() =>
        douyinCover.evaluate((el) => (el instanceof HTMLImageElement ? el.naturalWidth : 0))
      )
      .toBeGreaterThan(0);
    const douyinOpenLink = douyinCard.locator("a");
    await expect(douyinOpenLink).toHaveAttribute("target", "_blank");
    await expect(douyinOpenLink).toHaveAttribute("rel", "noopener noreferrer");

    const xhsCard = linksSection.locator("article").filter({ hasText: "芙宁娜礼帽与配饰特写" });
    await expect(xhsCard).toBeVisible();

    await douyinCard.locator("button").click();
    await expect(douyinCard.locator('[data-testid^="copy-costume-video-feedback-"]')).toBeVisible();

    const publicApiRes = await anonPage.request.get(`${baseURL}/api/public/costumes/furina-media-e2e`);
    expect(publicApiRes.status()).toBe(200);
    const publicApiText = await publicApiRes.text();
    expect(publicApiText).not.toContain("objectKey");
    expect(publicApiText).not.toContain("coverObjectKey");

    if (EVIDENCE_DIR) {
      await anonPage.screenshot({
        path: path.join(EVIDENCE_DIR, `slice3-public-${testInfo.project.name}.png`),
        fullPage: true,
      });
    }

    expect(mediaStatuses.every((item) => item.status < 400)).toBe(true);
    expect(anonErrors).toEqual([]);
    await anonContext.close();

    expect(pageErrors).toEqual([]);
    expect(unexpectedHttpErrors).toEqual([]);
  });
});
