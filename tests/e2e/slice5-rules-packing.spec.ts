import path from "node:path";
import sharp from "sharp";
import { expect, test } from "@playwright/test";
import { createDatabase } from "@/db";
import { runMigrations } from "@/db/migrate";
import { ensureBootstrapAdmin } from "@/domain/auth";
import { ensureDefaultProfile } from "@/domain/profile";
import { ensureDefaultRulesAndPacking } from "@/domain/rules";
import { truncateSlice1Tables } from "../integration/helpers/test-env";

const E2E_DATABASE_URL =
  process.env.DATABASE_URL ??
  "postgresql://sheepfish:sheepfish@127.0.0.1:5432/sheepfish_test";
const ADMIN_USER = process.env.ADMIN_BOOTSTRAP_USERNAME ?? "admin";
const ADMIN_PASSWORD = process.env.ADMIN_BOOTSTRAP_PASSWORD ?? "sheepfish-e2e-pass1";
const EVIDENCE_DIR = process.env.VERIFY_EVIDENCE_DIR;

async function resetE2eDatabase() {
  const handle = createDatabase(E2E_DATABASE_URL);
  try {
    await runMigrations(handle.db);
    await truncateSlice1Tables(handle.db);
    await ensureBootstrapAdmin({
      db: handle.db,
      username: ADMIN_USER,
      password: ADMIN_PASSWORD,
    });
    await ensureDefaultProfile(handle.db);
    await ensureDefaultRulesAndPacking(handle.db);
  } finally {
    await handle.close();
  }
}

async function createPngFixture(color: { r: number; g: number; b: number }) {
  return sharp({
    create: { width: 160, height: 120, channels: 3, background: color },
  })
    .png()
    .toBuffer();
}

