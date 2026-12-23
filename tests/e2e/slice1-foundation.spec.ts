import path from "node:path";
import sharp from "sharp";
import { expect, test } from "@playwright/test";
import { createDatabase } from "@/db";
import { runMigrations } from "@/db/migrate";
import { ensureBootstrapAdmin } from "@/domain/auth";
import { ensureDefaultProfile } from "@/domain/profile";
import { truncateSlice1Tables } from "../integration/helpers/test-env";

const E2E_DATABASE_URL =
  process.env.DATABASE_URL ??
  "postgresql://sheepfish:sheepfish@127.0.0.1:5432/sheepfish_test";
const ADMIN_USER = process.env.ADMIN_BOOTSTRAP_USERNAME ?? "admin";
const INITIAL_PASSWORD = process.env.ADMIN_BOOTSTRAP_PASSWORD ?? "sheepfish-e2e-pass1";
const ROTATED_PASSWORD = "sheepfish-rotated-pass2";
const EVIDENCE_DIR = process.env.VERIFY_EVIDENCE_DIR;

async function resetE2eDatabase() {
  const handle = createDatabase(E2E_DATABASE_URL);
  try {
    await runMigrations(handle.db);
    await truncateSlice1Tables(handle.db);
    await ensureBootstrapAdmin({
      db: handle.db,
      username: ADMIN_USER,
      password: INITIAL_PASSWORD,
    });
    await ensureDefaultProfile(handle.db);
  } finally {
    await handle.close();
  }
}

async function createPngFixture(color: { r: number; g: number; b: number }) {
  return sharp({
    create: { width: 120, height: 120, channels: 3, background: color },
  })
    .png()
    .toBuffer();
}

