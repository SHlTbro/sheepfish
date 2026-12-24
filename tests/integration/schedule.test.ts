import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createCostume, listPublicCostumes } from "@/domain/costume";
import {
  createScheduleBlock,
  deleteScheduleBlock,
  getPublicCostumeSchedule,
  getUpcomingScheduleSummaryForCostume,
  listAdminScheduleBlocks,
  updateScheduleBlock,
} from "@/domain/schedule";
import {
  addCalendarDays,
  getShanghaiToday,
  isCalendarDate,
  parseCalendarDate,
} from "@/lib/calendar-date";
import { getRuntime, resetRuntimeForTests } from "@/lib/runtime";
import { POST as loginRoute } from "@/app/api/admin/auth/login/route";
import {
  GET as listAdminScheduleRoute,
  POST as createAdminScheduleRoute,
} from "@/app/api/admin/schedule/route";
import {
  DELETE as deleteAdminScheduleRoute,
  GET as getAdminScheduleRoute,
  PUT as updateAdminScheduleRoute,
} from "@/app/api/admin/schedule/[id]/route";
import { GET as listPublicCostumesRoute } from "@/app/api/public/costumes/route";
import { GET as getPublicCostumeScheduleRoute } from "@/app/api/public/costumes/[slug]/schedule/route";
import {
  createTestContext,
  TEST_DATABASE_URL,
  truncateAllTables,
  type TestContext,
} from "./helpers/test-env";

async function seedCostume(
  ctx: TestContext,
  overrides: {
    slug: string;
    title: string;
    characterName?: string;
    publishStatus?: "draft" | "published" | "archived";
  }
) {
  const result = await createCostume({
    db: ctx.db,
    input: {
      slug: overrides.slug,
      title: overrides.title,
      characterName: overrides.characterName ?? overrides.title,
      ipSeries: "原神",
      sizeLabel: "M码",
      baseRentPrice: 120,
      depositAmount: 50,
      securityDepositAmount: 300,
      descriptionNotes: "测试服装",
      publishStatus: overrides.publishStatus ?? "published",
      sortOrder: 0,
    },
  });
  if (!result.ok) {
    throw new Error(`Failed to seed costume ${overrides.slug}`);
  }
  return result.costume;
}

describe("Schedule calendar-date pure helpers", () => {
  it("validates real calendar dates and computes Asia/Shanghai today without UTC drift", () => {
    expect(isCalendarDate("2026-05-01")).toBe(true);
    expect(isCalendarDate("2024-02-29")).toBe(true);
    expect(isCalendarDate("2026-02-29")).toBe(false);
    expect(isCalendarDate("2026-02-30")).toBe(false);
    expect(isCalendarDate("2026-04-31")).toBe(false);
    expect(isCalendarDate("2026-5-1")).toBe(false);

    const shanghaiMidnightUtc = new Date("2026-05-01T16:30:00.000Z");
    expect(getShanghaiToday(shanghaiMidnightUtc)).toBe("2026-05-02");

    const parsed = parseCalendarDate("2026-05-01");
    expect(parsed).toBe("2026-05-01");
    if (parsed) {
      expect(addCalendarDays(parsed, 6)).toBe("2026-05-07");
      expect(addCalendarDays(parsed, -1)).toBe("2026-04-30");
    }
  });
});

