import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { createDatabase } from "@/db";
import { runMigrations } from "@/db/migrate";
import { ensureBootstrapAdmin } from "@/domain/auth";
import { createCostume } from "@/domain/costume";
import { ensureDefaultProfile } from "@/domain/profile";
import { publicCostumeScheduleResponseSchema } from "@/domain/schedule-shared";
import { addCalendarDays, getShanghaiToday } from "@/lib/calendar-date";
import { truncateAllTables } from "../integration/helpers/test-env";

const E2E_DATABASE_URL =
  process.env.DATABASE_URL ??
  "postgresql://sheepfish:sheepfish@127.0.0.1:5432/sheepfish_test";
const ADMIN_USER = process.env.ADMIN_BOOTSTRAP_USERNAME ?? "admin";
const INITIAL_PASSWORD = process.env.ADMIN_BOOTSTRAP_PASSWORD ?? "sheepfish-e2e-pass1";
const EVIDENCE_DIR = process.env.VERIFY_EVIDENCE_DIR;

const SECRET_RENTER = "SECRET_RENTER_QQ_998877";
const SECRET_NOTE = "SECRET_SF_TRACKING_123";
const SECRET_NOTE_UPDATED = "SECRET_SF_TRACKING_123_SF9988776655";

async function resetAndSeedScheduleFixtures() {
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
    const furina = await createCostume({
      db: handle.db,
      input: {
        title: "芙宁娜排期测试礼服",
        characterName: "芙宁娜",
        ipSeries: "原神",
        sizeLabel: "S",
        slug: "furina-schedule-e2e",
        baseRentPrice: 128,
        depositAmount: 30,
        securityDepositAmount: 200,
        publishStatus: "published",
        sortOrder: 1,
        descriptionNotes: "测试排期月历",
      },
    });
    const nahida = await createCostume({
      db: handle.db,
      input: {
        title: "纳西妲近期已占测试服",
        characterName: "纳西妲",
        ipSeries: "原神",
        sizeLabel: "M",
        slug: "nahida-occupied-e2e",
        baseRentPrice: 118,
        depositAmount: 30,
        securityDepositAmount: 180,
        publishStatus: "published",
        sortOrder: 2,
        descriptionNotes: "用于验证近期可约联动",
      },
    });
    if (!furina.ok || !nahida.ok) {
      throw new Error("Failed to seed schedule costumes");
    }
    return { furina: furina.costume, nahida: nahida.costume };
  } finally {
    await handle.close();
  }
}