test.describe("Slice 5 end-to-end real-browser probe (Rules & Packing)", () => {
  test.beforeEach(async () => {
    await resetE2eDatabase();
  });

  test("renders default templates on /rules & /packing, persists admin rule/packing edits & WebP step photos across reload, supports lightbox/self-check/copy-token, and deletes via in-app confirm modal", async ({
    browser,
    page,
    baseURL,
  }, testInfo) => {
    const pageErrors: string[] = [];
    const unexpectedHttpErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("response", (res) => {
      if (res.status() >= 400) {
        unexpectedHttpErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    const isMobileProject = testInfo.project.name.includes("mobile");

    // 1. Anonymous user navigates from / to /rules and /packing and sees default templates without overflow
    await page.goto("/");
    await page.getByRole("link", { name: "租衣规则" }).click();
    await expect(page).toHaveURL(/\/rules$/);
    await expect(page.getByRole("heading", { name: "租衣与赔偿规则" })).toBeVisible();
    await expect(page.getByTestId("rules-priority-section")).toBeVisible();
    await expect(page.getByTestId("public-rule-card")).toHaveCount(7);

    const rulesOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1
    );
    expect(rulesOverflow).toBe(true);

    await page.goto("/");
    await page.getByRole("link", { name: "返还打包" }).click();
    await expect(page).toHaveURL(/\/packing$/);
    await expect(page.getByRole("heading", { name: "返还打包规范" })).toBeVisible();
    await expect(page.getByTestId("public-packing-step")).toHaveCount(5);
    await expect(page.getByTestId("packing-selfcheck-progress")).toContainText("0/5");

    const packingOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1
    );
    expect(packingOverflow).toBe(true);

    // Unauthenticated access to /admin/rules and /admin/packing redirects to login
    await page.goto("/admin/rules");
    await expect(page).toHaveURL(/\/admin\/login$/);
    await page.goto("/admin/packing");
    await expect(page).toHaveURL(/\/admin\/login$/);

    // 2. Admin login -> /admin/rules: edit first rule and create one disabled rule
    await page.getByLabel("管理员账号").fill(ADMIN_USER);
    await page.getByLabel("密码").fill(ADMIN_PASSWORD);
    await page.getByTestId("login-submit").click();
    await expect(page).toHaveURL(/\/admin$/);

    await page.getByRole("link", { name: "租衣规则" }).first().click();
    await expect(page).toHaveURL(/\/admin\/rules$/);
    await expect(page.getByTestId("admin-rules-list")).toBeVisible();

    await page.getByTestId("edit-rule-1").click();
    await page.getByLabel(/规则卡片标题/).fill("升级版一客一洗卫生承诺");
    await page.getByTestId("rule-item-input-0").fill("每套均严格执行一客一洗与紫外线除味护理");
    await page.getByTestId("save-rule-button").click();
    await expect(page.getByTestId("rules-status-banner")).toContainText("升级版一客一洗卫生承诺");

    await page.getByTestId("add-rule-button").click();
    await page.getByLabel(/规则卡片标题/).fill("仅内部可见草稿规则");
    await page.getByTestId("rule-item-input-0").fill("此条目停用状态，前台严禁展示");
    await page.getByTestId("rule-published-checkbox").uncheck();
    await page.getByTestId("save-rule-button").click();
    await expect(page.getByTestId("rules-status-banner")).toContainText("仅内部可见草稿规则");

    // Hard reload /admin/rules to confirm persistence
    await page.reload();
    await expect(page.getByTestId("admin-rules-list")).toContainText("升级版一客一洗卫生承诺");
    await expect(page.getByTestId("admin-rules-list")).toContainText("仅内部可见草稿规则");

    // 3. Admin navigates to /admin/packing -> creates a step with real PNG photo and Douyin external video link
    await page.getByRole("link", { name: "返还打包" }).first().click();
    await expect(page).toHaveURL(/\/admin\/packing$/);

    const newStepTitle = "重工裙撑 8 字折叠教程";
    await page.getByTestId("add-packing-button").click();
    await page.getByLabel(/步骤标题/).fill(newStepTitle);
    await page
      .getByLabel(/步骤详细说明/)
      .fill("握住裙撑两侧对称向内扭转呈 8 字折叠，再装入原配收纳袋避免钢圈变形。");
    await page.getByLabel(/寄回前自检提示/).fill("确认裙撑已按 8 字折叠装袋无弯折");

    const stepPngA = await createPngFixture({ r: 205, g: 85, b: 135 });
    const stepPngB = await sharp({
      create: { width: 1200, height: 800, channels: 3, background: { r: 90, g: 140, b: 210 } },
    })
      .png()
      .toBuffer();
    const coverPng = await createPngFixture({ r: 240, g: 165, b: 80 });

    await page.getByTestId("packing-photo-upload").setInputFiles({
      name: "hoop-skirt-step-1.png",
      mimeType: "image/png",
      buffer: stepPngA,
    });
    await expect(page.getByTestId("draft-packing-photo-0")).toBeVisible();

    await page.getByTestId("packing-photo-upload").setInputFiles({
      name: "hoop-skirt-step-2.png",
      mimeType: "image/png",
      buffer: stepPngB,
    });
    await expect(page.getByTestId("draft-packing-photo-1")).toBeVisible();

    await page.getByTestId("add-video-link-button").click();
    await page.getByTestId("video-platform-0").selectOption("douyin");
    await page.getByTestId("video-title-0").fill("30 秒学会 8 字叠裙撑");
    await page.getByTestId("video-url-0").fill("https://v.douyin.com/sheepfish-packing/");
    await page
      .getByTestId("video-share-token-0")
      .fill("8.66 复制打开抖音，查看【羊鱼 Cos 服打包示范】");
    await page.getByTestId("video-cover-upload-0").setInputFiles({
      name: "video-cover.png",
      mimeType: "image/png",
      buffer: coverPng,
    });
    await expect(page.getByAltText("视频封面图")).toBeVisible();

    await page.getByTestId("save-packing-button").click();
    await expect(page.getByTestId("packing-status-banner")).toContainText(newStepTitle);

    // Hard reload /admin/packing to prove DB + WebP image persistence
    await page.reload();
    const createdCard = page
      .locator('[data-testid^="admin-packing-card-"]')
      .filter({ hasText: newStepTitle });
    await expect(createdCard).toBeVisible();
    const adminPhotoLoaded = await createdCard
      .locator("img")
      .first()
      .evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0);
    expect(adminPhotoLoaded).toBe(true);

    if (EVIDENCE_DIR && !isMobileProject) {
      await page.screenshot({
        path: path.join(EVIDENCE_DIR, "slice5-desktop-admin-packing.png"),
        fullPage: true,
      });
    }

    // 4. Fresh anonymous browser context checks /rules & /packing
    const anonContext = await browser.newContext({
      viewport: page.viewportSize() ?? { width: 390, height: 844 },
      baseURL,
    });
    const anonPage = await anonContext.newPage();
    const anonErrors: string[] = [];
    anonPage.on("pageerror", (err) => anonErrors.push(err.message));
    anonPage.on("console", (msg) => {
      if (msg.type() === "error") anonErrors.push(msg.text());
    });
    anonPage.on("response", (res) => {
      if (res.status() >= 400) anonErrors.push(`${res.status()} ${res.url()}`);
    });

    try {
      await anonPage.goto("/rules");
      await expect(anonPage.getByRole("heading", { name: "升级版一客一洗卫生承诺" })).toBeVisible();
      await expect(anonPage.locator("body")).not.toContainText("仅内部可见草稿规则");
      expect(
        await anonPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
      ).toBe(true);

      const publicRulesApi = await anonPage.request.get("/api/public/rules");
      expect(publicRulesApi.status()).toBe(200);
      expect(await publicRulesApi.text()).not.toContain("仅内部可见草稿规则");

      if (EVIDENCE_DIR && isMobileProject) {
        await anonPage.screenshot({
          path: path.join(EVIDENCE_DIR, "slice5-mobile-public-rules.png"),
          fullPage: true,
        });
      }

      await anonPage.goto("/packing");
      const publicStepCard = anonPage
        .getByTestId("public-packing-step")
        .filter({ hasText: newStepTitle });
      await expect(publicStepCard).toBeVisible();

      // Photo loads cleanly & opens lightbox with Prev/Next strictly within viewport bounds
      const publicPhotoImg = publicStepCard.getByTestId("packing-step-photo-img").first();
      const publicPhotoLoaded = await publicPhotoImg.evaluate(
        (el: HTMLImageElement) => el.complete && el.naturalWidth > 0
      );
      expect(publicPhotoLoaded).toBe(true);

      await publicStepCard.getByTestId("packing-step-photo-btn").first().click();
      await expect(anonPage.getByTestId("packing-photo-lightbox")).toBeVisible();
      const lightboxLoaded = await anonPage
        .getByTestId("lightbox-active-image")
        .evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0);
      expect(lightboxLoaded).toBe(true);

      const lightboxBounds = await anonPage.evaluate(() => {
        const prev = document
          .querySelector('[data-testid="lightbox-prev-button"]')
          ?.getBoundingClientRect();
        const next = document
          .querySelector('[data-testid="lightbox-next-button"]')
          ?.getBoundingClientRect();
        return {
          winW: window.innerWidth,
          prevLeft: prev?.left ?? -1,
          prevRight: prev?.right ?? 9999,
          nextLeft: next?.left ?? -1,
          nextRight: next?.right ?? 9999,
        };
      });
      expect(lightboxBounds.prevLeft).toBeGreaterThanOrEqual(0);
      expect(lightboxBounds.nextRight).toBeLessThanOrEqual(lightboxBounds.winW + 1);

      await anonPage.getByTestId("lightbox-next-button").click();
      await expect(anonPage.getByTestId("packing-photo-lightbox")).toContainText("2/2");
      await anonPage.getByTestId("lightbox-close-button").click();
      await expect(anonPage.getByTestId("packing-photo-lightbox")).toHaveCount(0);

      // Interactive pre-return self-check checklist toggle
      const checklistItem = anonPage
        .locator('[data-testid^="selfcheck-item-"]')
        .filter({ hasText: "确认裙撑已按 8 字折叠装袋无弯折" });
      await expect(checklistItem).toHaveAttribute("aria-checked", "false");
      await checklistItem.click();
      await expect(checklistItem).toHaveAttribute("aria-checked", "true");
      await expect(anonPage.getByTestId("packing-selfcheck-progress")).toContainText("1/6");

      // External Douyin video link attributes + cover image + copy token feedback
      const videoCard = publicStepCard.getByTestId("packing-video-card");
      const coverLoaded = await videoCard
        .locator("img")
        .first()
        .evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0);
      expect(coverLoaded).toBe(true);

      const videoLink = publicStepCard.getByTestId("packing-video-open-link");
      await expect(videoLink).toHaveAttribute("href", "https://v.douyin.com/sheepfish-packing/");
      await expect(videoLink).toHaveAttribute("target", "_blank");
      const rel = await videoLink.getAttribute("rel");
      expect(rel).toContain("noopener");
      expect(rel).toContain("noreferrer");

      await publicStepCard.getByTestId("copy-video-token-btn").click();
      await expect(publicStepCard.getByTestId("copy-video-token-feedback")).toBeVisible();

      // Public API sanitization check
      const publicPackingApi = await anonPage.request.get("/api/public/packing");
      expect(publicPackingApi.status()).toBe(200);
      const publicPackingText = await publicPackingApi.text();
      expect(publicPackingText).not.toContain("objectKey");
      expect(publicPackingText).not.toContain("coverObjectKey");

      expect(
        await anonPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
      ).toBe(true);

      if (EVIDENCE_DIR && isMobileProject) {
        await anonPage.screenshot({
          path: path.join(EVIDENCE_DIR, "slice5-mobile-public-packing.png"),
          fullPage: true,
        });
      }

      // 5. Admin deletes the newly added step via in-app confirm modal (cancel keeps, confirm deletes)
      await createdCard.locator('[data-testid^="delete-packing-"]').click();
      await expect(page.getByTestId("confirm-modal")).toBeVisible();
      await expect(page.getByTestId("confirm-modal-item-title")).toHaveText(newStepTitle);
      await page.getByTestId("confirm-modal-cancel").click();
      await expect(page.getByTestId("confirm-modal")).toHaveCount(0);
      await expect(createdCard).toBeVisible();

      await createdCard.locator('[data-testid^="delete-packing-"]').click();
      await expect(page.getByTestId("confirm-modal")).toBeVisible();
      await page.getByTestId("confirm-modal-confirm").click();
      await expect(page.getByTestId("confirm-modal")).toHaveCount(0);
      await expect(createdCard).toHaveCount(0);

      // Verify 80-char unbroken rule title does not overflow status banner on mobile 390x844
      await page.getByRole("link", { name: "租衣规则" }).first().click();
      await expect(page).toHaveURL(/\/admin\/rules$/);
      const longTitle = "A".repeat(80);
      await page.getByTestId("add-rule-button").click();
      await page.getByLabel(/规则卡片标题/).fill(longTitle);
      await page.getByTestId("rule-item-input-0").fill("测试超长连续英文标题在手机状态横幅不横向溢出");
      await page.getByTestId("save-rule-button").click();
      await expect(page.getByTestId("rules-status-banner")).toContainText(longTitle);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
      ).toBe(true);

      // 6. Anonymous reload confirms deleted step is removed
      await anonPage.reload();
      await expect(anonPage.locator("body")).not.toContainText(newStepTitle);
      await expect(anonPage.getByTestId("public-packing-step")).toHaveCount(5);

      expect(anonErrors).toEqual([]);
    } finally {
      await anonContext.close();
    }

    expect(pageErrors).toEqual([]);
    expect(unexpectedHttpErrors).toEqual([]);
  });
});