describe("Schedule Block domain service seam (real PostgreSQL + btree_gist)", () => {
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

  it("persists inclusive calendar dates with zero timezone drift and validates date order and rental renterLabel", async () => {
    const costume = await seedCostume(ctx, {
      slug: "furina-may-schedule",
      title: "芙宁娜 枫丹礼服",
      characterName: "芙宁娜",
    });

    const created = await createScheduleBlock({
      db: ctx.db,
      input: {
        costumeId: costume.id,
        startDate: "2026-05-01",
        endDate: "2026-05-03",
        occupancyType: "rental",
        renterLabel: "小鱼 QQ 10001",
        rentalStatus: "deposit_paid",
        notes: "已收定金 50 元",
      },
    });

    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.block.startDate).toBe("2026-05-01");
    expect(created.block.endDate).toBe("2026-05-03");
    expect(created.block.occupancyType).toBe("rental");
    expect(created.block.renterLabel).toBe("小鱼 QQ 10001");
    expect(created.block.rentalStatus).toBe("deposit_paid");
    expect(created.block.notes).toBe("已收定金 50 元");

    const invalidOrder = await createScheduleBlock({
      db: ctx.db,
      input: {
        costumeId: costume.id,
        startDate: "2026-05-10",
        endDate: "2026-05-08",
        occupancyType: "rental",
        renterLabel: "测试租客",
        rentalStatus: "deposit_paid",
      },
    });
    expect(invalidOrder.ok).toBe(false);
    if (!invalidOrder.ok) {
      expect(invalidOrder.code).toBe("VALIDATION_ERROR");
    }

    const missingRenter = await createScheduleBlock({
      db: ctx.db,
      input: {
        costumeId: costume.id,
        startDate: "2026-05-11",
        endDate: "2026-05-12",
        occupancyType: "rental",
        renterLabel: "   ",
        rentalStatus: "deposit_paid",
      },
    });
    expect(missingRenter.ok).toBe(false);
    if (!missingRenter.ok) {
      expect(missingRenter.code).toBe("VALIDATION_ERROR");
      if (missingRenter.code === "VALIDATION_ERROR") {
        expect(missingRenter.issues.renterLabel).toBeTruthy();
      }
    }

    const selfUseNoRenter = await createScheduleBlock({
      db: ctx.db,
      input: {
        costumeId: costume.id,
        startDate: "2026-05-15",
        endDate: "2026-05-15",
        occupancyType: "self_use",
        renterLabel: "",
        rentalStatus: "completed",
        notes: "精洗维护",
      },
    });
    expect(selfUseNoRenter.ok).toBe(true);

    await expect(
      ctx.db.execute(
        sql`INSERT INTO schedule_blocks (costume_id, start_date, end_date, occupancy_type, renter_label, rental_status)
            VALUES (${costume.id}, '2026-06-05', '2026-06-01', 'self_use', '', 'completed')`
      )
    ).rejects.toThrow();
  });

  it("enforces hard anti-overlap under concurrent Promise.all including touching endpoints, allows different costumes, and excludes self on edit", async () => {
    const costumeA = await seedCostume(ctx, {
      slug: "costume-race-a",
      title: "流萤 匹诺康尼",
      characterName: "流萤",
    });
    const costumeB = await seedCostume(ctx, {
      slug: "costume-race-b",
      title: "雷电将军 稻妻",
      characterName: "雷电将军",
    });

    const [race1, race2] = await Promise.all([
      createScheduleBlock({
        db: ctx.db,
        input: {
          costumeId: costumeA.id,
          startDate: "2026-05-01",
          endDate: "2026-05-03",
          occupancyType: "rental",
          renterLabel: "并发租客A",
          rentalStatus: "deposit_paid",
        },
      }),
      createScheduleBlock({
        db: ctx.db,
        input: {
          costumeId: costumeA.id,
          startDate: "2026-05-03",
          endDate: "2026-05-05",
          occupancyType: "rental",
          renterLabel: "并发租客B",
          rentalStatus: "deposit_paid",
        },
      }),
    ]);

    const outcomes = [race1, race2];
    const successes = outcomes.filter((r) => r.ok);
    const failures = outcomes.filter((r) => !r.ok);
    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);

    const conflictFailure = failures[0];
    if (conflictFailure && !conflictFailure.ok) {
      expect(conflictFailure.code).toBe("OVERLAP_CONFLICT");
      if (conflictFailure.code === "OVERLAP_CONFLICT") {
        expect(conflictFailure.message).toContain("排期冲突");
        expect(conflictFailure.conflict).toBeDefined();
      }
    }

    const winner = successes[0];
    if (!winner || !winner.ok) return;

    const differentCostumeSameDates = await createScheduleBlock({
      db: ctx.db,
      input: {
        costumeId: costumeB.id,
        startDate: winner.block.startDate,
        endDate: winner.block.endDate,
        occupancyType: "rental",
        renterLabel: "另一套服装租客",
        rentalStatus: "security_paid",
      },
    });
    expect(differentCostumeSameDates.ok).toBe(true);

    const selfShift = await updateScheduleBlock({
      db: ctx.db,
      id: winner.block.id,
      input: {
        costumeId: costumeA.id,
        startDate: "2026-05-02",
        endDate: "2026-05-04",
        occupancyType: "rental",
        renterLabel: "并发租客调整后",
        rentalStatus: "shipped",
        notes: "已发顺丰",
      },
    });
    expect(selfShift.ok).toBe(true);
    if (selfShift.ok) {
      expect(selfShift.block.startDate).toBe("2026-05-02");
      expect(selfShift.block.endDate).toBe("2026-05-04");
      expect(selfShift.block.rentalStatus).toBe("shipped");
    }

    const secondBlock = await createScheduleBlock({
      db: ctx.db,
      input: {
        costumeId: costumeA.id,
        startDate: "2026-05-10",
        endDate: "2026-05-12",
        occupancyType: "self_use",
        renterLabel: "自用拍摄",
        rentalStatus: "completed",
      },
    });
    expect(secondBlock.ok).toBe(true);
    if (!secondBlock.ok) return;

    const editConflict = await updateScheduleBlock({
      db: ctx.db,
      id: secondBlock.block.id,
      input: {
        costumeId: costumeA.id,
        startDate: "2026-05-04",
        endDate: "2026-05-12",
        occupancyType: "self_use",
        renterLabel: "自用拍摄",
        rentalStatus: "completed",
      },
    });
    expect(editConflict.ok).toBe(false);
    if (!editConflict.ok) {
      expect(editConflict.code).toBe("OVERLAP_CONFLICT");
    }

    const deleted = await deleteScheduleBlock({ db: ctx.db, id: secondBlock.block.id });
    expect(deleted).toEqual({ ok: true });
    expect(await deleteScheduleBlock({ db: ctx.db, id: secondBlock.block.id })).toEqual({
      ok: false,
      code: "NOT_FOUND",
    });
  });

  it("strictly sanitizes public schedule projections, blocks draft/archived costumes, and powers Lookbook availableSoon queries", async () => {
    const publishedSoonFree = await seedCostume(ctx, {
      slug: "public-free-costume",
      title: "近期可约套组",
      characterName: "芙宁娜",
      publishStatus: "published",
    });
    const publishedSoonBusy = await seedCostume(ctx, {
      slug: "public-busy-costume",
      title: "近期已占套组",
      characterName: "流萤",
      publishStatus: "published",
    });
    const draftCostume = await seedCostume(ctx, {
      slug: "draft-hidden-costume",
      title: "草稿保密套组",
      characterName: "草稿角色",
      publishStatus: "draft",
    });
    const archivedCostume = await seedCostume(ctx, {
      slug: "archived-hidden-costume",
      title: "归档套组",
      characterName: "归档角色",
      publishStatus: "archived",
    });

    const today = getShanghaiToday();
    const soonStart = addCalendarDays(today, 1);
    const soonEnd = addCalendarDays(today, 3);
    const farStart = addCalendarDays(today, 25);
    const farEnd = addCalendarDays(today, 27);

    await createScheduleBlock({
      db: ctx.db,
      input: {
        costumeId: publishedSoonBusy.id,
        startDate: soonStart,
        endDate: soonEnd,
        occupancyType: "rental",
        renterLabel: "SECRET_RENTER_QQ_998877",
        rentalStatus: "shipped",
        notes: "SECRET_SF_TRACKING_123",
      },
    });

    await createScheduleBlock({
      db: ctx.db,
      input: {
        costumeId: publishedSoonFree.id,
        startDate: farStart,
        endDate: farEnd,
        occupancyType: "rental",
        renterLabel: "远期租客",
        rentalStatus: "deposit_paid",
      },
    });

    await createScheduleBlock({
      db: ctx.db,
      input: {
        costumeId: draftCostume.id,
        startDate: "2026-05-01",
        endDate: "2026-05-02",
        occupancyType: "rental",
        renterLabel: "DRAFT_SECRET_RENTER",
        rentalStatus: "deposit_paid",
      },
    });

    await createScheduleBlock({
      db: ctx.db,
      input: {
        costumeId: archivedCostume.id,
        startDate: "2026-05-01",
        endDate: "2026-05-02",
        occupancyType: "self_use",
        renterLabel: "",
        rentalStatus: "completed",
      },
    });

    const publicBusy = await getPublicCostumeSchedule({
      db: ctx.db,
      slug: publishedSoonBusy.slug,
    });
    expect(publicBusy).not.toBeNull();
    expect(publicBusy?.spans).toEqual([{ startDate: soonStart, endDate: soonEnd }]);
    const serialized = JSON.stringify(publicBusy);
    expect(serialized).not.toContain("SECRET_RENTER_QQ_998877");
    expect(serialized).not.toContain("SECRET_SF_TRACKING_123");
    expect(serialized).not.toContain("renterLabel");
    expect(serialized).not.toContain("rentalStatus");
    expect(serialized).not.toContain("occupancyType");
    expect(serialized).not.toContain("notes");
    expect(Object.keys(publicBusy?.spans[0] ?? {}).sort()).toEqual(["endDate", "startDate"]);

    expect(
      await getPublicCostumeSchedule({ db: ctx.db, slug: draftCostume.slug })
    ).toBeNull();
    expect(
      await getPublicCostumeSchedule({ db: ctx.db, slug: archivedCostume.slug })
    ).toBeNull();
    expect(
      await getPublicCostumeSchedule({ db: ctx.db, slug: "non-existent-slug" })
    ).toBeNull();

    const allPublic = await listPublicCostumes({ db: ctx.db });
    expect(allPublic.total).toBe(2);
    const bySlug = new Map(allPublic.items.map((item) => [item.slug, item]));
    expect(bySlug.get("public-free-costume")?.availableSoon).toBe(true);
    expect(bySlug.get("public-busy-costume")?.availableSoon).toBe(false);

    const soonOnly = await listPublicCostumes({
      db: ctx.db,
      availableSoonOnly: true,
    });
    expect(soonOnly.total).toBe(1);
    expect(soonOnly.items.map((item) => item.slug)).toEqual(["public-free-costume"]);
  });

  it("filters admin schedule blocks by costume, month (including cross-month), 6 rental statuses, and occupancyType", async () => {
    const costume1 = await seedCostume(ctx, {
      slug: "filter-costume-1",
      title: "筛选服装一",
      characterName: "角色一",
    });
    const costume2 = await seedCostume(ctx, {
      slug: "filter-costume-2",
      title: "筛选服装二",
      characterName: "角色二",
    });

    await createScheduleBlock({
      db: ctx.db,
      input: {
        costumeId: costume1.id,
        startDate: "2026-04-30",
        endDate: "2026-05-02",
        occupancyType: "rental",
        renterLabel: "跨月租客",
        rentalStatus: "deposit_paid",
      },
    });
    await createScheduleBlock({
      db: ctx.db,
      input: {
        costumeId: costume1.id,
        startDate: "2026-05-10",
        endDate: "2026-05-12",
        occupancyType: "rental",
        renterLabel: "异常租客",
        rentalStatus: "issue_pending",
        notes: "头饰掉钻待协商",
      },
    });
    await createScheduleBlock({
      db: ctx.db,
      input: {
        costumeId: costume2.id,
        startDate: "2026-05-15",
        endDate: "2026-05-16",
        occupancyType: "self_use",
        renterLabel: "漫展自用",
        rentalStatus: "shipped",
      },
    });

    const mayBlocks = await listAdminScheduleBlocks({ db: ctx.db, month: "2026-05" });
    expect(mayBlocks.items).toHaveLength(3);
    expect(mayBlocks.counts.all).toBe(3);
    expect(mayBlocks.counts.deposit_paid).toBe(1);
    expect(mayBlocks.counts.issue_pending).toBe(1);
    expect(mayBlocks.counts.shipped).toBe(1);

    const aprilBlocks = await listAdminScheduleBlocks({ db: ctx.db, month: "2026-04" });
    expect(aprilBlocks.items).toHaveLength(1);
    expect(aprilBlocks.items[0]?.renterLabel).toBe("跨月租客");

    const byCostume = await listAdminScheduleBlocks({
      db: ctx.db,
      costumeId: costume1.id,
    });
    expect(byCostume.items).toHaveLength(2);

    const byStatus = await listAdminScheduleBlocks({
      db: ctx.db,
      rentalStatus: "issue_pending",
    });
    expect(byStatus.items).toHaveLength(1);
    expect(byStatus.items[0]?.renterLabel).toBe("异常租客");

    const byOccupancy = await listAdminScheduleBlocks({
      db: ctx.db,
      occupancyType: "self_use",
    });
    expect(byOccupancy.items).toHaveLength(1);
    expect(byOccupancy.items[0]?.costumeId).toBe(costume2.id);
  });
});

