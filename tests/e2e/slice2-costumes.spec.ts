import path from "node:path";
import { expect, test } from "@playwright/test";
import { createDatabase } from "@/db";
import { runMigrations } from "@/db/migrate";
import { ensureBootstrapAdmin } from "@/domain/auth";
import { createCostume } from "@/domain/costume";
import { ensureDefaultProfile } from "@/domain/profile";
import { truncateAllTables } from "../integration/helpers/test-env";

const E2E_DATABASE_URL =
  process.env.DATABASE_URL ??
  "postgresql://sheepfish:sheepfish@127.0.0.1:5432/sheepfish_test";
const ADMIN_USER = process.env.ADMIN_BOOTSTRAP_USERNAME ?? "admin";
const INITIAL_PASSWORD = process.env.ADMIN_BOOTSTRAP_PASSWORD ?? "sheepfish-e2e-pass1";
const EVIDENCE_DIR = process.env.VERIFY_EVIDENCE_DIR;

async function resetE2eDatabase() {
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
  } finally {
    await handle.close();
  }
}

async function assertNoHorizontalOverflow(page: import("@playwright/test").Page) {
  const metrics = await page.evaluate(() => ({
    vw: window.innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.vw + 1);
}

test.describe("Slice 2 Costume admin CRUD & 100-costume Lookbook E2E", () => {
  test.beforeEach(async () => {
    await resetE2eDatabase();
  });

  test("enforces draft isolation & 404, persists edits across reload, supports Lookbook search/filters/detail/contact-copy, and requires in-app delete confirmation", async ({
    browser,
    page,
    baseURL,
  }, testInfo) => {
    const pageErrors: string[] = [];
    const unexpectedHttpErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const text = msg.text();
        if (!text.includes("409 (Conflict)")) {
          pageErrors.push(`console.error: ${text}`);
        }
      }
    });
    page.on("response", (res) => {
      const status = res.status();
      if (status < 400) return;
      const url = res.url();
      const expectedNegative = status === 409 && url.endsWith("/api/admin/costumes");
      if (!expectedNegative) {
        unexpectedHttpErrors.push(`${status} ${url}`);
      }
    });

    const isMobileProject = testInfo.project.name.includes("mobile");

    // 1. Unauthenticated /admin/costumes redirects to /admin/login
    await page.goto("/admin/costumes");
    await expect(page).toHaveURL(/\/admin\/login$/);
    await page.goto("/admin/costumes/new");
    await expect(page).toHaveURL(/\/admin\/login$/);

    // 2. Admin login & navigate to /admin/costumes
    await page.getByLabel("管理员账号").fill(ADMIN_USER);
    await page.getByLabel("密码").fill(INITIAL_PASSWORD);
    await page.getByTestId("login-submit").click();
    await expect(page).toHaveURL(/\/admin$/);

    await page.getByRole("link", { name: "服装衣橱" }).first().click();
    await expect(page).toHaveURL(/\/admin\/costumes$/);
    await expect(page.getByTestId("admin-costumes-empty")).toBeVisible();
    await assertNoHorizontalOverflow(page);

    // 3. Create a draft costume (furina-fontaine-m)
    await page.getByTestId("admin-new-costume-link").click();
    await expect(page).toHaveURL(/\/admin\/costumes\/new$/);

    await page.getByLabel(/服装标题/).fill("芙宁娜 枫丹礼服全套");
    await page.getByLabel(/角色名/).fill("芙宁娜");
    await page.getByLabel(/所属作品/).fill("原神");
    await page.getByLabel(/尺码标签/).fill("M码");
    await page.getByLabel(/唯一 URL 标识/).fill("furina-fontaine-m");
    await page.getByLabel(/基础租金/).fill("120");
    await page.getByLabel(/定金/).fill("50");
    await page.getByLabel(/押金/).fill("300");
    await page.getByLabel(/发布状态/).selectOption("draft");
    await page.getByLabel(/排序值/).fill("10");
    await page.getByLabel(/自由文本说明/).fill("草稿初版说明\n待补充三围");
    await page.getByTestId("costume-submit-button").click();

    await expect(page).toHaveURL(/\/admin\/costumes$/);
    await expect(page.getByTestId("admin-costume-item-furina-fontaine-m")).toBeVisible();
    await expect(page.getByTestId("admin-costume-status-furina-fontaine-m")).toHaveText("草稿");

    // Create a second published costume (firefly-penacony-s) and verify live slug conflict check
    await page.getByTestId("admin-new-costume-link").click();
    await page.getByLabel(/服装标题/).fill("流萤 匹诺康尼常服");
    await page.getByLabel(/角色名/).fill("流萤");
    await page.getByLabel(/所属作品/).fill("崩坏：星穹铁道");
    await page.getByLabel(/尺码标签/).fill("S码");
    await page.getByLabel(/唯一 URL 标识/).fill("furina-fontaine-m");
    await expect(page.getByTestId("slug-availability-status")).toContainText("已被其他服装占用");
    await page.getByLabel(/基础租金/).fill("130");
    await page.getByLabel(/定金/).fill("50");
    await page.getByLabel(/押金/).fill("280");
    await page.getByLabel(/发布状态/).selectOption("published");
    await page.getByTestId("costume-submit-button").click();

    await expect(page.getByTestId("error-slug")).toContainText("已被占用");

    await page.getByLabel(/唯一 URL 标识/).fill("firefly-penacony-s");
    await expect(page.getByTestId("slug-availability-status")).toContainText("可用");
    await page.getByTestId("costume-submit-button").click();
    await expect(page).toHaveURL(/\/admin\/costumes$/);
    await expect(page.getByTestId("admin-costume-item-firefly-penacony-s")).toBeVisible();

    // 4. Anonymous browser verifies draft costume is completely hidden on / and returns real 404 on /costumes/[slug]
    const anonContext = await browser.newContext({
      viewport: page.viewportSize() ?? { width: 390, height: 844 },
      baseURL,
    });
    const anonPage = await anonContext.newPage();
    const anonUnexpectedErrors: string[] = [];
    anonPage.on("pageerror", (err) => anonUnexpectedErrors.push(err.message));
    anonPage.on("response", (res) => {
      const status = res.status();
      if (status < 400) return;
      const url = res.url();
      const expectedDraft404 =
        status === 404 &&
        (url.endsWith("/costumes/furina-fontaine-m") ||
          url.endsWith("/api/public/costumes/furina-fontaine-m"));
      if (!expectedDraft404) {
        anonUnexpectedErrors.push(`${status} ${url}`);
      }
    });

    try {
      await anonPage.goto("/");
      await expect(anonPage.getByTestId("costume-card-firefly-penacony-s")).toBeVisible();
      await expect(anonPage.getByTestId("costume-card-furina-fontaine-m")).toHaveCount(0);
      await expect(anonPage.getByTestId("lookbook-ip-filter")).not.toContainText("原神");
      await expect(anonPage.getByTestId("lookbook-size-filter")).not.toContainText("M码");

      const draftPageRes = await anonPage.goto("/costumes/furina-fontaine-m");
      expect(draftPageRes?.status()).toBe(404);
      await expect(anonPage.getByTestId("costume-not-found")).toBeVisible();
      expect(await anonPage.content()).not.toContain("草稿初版说明");

      // 5. Admin publishes furina-fontaine-m with updated price & multiline notes, then hard reloads
      await page.getByTestId("edit-costume-furina-fontaine-m").click();
      await expect(page).toHaveURL(/\/admin\/costumes\/\d+$/);
      await page.getByLabel(/基础租金/).fill("145");
      await page.getByLabel(/定金/).fill("60");
      await page.getByLabel(/押金/).fill("350");
      await page.getByLabel(/排序值/).fill("1");
      await page.getByLabel(/发布状态/).selectOption("published");
      await page
        .getByLabel(/自由文本说明/)
        .fill("建议身高 158-166cm\n三围 86/68/90\n加租假发 +25 元");
      await page.getByTestId("costume-submit-button").click();
      await expect(page.getByTestId("costume-form-success")).toBeVisible();

      await page.goto("/admin/costumes");
      await page.reload();
      await expect(page.getByTestId("admin-costume-status-furina-fontaine-m")).toHaveText("已上架");
      await expect(page.getByTestId("admin-costume-item-furina-fontaine-m")).toContainText("¥145");
      await assertNoHorizontalOverflow(page);

      if (EVIDENCE_DIR && !isMobileProject) {
        await page.screenshot({
          path: path.join(EVIDENCE_DIR, "desktop-admin-costumes.png"),
          fullPage: true,
        });
      }

      // 6. Anonymous Lookbook: keyword + IP + size filtering, URL sync across reload, stale IP fallback, empty reset, detail & contact copy
      await anonPage.goto("/");
      await expect(anonPage.getByTestId("costume-card-furina-fontaine-m")).toBeVisible();
      await expect(anonPage.getByTestId("costume-card-firefly-penacony-s")).toBeVisible();
      await assertNoHorizontalOverflow(anonPage);

      if (EVIDENCE_DIR && isMobileProject) {
        await anonPage.screenshot({
          path: path.join(EVIDENCE_DIR, "mobile-lookbook.png"),
          fullPage: true,
        });
      }

      await anonPage.goto("/?ip=ARCHIVED_IP_GONE");
      await expect(anonPage.getByTestId("lookbook-ip-filter")).toHaveValue("ARCHIVED_IP_GONE");
      await expect(anonPage.getByTestId("lookbook-ip-filter")).toContainText("暂无上架");
      await anonPage.getByTestId("lookbook-reset-filters").click();
      await expect(anonPage.getByTestId("costume-card-furina-fontaine-m")).toBeVisible();

      await anonPage.getByTestId("lookbook-search-input").fill("芙宁娜");
      await anonPage.getByTestId("lookbook-search-submit").click();
      await expect(anonPage).toHaveURL(/[?&]q=/);
      await expect(anonPage.getByTestId("costume-card-furina-fontaine-m")).toBeVisible();
      await expect(anonPage.getByTestId("costume-card-firefly-penacony-s")).toHaveCount(0);

      await anonPage.getByTestId("lookbook-ip-filter").selectOption("原神");
      await expect(anonPage).toHaveURL(/[?&]ip=/);
      await anonPage.getByTestId("lookbook-size-filter").selectOption("M码");
      await expect(anonPage).toHaveURL(/[?&]size=/);

      // Hard reload preserves URL query filters
      await anonPage.reload();
      await expect(anonPage.getByTestId("costume-card-furina-fontaine-m")).toBeVisible();
      await expect(anonPage.getByTestId("costume-card-firefly-penacony-s")).toHaveCount(0);

      // Empty search state + reset recovers full list
      await anonPage.getByTestId("lookbook-search-input").fill("不存在的角色XYZ999");
      await anonPage.getByTestId("lookbook-search-submit").click();
      await expect(anonPage.getByTestId("wardrobe-empty-search")).toBeVisible();
      await anonPage.getByTestId("lookbook-empty-reset").click();
      await expect(anonPage.getByTestId("costume-card-furina-fontaine-m")).toBeVisible();
      await expect(anonPage.getByTestId("costume-card-firefly-penacony-s")).toBeVisible();

      // Open detail page -> verify prices, multiline notes, slots, and floating contact drawer copy costume name
      await anonPage.getByTestId("costume-card-furina-fontaine-m").click();
      await expect(anonPage).toHaveURL(/\/costumes\/furina-fontaine-m$/);
      await expect(anonPage.getByTestId("costume-detail-title")).toHaveText("芙宁娜 枫丹礼服全套");
      await expect(anonPage.getByTestId("costume-detail-ip")).toHaveText("原神");
      await expect(anonPage.getByTestId("costume-detail-size")).toHaveText("M码");
      await expect(anonPage.getByTestId("costume-price-rent")).toContainText("¥145");
      await expect(anonPage.getByTestId("costume-price-deposit")).toContainText("¥60");
      await expect(anonPage.getByTestId("costume-price-security")).toContainText("¥350");
      await expect(anonPage.getByTestId("costume-detail-notes")).toContainText("建议身高 158-166cm");
      await expect(anonPage.getByTestId("costume-detail-notes")).toContainText("加租假发 +25 元");
      await assertNoHorizontalOverflow(anonPage);

      if (EVIDENCE_DIR && isMobileProject) {
        await anonPage.screenshot({
          path: path.join(EVIDENCE_DIR, "mobile-costume-detail.png"),
          fullPage: true,
        });
      }

      await anonPage.getByTestId("floating-contact-button").click();
      await expect(anonPage.getByTestId("contact-drawer")).toBeVisible();
      await expect(anonPage.getByTestId("contact-costume-quick-copy")).toBeVisible();
      await anonPage.getByTestId("copy-costume-button").click();
      await expect(anonPage.getByTestId("copy-feedback-costume")).toBeVisible();

      // 7. Admin deletes furina-fontaine-m via in-app confirmation modal (cancel keeps, confirm deletes)
      await page.getByTestId("delete-costume-furina-fontaine-m").click();
      await expect(page.getByTestId("delete-costume-modal")).toBeVisible();
      await expect(page.getByTestId("delete-costume-modal-name")).toHaveText("芙宁娜 枫丹礼服全套");

      await page.getByTestId("delete-costume-cancel").click();
      await expect(page.getByTestId("delete-costume-modal")).toHaveCount(0);
      await expect(page.getByTestId("admin-costume-item-furina-fontaine-m")).toBeVisible();

      await page.getByTestId("delete-costume-furina-fontaine-m").click();
      await expect(page.getByTestId("delete-costume-modal")).toBeVisible();
      await page.getByTestId("delete-costume-confirm").click();
      await expect(page.getByTestId("delete-costume-modal")).toHaveCount(0);
      await expect(page.getByTestId("admin-costume-item-furina-fontaine-m")).toHaveCount(0);

      // Hard reload confirms permanent deletion on both admin & public surfaces
      await page.reload();
      await expect(page.getByTestId("admin-costume-item-furina-fontaine-m")).toHaveCount(0);

      await anonPage.goto("/");
      await expect(anonPage.getByTestId("costume-card-furina-fontaine-m")).toHaveCount(0);
      await expect(anonPage.getByTestId("costume-card-firefly-penacony-s")).toBeVisible();

      const deletedDetailRes = await anonPage.goto("/costumes/furina-fontaine-m");
      expect(deletedDetailRes?.status()).toBe(404);
      await expect(anonPage.getByTestId("costume-not-found")).toBeVisible();

      expect(anonUnexpectedErrors).toEqual([]);
    } finally {
      await anonContext.close();
    }

    expect(pageErrors).toEqual([]);
    expect(unexpectedHttpErrors).toEqual([]);
  });

  test("paginates >12 published costumes cleanly and prevents horizontal overflow on extreme long unspaced strings", async ({
    page,
  }) => {
    const handle = createDatabase(E2E_DATABASE_URL);
    try {
      for (let i = 1; i <= 15; i += 1) {
        const padded = String(i).padStart(2, "0");
        const isStress = i === 1;
        await createCostume({
          db: handle.db,
          input: {
            slug: `paged-costume-${padded}`,
            title: isStress
              ? "SUPERLONGUNSPACEDCOSTUMETITLEFOROVERFLOWCHECK1234567890"
              : `分页测试套组 #${padded}`,
            characterName: isStress
              ? "LONGCHARACTERNAMEWITHOUTSPACES1234567890"
              : `角色${padded}`,
            ipSeries: isStress
              ? "SUPERLONGIPSERIESNAMEWITHOUTSPACES1234567890"
              : "原神",
            sizeLabel: isStress ? "SUPERLONGSIZELABEL1234567890" : "M码",
            baseRentPrice: isStress ? 1000000 : 100 + i,
            depositAmount: isStress ? 1000000 : 50,
            securityDepositAmount: isStress ? 1000000 : 300,
            descriptionNotes: "测试分页与长文案防溢出",
            publishStatus: "published",
            sortOrder: i,
          },
        });
      }
    } finally {
      await handle.close();
    }

    await page.goto("/");
    await expect(page.getByTestId("lookbook-result-count")).toContainText("15");
    await expect(page.getByTestId("lookbook-pagination")).toBeVisible();
    await expect(page.getByTestId("lookbook-page-indicator")).toContainText("第 1 / 2 页");
    await expect(page.getByTestId("costume-card-paged-costume-01")).toBeVisible();
    await expect(page.getByTestId("costume-card-paged-costume-13")).toHaveCount(0);
    await assertNoHorizontalOverflow(page);

    await page.getByTestId("lookbook-next-page").click();
    await expect(page).toHaveURL(/[?&]page=2/);
    await expect(page.getByTestId("lookbook-page-indicator")).toContainText("第 2 / 2 页");
    await expect(page.getByTestId("costume-card-paged-costume-13")).toBeVisible();
    await expect(page.getByTestId("costume-card-paged-costume-15")).toBeVisible();
    await page.reload();
    await expect(page.getByTestId("costume-card-paged-costume-13")).toBeVisible();

    await page.goto("/costumes/paged-costume-01");
    await expect(page.getByTestId("costume-detail-title")).toBeVisible();
    await assertNoHorizontalOverflow(page);
    await page.getByTestId("floating-contact-button").click();
    await page.getByTestId("copy-costume-button").click();
    await expect(page.getByTestId("copy-feedback-costume")).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });
});