test.describe("Slice 1 end-to-end real-browser probe", () => {
  test.beforeEach(async () => {
    await resetE2eDatabase();
  });

  test("enforces auth (including RSC and soft-nav), persists Owner Profile & WebP uploads across reload, wraps long mobile announcements, and revokes old sessions on password change", async ({
    browser,
    page,
    baseURL,
  }, testInfo) => {
    const pageErrors: string[] = [];
    const unexpectedHttpErrors: string[] = [];
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });
    page.on("response", (res) => {
      const status = res.status();
      if (status < 400) return;
      const url = res.url();
      const expectedNegativeCheck =
        (status === 401 && url.endsWith("/api/admin/auth/login")) ||
        (status === 400 && url.endsWith("/api/admin/profile/image"));
      if (!expectedNegativeCheck) {
        unexpectedHttpErrors.push(`${status} ${url}`);
      }
    });

    const isMobileProject = testInfo.project.name.includes("mobile");

    // 1. Unauthenticated /admin and unknown /admin/anything redirect to /admin/login
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/login$/);
    await page.goto("/admin/unknown-subpath");
    await expect(page).toHaveURL(/\/admin\/login$/);

    // 2. Invalid credentials show clear Chinese error without fake redirect
    await page.getByLabel("管理员账号").fill(ADMIN_USER);
    await page.getByLabel("密码").fill("definitely-wrong-pass");
    await page.getByTestId("login-submit").click();
    await expect(page.getByTestId("login-error")).toContainText("账号或密码错误");
    await expect(page).toHaveURL(/\/admin\/login$/);

    // 3. Valid login enters /admin
    await page.getByLabel("密码").fill(INITIAL_PASSWORD);
    await page.getByTestId("login-submit").click();
    await expect(page).toHaveURL(/\/admin$/);

    // 4. Edit Owner Profile including a long Douyin URL in announcement & save
    const secretWatermark = "INTERNAL_WM_DO_NOT_LEAK_991";
    const longAnnouncement =
      "五一漫展档期开放，详情见抖音主页：https://www.douyin.com/user/MS4wLjABAAAA_example_long_profile_token_1234567890";
    await page.getByLabel(/博主展示昵称/).fill("羊鱼私藏次元衣橱");
    await page.getByLabel(/抖音账号/).fill("@sheepfish_cos");
    await page.getByLabel(/首页置顶公告/).fill(longAnnouncement);
    await page.getByLabel(/微信号/).fill("sheepfish_wx_88");
    await page.getByLabel(/QQ 号/).fill("1008610010");
    await page.getByLabel(/默认防盗水印文案/).fill(secretWatermark);
    await page.getByTestId("profile-save-button").click();
    await expect(page.getByTestId("profile-save-success")).toBeVisible();

    // 5. Upload real PNGs for avatar, WeChat QR, QQ QR -> converted to WebP
    const avatarBuf = await createPngFixture({ r: 210, g: 75, b: 120 });
    const wechatQrBuf = await createPngFixture({ r: 28, g: 165, b: 92 });
    const qqQrBuf = await createPngFixture({ r: 40, g: 125, b: 220 });

    await page.getByTestId("upload-avatar").setInputFiles({
      name: "avatar.png",
      mimeType: "image/png",
      buffer: avatarBuf,
    });
    await expect(page.getByTestId("success-avatar")).toBeVisible();
    await expect(page.getByTestId("preview-avatar")).toBeVisible();

    await page.getByTestId("upload-wechatQr").setInputFiles({
      name: "wechat-qr.png",
      mimeType: "image/png",
      buffer: wechatQrBuf,
    });
    await expect(page.getByTestId("success-wechatQr")).toBeVisible();

    await page.getByTestId("upload-qqQr").setInputFiles({
      name: "qq-qr.png",
      mimeType: "image/png",
      buffer: qqQrBuf,
    });
    await expect(page.getByTestId("success-qqQr")).toBeVisible();

    // Spoofed non-image file triggers inline Chinese error without wiping valid QQ QR
    await page.getByTestId("upload-qqQr").setInputFiles({
      name: "spoof.png",
      mimeType: "image/png",
      buffer: Buffer.from("<script>alert('bad')</script>", "utf8"),
    });
    await expect(page.getByTestId("error-qqQr")).toContainText("仅支持");
    await expect(page.getByTestId("preview-qqQr")).toBeVisible();

    // 6. Hard reload /admin to prove real DB + storage persistence
    await page.reload();
    await expect(page.getByLabel(/博主展示昵称/)).toHaveValue("羊鱼私藏次元衣橱");
    await expect(page.getByLabel(/微信号/)).toHaveValue("sheepfish_wx_88");
    await expect(page.getByLabel(/默认防盗水印文案/)).toHaveValue(secretWatermark);
    const previewAvatarLoaded = await page
      .getByTestId("preview-avatar")
      .evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0);
    expect(previewAvatarLoaded).toBe(true);

    if (EVIDENCE_DIR && !isMobileProject) {
      await page.screenshot({ path: path.join(EVIDENCE_DIR, "desktop-admin.png"), fullPage: true });
    }

    // 7. Open fresh anonymous browser context at same viewport to verify public Lookbook, RSC guard, & mobile layout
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
      if (res.status() >= 400) {
        anonErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    try {
      // Unauthenticated partial RSC request must NEVER leak AdminOwnerProfile
      const rscProbe = await anonPage.request.get("/admin", {
        maxRedirects: 0,
        headers: {
          RSC: "1",
          "Next-Router-State-Tree": encodeURIComponent(
            JSON.stringify([
              "",
              {
                children: [
                  "admin",
                  {
                    children: [
                      "(protected)",
                      { children: ["security", { children: ["__PAGE__", {}] }] },
                    ],
                  },
                ],
              },
            ])
          ),
        },
      });
      const rscBody = await rscProbe.text();
      expect(rscBody).toContain("NEXT_REDIRECT");
      expect(rscBody).toContain("/admin/login");
      expect(rscBody).not.toContain(secretWatermark);
      expect(rscBody).not.toContain("avatarObjectKey");

      await anonPage.goto("/");
      await expect(anonPage.getByTestId("owner-display-name")).toHaveText("羊鱼私藏次元衣橱");
      await expect(anonPage.getByTestId("owner-douyin-handle")).toContainText("@sheepfish_cos");
      await expect(anonPage.getByTestId("owner-announcement")).toContainText("五一漫展档期开放");
      await expect(anonPage.getByTestId("wardrobe-empty-state")).toBeVisible();

      // Zero real horizontal overflow (without overflow-x: hidden masking) & announcement text fits inside card
      const layoutMetrics = await anonPage.evaluate(() => {
        const vw = window.innerWidth;
        const docScroll = document.documentElement.scrollWidth;
        const annBox = document.querySelector('[data-testid="owner-announcement"]');
        const annP = annBox?.querySelector("p");
        const loginLink = document.querySelector('[data-testid="footer-admin-link"]');
        return {
          vw,
          docScroll,
          annBoxRight: annBox?.getBoundingClientRect().right ?? 0,
          annPRight: annP?.getBoundingClientRect().right ?? 0,
          loginLinkRight: loginLink?.getBoundingClientRect().right ?? 0,
        };
      });
      expect(layoutMetrics.docScroll).toBeLessThanOrEqual(layoutMetrics.vw + 1);
      expect(layoutMetrics.annPRight).toBeLessThanOrEqual(layoutMetrics.annBoxRight + 1);
      expect(layoutMetrics.loginLinkRight).toBeLessThanOrEqual(layoutMetrics.vw + 1);

      // Avatar image actually loaded from storage
      const publicAvatarLoaded = await anonPage
        .getByTestId("owner-avatar")
        .evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0);
      expect(publicAvatarLoaded).toBe(true);

      if (EVIDENCE_DIR && isMobileProject) {
        await anonPage.screenshot({
          path: path.join(EVIDENCE_DIR, "mobile-public.png"),
          fullPage: true,
        });
      }

      // Public HTML & API must NOT leak internal watermark config
      const htmlContent = await anonPage.content();
      expect(htmlContent).not.toContain(secretWatermark);
      const publicApiRes = await anonPage.request.get("/api/public/profile");
      expect(publicApiRes.status()).toBe(200);
      const publicApiText = await publicApiRes.text();
      expect(publicApiText).not.toContain(secretWatermark);
      expect(publicApiText).not.toContain("ObjectKey");

      // Open floating contact drawer (zero gate) & verify QR images + copy feedback
      await anonPage.getByTestId("floating-contact-button").click();
      await expect(anonPage.getByTestId("contact-drawer")).toBeVisible();

      const wechatQrLoaded = await anonPage
        .getByTestId("contact-wechat-qr")
        .evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0);
      const qqQrLoaded = await anonPage
        .getByTestId("contact-qq-qr")
        .evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0);
      expect(wechatQrLoaded).toBe(true);
      expect(qqQrLoaded).toBe(true);

      await anonPage.getByTestId("copy-wechat-button").click();
      await expect(anonPage.getByTestId("copy-feedback-wechat")).toBeVisible();
      await anonPage.getByTestId("copy-qq-button").click();
      await expect(anonPage.getByTestId("copy-feedback-qq")).toBeVisible();

      if (EVIDENCE_DIR && isMobileProject) {
        await anonPage.screenshot({
          path: path.join(EVIDENCE_DIR, "mobile-contact.png"),
        });
      }

      // Reserved /rules and /packing routes load cleanly without 404
      await anonPage.goto("/rules");
      await expect(anonPage.getByRole("heading", { name: "租衣与赔偿规则" })).toBeVisible();
      await anonPage.goto("/packing");
      await expect(anonPage.getByRole("heading", { name: "返还打包规范" })).toBeVisible();
      expect(anonErrors).toEqual([]);
    } finally {
      await anonContext.close();
    }

    // 8. Second admin session is immediately kicked on BOTH API and soft-nav click when password changes
    const secondAdminContext = await browser.newContext({
      viewport: page.viewportSize() ?? { width: 1280, height: 800 },
      baseURL,
    });
    const secondAdminPage = await secondAdminContext.newPage();
    try {
      await secondAdminPage.goto("/admin/login");
      await secondAdminPage.getByLabel("管理员账号").fill(ADMIN_USER);
      await secondAdminPage.getByLabel("密码").fill(INITIAL_PASSWORD);
      await secondAdminPage.getByTestId("login-submit").click();
      await expect(secondAdminPage).toHaveURL(/\/admin$/);
      await secondAdminPage.goto("/admin/security");
      await expect(secondAdminPage).toHaveURL(/\/admin\/security$/);

      // Session A changes password
      await page.goto("/admin/security");
      await page.getByLabel("当前密码").fill(INITIAL_PASSWORD);
      await page.getByLabel(/新密码（至少 8 位）/).fill(ROTATED_PASSWORD);
      await page.getByLabel("确认新密码").fill(ROTATED_PASSWORD);
      await page.getByTestId("password-submit").click();
      await expect(page.getByTestId("password-success")).toBeVisible();

      // Session B must be rejected on API AND redirected to /admin/login on soft navigation click
      const secondApiCheck = await secondAdminPage.request.get("/api/admin/profile");
      expect(secondApiCheck.status()).toBe(401);

      await secondAdminPage.getByRole("link", { name: "名片与联系" }).first().click();
      await expect(secondAdminPage).toHaveURL(/\/admin\/login$/);
      expect(await secondAdminPage.content()).not.toContain(secretWatermark);
    } finally {
      await secondAdminContext.close();
    }

    // 9. Logout and re-login with the new password
    await page
      .getByTestId(isMobileProject ? "admin-logout-mobile" : "admin-logout-desktop")
      .click();
    await expect(page).toHaveURL(/\/admin\/login$/);

    await page.getByLabel("管理员账号").fill(ADMIN_USER);
    await page.getByLabel("密码").fill(ROTATED_PASSWORD);
    await page.getByTestId("login-submit").click();
    await expect(page).toHaveURL(/\/admin$/);

    expect(pageErrors).toEqual([]);
    expect(unexpectedHttpErrors).toEqual([]);
  });
});