async function assertNoHorizontalOverflow(page: Page) {
  const metrics = await page.evaluate(() => ({
    vw: window.innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.vw + 1);
}

test.describe("Slice 6 Schedule workbench, btree_gist overlap rejection & sanitized public calendar E2E", () => {
  test("persists schedule lifecycle, blocks overlapping dates, strictly sanitizes public HTML/API, syncs available-soon filter, and frees dates on confirmed delete", async ({
    browser,
    page,
    baseURL,
  }, testInfo) => {
    const { furina, nahida } = await resetAndSeedScheduleFixtures();
    const today = getShanghaiToday();
    const soonEnd = addCalendarDays(today, 6);
    const isMobileProject = testInfo.project.name.includes("mobile");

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
      const expectedConflict = status === 409 && res.url().includes("/api/admin/schedule");
      if (!expectedConflict) {
        unexpectedHttpErrors.push(`${status} ${res.url()}`);
      }
    });

    await page.goto("/admin/schedule");
    await expect(page).toHaveURL(/\/admin\/login$/);
    await page.getByLabel("管理员账号").fill(ADMIN_USER);
    await page.getByLabel("密码").fill(INITIAL_PASSWORD);
    await page.getByTestId("login-submit").click();
    await expect(page).toHaveURL(/\/admin$/);

    await page.goto("/admin/schedule");
    await expect(page.getByTestId("schedule-new-button")).toBeVisible();
    if (isMobileProject) {
      await assertNoHorizontalOverflow(page);
    }

    await page.getByTestId("schedule-new-button").click();
    await expect(page.getByTestId("schedule-form-modal")).toBeVisible();
    await page.getByTestId("schedule-input-costume").selectOption(String(furina.id));
    await page.getByTestId("schedule-input-start-date").fill("2026-05-01");
    await page.getByTestId("schedule-input-end-date").fill("2026-05-03");
    await page.getByTestId("schedule-input-occupancy").selectOption("rental");
    await page.getByTestId("schedule-input-status").selectOption("deposit_paid");
    await page.getByTestId("schedule-input-renter").fill(SECRET_RENTER);
    await page.getByTestId("schedule-input-notes").fill(SECRET_NOTE);
    await page.getByTestId("schedule-form-submit").click();
    await expect(page.getByTestId("schedule-form-modal")).toBeHidden();
    await expect(page.locator('[data-testid^="schedule-card-"]')).toHaveCount(1);

    await page.reload({ waitUntil: "networkidle" });
    const firstCard = page.locator('[data-testid^="schedule-card-"]').first();
    await expect(firstCard).toBeVisible();
    const blockId = (await firstCard.getAttribute("data-testid"))?.replace("schedule-card-", "");
    expect(blockId).toBeTruthy();
    await expect(page.getByTestId(`schedule-dates-${blockId}`)).toContainText("2026-05-01");
    await expect(page.getByTestId(`schedule-dates-${blockId}`)).toContainText("2026-05-03");
    await expect(page.getByTestId(`schedule-renter-${blockId}`)).toContainText(SECRET_RENTER);
    await expect(page.getByTestId(`schedule-notes-${blockId}`)).toContainText(SECRET_NOTE);

    await page.getByTestId("schedule-new-button").click();
    await page.getByTestId("schedule-input-costume").selectOption(String(furina.id));
    await page.getByTestId("schedule-input-start-date").fill("2026-05-03");
    await page.getByTestId("schedule-input-end-date").fill("2026-05-05");
    await page.getByTestId("schedule-input-occupancy").selectOption("rental");
    await page.getByTestId("schedule-input-status").selectOption("deposit_paid");
    await page.getByTestId("schedule-input-renter").fill("重叠租客测试");
    await page.getByTestId("schedule-form-submit").click();
    await expect(page.getByTestId("schedule-form-error")).toContainText("排期冲突");
    await page.getByRole("button", { name: "关闭排期弹窗" }).click();
    await expect(page.locator('[data-testid^="schedule-card-"]')).toHaveCount(1);

    await page.getByTestId(`schedule-edit-${blockId}`).click();
    await page.getByTestId("schedule-input-status").selectOption("shipped");
    await page.getByTestId("schedule-input-notes").fill(SECRET_NOTE_UPDATED);
    await page.getByTestId("schedule-form-submit").click();
    await expect(page.getByTestId("schedule-form-modal")).toBeHidden();

    await page.getByTestId("schedule-status-tab-shipped").click();
    await expect(page.getByTestId(`schedule-card-${blockId}`)).toBeVisible();
    await expect(page.getByTestId(`schedule-status-badge-${blockId}`)).toContainText("已寄出");

    await page.reload({ waitUntil: "networkidle" });
    await page.getByTestId("schedule-status-tab-shipped").click();
    await expect(page.getByTestId(`schedule-status-badge-${blockId}`)).toContainText("已寄出");
    await expect(page.getByTestId(`schedule-notes-${blockId}`)).toContainText("SF9988776655");

    await page.getByTestId("schedule-status-tab-all").click();
    await page.getByTestId("schedule-new-button").click();
    await page.getByTestId("schedule-input-costume").selectOption(String(nahida.id));
    await page.getByTestId("schedule-input-start-date").fill(today);
    await page.getByTestId("schedule-input-end-date").fill(soonEnd);
    await page.getByTestId("schedule-input-occupancy").selectOption("self_use");
    await page.getByTestId("schedule-input-status").selectOption("security_paid");
    await page.getByTestId("schedule-form-submit").click();
    await expect(page.getByTestId("schedule-form-modal")).toBeHidden();

    if (EVIDENCE_DIR) {
      await page.screenshot({
        path: path.join(EVIDENCE_DIR, `slice6-admin-${testInfo.project.name}.png`),
        fullPage: true,
      });
    }

    const anonContext = await browser.newContext({
      baseURL,
      viewport: isMobileProject ? { width: 390, height: 844 } : { width: 1280, height: 800 },
      isMobile: isMobileProject,
      hasTouch: isMobileProject,
    });
    const anonPage = await anonContext.newPage();
    const anonErrors: string[] = [];
    const publicPayloads: string[] = [];
    anonPage.on("pageerror", (err) => anonErrors.push(err.message));
    anonPage.on("console", (msg) => {
      if (msg.type() === "error") {
        anonErrors.push(`console.error: ${msg.text()}`);
      }
    });
    anonPage.on("response", async (res) => {
      if (res.url().includes("/api/public/")) {
        try {
          publicPayloads.push(await res.text());
        } catch {
          return;
        }
      }
    });

    await anonPage.goto("/");
    await expect(anonPage.getByTestId("costume-card-furina-schedule-e2e")).toBeVisible();
    await expect(anonPage.getByTestId("costume-card-nahida-occupied-e2e")).toBeVisible();
    await anonPage.getByTestId("lookbook-available-soon-toggle").click();
    await expect(anonPage.getByTestId("costume-card-furina-schedule-e2e")).toBeVisible();
    await expect(anonPage.getByTestId("costume-card-nahida-occupied-e2e")).toHaveCount(0);
    if (isMobileProject) {
      await assertNoHorizontalOverflow(anonPage);
    }

    await anonPage.getByTestId("costume-card-furina-schedule-e2e").click();
    await expect(anonPage).toHaveURL(/\/costumes\/furina-schedule-e2e$/);
    await expect(anonPage.getByTestId("public-availability-calendar")).toBeVisible();
    await anonPage.getByTestId("calendar-month-input").fill("2026-05");
    await expect(anonPage.getByTestId("calendar-month-label")).toHaveText("2026年5月");
    await anonPage.getByTestId("calendar-next-month").click();
    await expect(anonPage.getByTestId("calendar-month-label")).toHaveText("2026年6月");
    await anonPage.getByTestId("calendar-prev-month").click();
    await expect(anonPage.getByTestId("calendar-month-label")).toHaveText("2026年5月");
    await expect(anonPage.getByTestId("calendar-day-2026-05-01")).toHaveAttribute("data-status", "occupied");
    await expect(anonPage.getByTestId("calendar-day-2026-05-02")).toHaveAttribute("data-status", "occupied");
    await expect(anonPage.getByTestId("calendar-day-2026-05-03")).toHaveAttribute("data-status", "occupied");
    await expect(anonPage.getByTestId("calendar-day-2026-05-04")).toHaveAttribute("data-status", "available");
    await expect(anonPage.getByTestId("calendar-day-2026-05-05")).toHaveAttribute("data-status", "available");
    if (isMobileProject) {
      await assertNoHorizontalOverflow(anonPage);
    }

    const [homeHtmlRes, ssrHtmlRes, publicScheduleRes] = await Promise.all([
      anonPage.request.get(`${baseURL}/`),
      anonPage.request.get(`${baseURL}/costumes/furina-schedule-e2e`),
      anonPage.request.get(
        `${baseURL}/api/public/costumes/furina-schedule-e2e/schedule?month=2026-05`
      ),
    ]);
    const homeHtml = await homeHtmlRes.text();
    const ssrHtml = await ssrHtmlRes.text();
    expect(publicScheduleRes.status()).toBe(200);
    const publicScheduleJson = publicCostumeScheduleResponseSchema.parse(
      await publicScheduleRes.json()
    );
    expect(publicScheduleJson.spans).toEqual([
      { startDate: "2026-05-01", endDate: "2026-05-03" },
    ]);

    const bodyText = await anonPage.locator("body").innerText();
    const combinedPublic = [
      homeHtml,
      bodyText,
      ssrHtml,
      JSON.stringify(publicScheduleJson),
      ...publicPayloads,
    ].join("\n");
    for (const forbidden of [
      SECRET_RENTER,
      SECRET_NOTE,
      "SF9988776655",
      "deposit_paid",
      "security_paid",
      "shipped",
      "renterLabel",
      "occupancyType",
      "rentalStatus",
      "self_use",
    ]) {
      expect(combinedPublic).not.toContain(forbidden);
    }
    expect(JSON.stringify(publicScheduleJson)).not.toContain("notes");

    if (EVIDENCE_DIR) {
      await anonPage.screenshot({
        path: path.join(EVIDENCE_DIR, `slice6-public-${testInfo.project.name}.png`),
        fullPage: true,
      });
    }

    await page.getByTestId(`schedule-delete-${blockId}`).click();
    await expect(page.getByTestId("confirm-modal")).toBeVisible();
    await page.getByTestId("confirm-modal-cancel").click();
    await expect(page.getByTestId(`schedule-card-${blockId}`)).toBeVisible();

    await page.getByTestId(`schedule-delete-${blockId}`).click();
    await expect(page.getByTestId("confirm-modal")).toBeVisible();
    await page.getByTestId("confirm-modal-confirm").click();
    await expect(page.getByTestId(`schedule-card-${blockId}`)).toHaveCount(0);

    await anonPage.reload({ waitUntil: "networkidle" });
    await anonPage.getByTestId("calendar-month-input").fill("2026-05");
    await expect(anonPage.getByTestId("calendar-day-2026-05-01")).toHaveAttribute("data-status", "available");
    await expect(anonPage.getByTestId("calendar-day-2026-05-02")).toHaveAttribute("data-status", "available");
    await expect(anonPage.getByTestId("calendar-day-2026-05-03")).toHaveAttribute("data-status", "available");

    expect(anonErrors).toEqual([]);
    await anonContext.close();
    expect(pageErrors).toEqual([]);
    expect(unexpectedHttpErrors).toEqual([]);
  });
});