describe("Schedule Route Handler integration seam", () => {
  let storageDir: string;
  const savedEnv = new Map<string, string | undefined>();

  async function loginAsAdmin(): Promise<string> {
    const loginRes = await loginRoute(
      new NextRequest("http://localhost:3000/api/admin/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: "admin", password: "schedule-route-pass" }),
      })
    );
    expect(loginRes.status).toBe(200);
    const setCookie = loginRes.headers.get("set-cookie") ?? "";
    const match = setCookie.match(/sheepfish_admin_session=([^;]+)/);
    expect(match?.[1]).toBeTruthy();
    return `sheepfish_admin_session=${match?.[1] ?? ""}`;
  }

  beforeAll(async () => {
    storageDir = await fs.mkdtemp(path.join(os.tmpdir(), "sheepfish-schedule-route-"));
    for (const key of [
      "DATABASE_URL",
      "STORAGE_DRIVER",
      "LOCAL_STORAGE_DIR",
      "ADMIN_BOOTSTRAP_USERNAME",
      "ADMIN_BOOTSTRAP_PASSWORD",
      "COOKIE_SECURE",
    ]) {
      savedEnv.set(key, process.env[key]);
    }
    process.env.DATABASE_URL = TEST_DATABASE_URL;
    process.env.STORAGE_DRIVER = "local";
    process.env.LOCAL_STORAGE_DIR = storageDir;
    process.env.ADMIN_BOOTSTRAP_USERNAME = "admin";
    process.env.ADMIN_BOOTSTRAP_PASSWORD = "schedule-route-pass";
    process.env.COOKIE_SECURE = "false";

    await resetRuntimeForTests();
    const runtime = await getRuntime();
    await truncateAllTables(runtime.db);
    await resetRuntimeForTests();
  });

  beforeEach(async () => {
    const runtime = await getRuntime();
    await truncateAllTables(runtime.db);
    await resetRuntimeForTests();
  });

  afterAll(async () => {
    await resetRuntimeForTests();
    for (const [key, value] of savedEnv.entries()) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
    await fs.rm(storageDir, { recursive: true, force: true });
  });

  it("enforces 401 on all unauthenticated admin schedule endpoints", async () => {
    const getList = await listAdminScheduleRoute(
      new NextRequest("http://localhost:3000/api/admin/schedule")
    );
    expect(getList.status).toBe(401);

    const postCreate = await createAdminScheduleRoute(
      new NextRequest("http://localhost:3000/api/admin/schedule", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      })
    );
    expect(postCreate.status).toBe(401);

    const getOne = await getAdminScheduleRoute(
      new NextRequest("http://localhost:3000/api/admin/schedule/1"),
      { params: Promise.resolve({ id: "1" }) }
    );
    expect(getOne.status).toBe(401);

    const putOne = await updateAdminScheduleRoute(
      new NextRequest("http://localhost:3000/api/admin/schedule/1", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      }),
      { params: Promise.resolve({ id: "1" }) }
    );
    expect(putOne.status).toBe(401);

    const deleteOne = await deleteAdminScheduleRoute(
      new NextRequest("http://localhost:3000/api/admin/schedule/1", {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: "1" }) }
    );
    expect(deleteOne.status).toBe(401);
  });

  it("handles admin CRUD, 400 validation, 409 concurrent overlap, 404 draft schedule, sanitized public schedule, and available=soon filter", async () => {
    const cookie = await loginAsAdmin();
    const runtime = await getRuntime();

    const published = await createCostume({
      db: runtime.db,
      input: {
        slug: "route-published-costume",
        title: "路由测试上架套组",
        characterName: "芙宁娜",
        ipSeries: "原神",
        sizeLabel: "M码",
        baseRentPrice: 120,
        depositAmount: 50,
        securityDepositAmount: 300,
        descriptionNotes: "测试",
        publishStatus: "published",
        sortOrder: 0,
      },
    });
    const draft = await createCostume({
      db: runtime.db,
      input: {
        slug: "route-draft-costume",
        title: "路由测试草稿套组",
        characterName: "草稿角色",
        ipSeries: "原神",
        sizeLabel: "S码",
        baseRentPrice: 100,
        depositAmount: 40,
        securityDepositAmount: 200,
        descriptionNotes: "草稿",
        publishStatus: "draft",
        sortOrder: 1,
      },
    });
    if (!published.ok || !draft.ok) {
      throw new Error("Failed to create costumes for route test");
    }

    const badOrderRes = await createAdminScheduleRoute(
      new NextRequest("http://localhost:3000/api/admin/schedule", {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({
          costumeId: published.costume.id,
          startDate: "2026-05-05",
          endDate: "2026-05-01",
          occupancyType: "rental",
          renterLabel: "测试",
          rentalStatus: "deposit_paid",
        }),
      })
    );
    expect(badOrderRes.status).toBe(400);

    const [resA, resB] = await Promise.all([
      createAdminScheduleRoute(
        new NextRequest("http://localhost:3000/api/admin/schedule", {
          method: "POST",
          headers: { "content-type": "application/json", cookie },
          body: JSON.stringify({
            costumeId: published.costume.id,
            startDate: "2026-05-01",
            endDate: "2026-05-03",
            occupancyType: "rental",
            renterLabel: "SECRET_RENTER_QQ_998877",
            rentalStatus: "deposit_paid",
            notes: "SECRET_SF_TRACKING_123",
          }),
        })
      ),
      createAdminScheduleRoute(
        new NextRequest("http://localhost:3000/api/admin/schedule", {
          method: "POST",
          headers: { "content-type": "application/json", cookie },
          body: JSON.stringify({
            costumeId: published.costume.id,
            startDate: "2026-05-03",
            endDate: "2026-05-05",
            occupancyType: "rental",
            renterLabel: "SECOND_RENTER_QQ",
            rentalStatus: "deposit_paid",
          }),
        })
      ),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const createdRes = resA.status === 201 ? resA : resB;
    const conflictRes = resA.status === 409 ? resA : resB;
    const createdJson = await createdRes.json();
    const conflictJson = await conflictRes.json();
    expect(conflictJson.code).toBe("OVERLAP_CONFLICT");
    expect(conflictJson.error).toContain("排期冲突");

    const blockId: number = createdJson.block.id;

    const publicRes = await getPublicCostumeScheduleRoute(
      new NextRequest(
        "http://localhost:3000/api/public/costumes/route-published-costume/schedule?month=2026-05"
      ),
      { params: Promise.resolve({ slug: "route-published-costume" }) }
    );
    expect(publicRes.status).toBe(200);
    const publicText = await publicRes.text();
    expect(publicText).not.toContain("SECRET_RENTER_QQ_998877");
    expect(publicText).not.toContain("SECRET_SF_TRACKING_123");
    expect(publicText).not.toContain("deposit_paid");
    expect(publicText).not.toContain("renterLabel");
    expect(publicText).not.toContain("occupancyType");
    expect(publicText).not.toContain("notes");
    const publicJson = JSON.parse(publicText);
    expect(publicJson.spans).toHaveLength(1);
    expect(Object.keys(publicJson.spans[0]).sort()).toEqual(["endDate", "startDate"]);

    const invalidMonthRes = await getPublicCostumeScheduleRoute(
      new NextRequest(
        "http://localhost:3000/api/public/costumes/route-published-costume/schedule?month=2026-13"
      ),
      { params: Promise.resolve({ slug: "route-published-costume" }) }
    );
    expect(invalidMonthRes.status).toBe(400);

    const draftScheduleRes = await getPublicCostumeScheduleRoute(
      new NextRequest(
        "http://localhost:3000/api/public/costumes/route-draft-costume/schedule?month=2026-05"
      ),
      { params: Promise.resolve({ slug: "route-draft-costume" }) }
    );
    expect(draftScheduleRes.status).toBe(404);

    const today = getShanghaiToday();
    const updateToSoonRes = await updateAdminScheduleRoute(
      new NextRequest(`http://localhost:3000/api/admin/schedule/${blockId}`, {
        method: "PUT",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({
          costumeId: published.costume.id,
          startDate: today,
          endDate: addCalendarDays(today, 2),
          occupancyType: "rental",
          renterLabel: "SECRET_RENTER_QQ_998877",
          rentalStatus: "shipped",
          notes: "SECRET_SF_TRACKING_123",
        }),
      }),
      { params: Promise.resolve({ id: String(blockId) }) }
    );
    expect(updateToSoonRes.status).toBe(200);

    const soonLookbookRes = await listPublicCostumesRoute(
      new NextRequest("http://localhost:3000/api/public/costumes?available=soon")
    );
    expect(soonLookbookRes.status).toBe(200);
    const soonLookbookJson = await soonLookbookRes.json();
    expect(soonLookbookJson.total).toBe(0);

    const delRes = await deleteAdminScheduleRoute(
      new NextRequest(`http://localhost:3000/api/admin/schedule/${blockId}`, {
        method: "DELETE",
        headers: { cookie },
      }),
      { params: Promise.resolve({ id: String(blockId) }) }
    );
    expect(delRes.status).toBe(200);

    const soonAfterDeleteRes = await listPublicCostumesRoute(
      new NextRequest("http://localhost:3000/api/public/costumes?available=soon")
    );
    const soonAfterDeleteJson = await soonAfterDeleteRes.json();
    expect(soonAfterDeleteJson.total).toBe(1);
    expect(soonAfterDeleteJson.items[0].availableSoon).toBe(true);
  });

  it("enforces interrogate and code-review regressions: raw PG 23P01, bogus filter 400, blank month 400, archived 404, Chinese Zod errors, available=soon trim, and completed exclusion from upcoming summary", async () => {
    const cookie = await loginAsAdmin();
    const rt = await getRuntime();
    const costume = await createCostume({
      db: rt.db,
      input: {
        slug: "regression-active-costume",
        title: "回归测试服",
        characterName: "芙宁娜",
        ipSeries: "原神",
        sizeLabel: "S",
        baseRentPrice: 120,
        depositAmount: 30,
        securityDepositAmount: 200,
        publishStatus: "published",
        sortOrder: 1,
        descriptionNotes: "",
      },
    });
    const archived = await createCostume({
      db: rt.db,
      input: {
        slug: "regression-archived-costume",
        title: "已归档测试服",
        characterName: "纳西妲",
        ipSeries: "原神",
        sizeLabel: "M",
        baseRentPrice: 100,
        depositAmount: 20,
        securityDepositAmount: 150,
        publishStatus: "archived",
        sortOrder: 2,
        descriptionNotes: "",
      },
    });
    expect(costume.ok).toBe(true);
    expect(archived.ok).toBe(true);
    if (!costume.ok || !archived.ok) return;

    const today = getShanghaiToday();
    const seedRes = await createScheduleBlock({
      db: rt.db,
      input: {
        costumeId: costume.costume.id,
        startDate: addCalendarDays(today, 2),
        endDate: addCalendarDays(today, 3),
        occupancyType: "rental",
        renterLabel: "已完结测试",
        rentalStatus: "completed",
      },
    });
    expect(seedRes.ok).toBe(true);

    const summary = await getUpcomingScheduleSummaryForCostume({
      db: rt.db,
      costumeId: costume.costume.id,
    });
    expect(summary.upcomingCount).toBe(0);
    expect(summary.nextBlock).toBeNull();

    let rawPgCode: string | null = null;
    try {
      await rt.db.execute(
        sql`INSERT INTO schedule_blocks (costume_id, start_date, end_date, occupancy_type, renter_label, rental_status)
            VALUES (${costume.costume.id}, ${addCalendarDays(today, 3)}, ${addCalendarDays(today, 4)}, 'rental', 'raw-sql-overlap', 'deposit_paid')`
      );
    } catch (err: unknown) {
      if (typeof err === "object" && err !== null) {
        if ("code" in err && typeof err.code === "string") {
          rawPgCode = err.code;
        } else if (
          "cause" in err &&
          typeof err.cause === "object" &&
          err.cause !== null &&
          "code" in err.cause &&
          typeof err.cause.code === "string"
        ) {
          rawPgCode = err.cause.code;
        }
      }
    }
    expect(rawPgCode).toBe("23P01");

    const bogusStatusRes = await listAdminScheduleRoute(
      new NextRequest("http://localhost:3000/api/admin/schedule?status=bogus", {
        headers: { cookie },
      })
    );
    expect(bogusStatusRes.status).toBe(400);

    const bogusOccupancyRes = await listAdminScheduleRoute(
      new NextRequest("http://localhost:3000/api/admin/schedule?occupancyType=bogus", {
        headers: { cookie },
      })
    );
    expect(bogusOccupancyRes.status).toBe(400);

    const blankMonthRes = await getPublicCostumeScheduleRoute(
      new NextRequest(
        "http://localhost:3000/api/public/costumes/regression-active-costume/schedule?month=%20%20%20"
      ),
      { params: Promise.resolve({ slug: "regression-active-costume" }) }
    );
    expect(blankMonthRes.status).toBe(400);

    const archivedRes = await getPublicCostumeScheduleRoute(
      new NextRequest(
        "http://localhost:3000/api/public/costumes/regression-archived-costume/schedule?month=2026-05"
      ),
      { params: Promise.resolve({ slug: "regression-archived-costume" }) }
    );
    expect(archivedRes.status).toBe(404);

    const emptyPostRes = await createAdminScheduleRoute(
      new NextRequest("http://localhost:3000/api/admin/schedule", {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({}),
      })
    );
    expect(emptyPostRes.status).toBe(400);
    const emptyPostText = await emptyPostRes.text();
    expect(emptyPostText).toMatch(/[\u4e00-\u9fa5]/);
    expect(emptyPostText).not.toContain("Required");

    const missingRenterRes = await createAdminScheduleRoute(
      new NextRequest("http://localhost:3000/api/admin/schedule", {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({
          costumeId: costume.costume.id,
          startDate: "2026-09-01",
          endDate: "2026-09-02",
          occupancyType: "rental",
          renterLabel: "   ",
        }),
      })
    );
    expect(missingRenterRes.status).toBe(400);

    const soonTrimRes = await listPublicCostumesRoute(
      new NextRequest("http://localhost:3000/api/public/costumes?available=soon%20")
    );
    expect(soonTrimRes.status).toBe(200);
    const soonTrimText = await soonTrimRes.text();
    expect(soonTrimText).not.toContain("regression-active-costume");

    await expect(
      getPublicCostumeSchedule({
        db: rt.db,
        slug: "regression-active-costume",
        month: "2026-13",
      })
    ).rejects.toThrow("Invalid calendar month");
  });
});
