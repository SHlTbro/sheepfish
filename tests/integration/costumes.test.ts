import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  checkCostumeSlugAvailability,
  createCostume,
  deleteCostume,
  getAdminCostumeById,
  getPublicCostumeBySlug,
  listAdminCostumes,
  listPublicCostumes,
  updateCostume,
} from "@/domain/costume";
import { suggestCostumeSlug } from "@/lib/costume-shared";
import { getRuntime, resetRuntimeForTests } from "@/lib/runtime";
import { LocalDiskStorageAdapter } from "@/storage/adapter";
import { POST as loginRoute } from "@/app/api/admin/auth/login/route";
import {
  GET as listAdminCostumesRoute,
  POST as createAdminCostumeRoute,
} from "@/app/api/admin/costumes/route";
import { GET as checkSlugRoute } from "@/app/api/admin/costumes/check-slug/route";
import {
  DELETE as deleteAdminCostumeRoute,
  GET as getAdminCostumeRoute,
  PUT as updateAdminCostumeRoute,
} from "@/app/api/admin/costumes/[id]/route";
import { GET as listPublicCostumesRoute } from "@/app/api/public/costumes/route";
import { GET as getPublicCostumeRoute } from "@/app/api/public/costumes/[slug]/route";
import {
  createTestContext,
  TEST_DATABASE_URL,
  truncateAllTables,
  type TestContext,
} from "./helpers/test-env";

describe("Costume domain service seam (real PostgreSQL)", () => {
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

  it("supports full CRUD lifecycle, multiline notes, status transitions, and sort order", async () => {
    const created = await createCostume({
      db: ctx.db,
      input: {
        slug: "furina-fontaine-m",
        title: "芙宁娜 枫丹礼服全套",
        characterName: "芙宁娜",
        ipSeries: "原神",
        sizeLabel: "M码",
        baseRentPrice: 120,
        depositAmount: 50,
        securityDepositAmount: 300,
        descriptionNotes: "建议身高 158-166cm\n三围 86/68/90\n加租假发 +25 元",
        publishStatus: "draft",
        sortOrder: 5,
      },
    });

    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.costume.slug).toBe("furina-fontaine-m");
    expect(created.costume.publishStatus).toBe("draft");
    expect(created.costume.descriptionNotes).toBe(
      "建议身高 158-166cm\n三围 86/68/90\n加租假发 +25 元"
    );

    const fetched = await getAdminCostumeById({ db: ctx.db, id: created.costume.id });
    expect(fetched?.id).toBe(created.costume.id);

    const updated = await updateCostume({
      db: ctx.db,
      id: created.costume.id,
      input: {
        slug: "furina-fontaine-m",
        title: "芙宁娜 枫丹礼服高定版",
        characterName: "芙宁娜",
        ipSeries: "原神",
        sizeLabel: "M码",
        baseRentPrice: 145,
        depositAmount: 60,
        securityDepositAmount: 350,
        descriptionNotes: "已重做帽子配件\n建议体重 95-110 斤",
        publishStatus: "published",
        sortOrder: 1,
      },
    });
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.costume.baseRentPrice).toBe(145);
    expect(updated.costume.publishStatus).toBe("published");
    expect(updated.costume.sortOrder).toBe(1);

    const adminList = await listAdminCostumes({ db: ctx.db, status: "published" });
    expect(adminList.items).toHaveLength(1);
    expect(adminList.counts).toEqual({ all: 1, draft: 0, published: 1, archived: 0 });

    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "sheepfish-costumes-del-"));
    try {
      const storage = new LocalDiskStorageAdapter(tempDir);
      const deleted = await deleteCostume({
        db: ctx.db,
        storage,
        id: created.costume.id,
      });
      expect(deleted).toEqual({ ok: true });

      const deletedAgain = await deleteCostume({
        db: ctx.db,
        storage,
        id: created.costume.id,
      });
      expect(deletedAgain).toEqual({ ok: false, code: "NOT_FOUND" });
      expect(await getAdminCostumeById({ db: ctx.db, id: created.costume.id })).toBeNull();
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  it("rejects duplicate slug on create and update, and rejects invalid/negative/NUL inputs", async () => {
    const baseInput = {
      slug: "raiden-shogun-s",
      title: "雷电将军 稻妻常服",
      characterName: "雷电将军",
      ipSeries: "原神",
      sizeLabel: "S码",
      baseRentPrice: 110,
      depositAmount: 50,
      securityDepositAmount: 300,
      descriptionNotes: "",
      publishStatus: "published" as const,
      sortOrder: 0,
    };

    const first = await createCostume({ db: ctx.db, input: baseInput });
    expect(first.ok).toBe(true);

    const duplicate = await createCostume({ db: ctx.db, input: baseInput });
    expect(duplicate).toEqual({ ok: false, code: "SLUG_CONFLICT" });

    const second = await createCostume({
      db: ctx.db,
      input: { ...baseInput, slug: "raiden-shogun-m", sizeLabel: "M码" },
    });
    expect(second.ok).toBe(true);
    if (!second.ok) return;

    const renameConflict = await updateCostume({
      db: ctx.db,
      id: second.costume.id,
      input: { ...baseInput, slug: "raiden-shogun-s" },
    });
    expect(renameConflict).toEqual({ ok: false, code: "SLUG_CONFLICT" });

    const invalidNegative = await createCostume({
      db: ctx.db,
      input: {
        ...baseInput,
        slug: "bad-price",
        baseRentPrice: -10,
        depositAmount: -1,
        securityDepositAmount: -5,
      },
    });
    expect(invalidNegative.ok).toBe(false);
    if (!invalidNegative.ok && invalidNegative.code === "VALIDATION_ERROR") {
      expect(invalidNegative.issues.baseRentPrice).toBeTruthy();
      expect(invalidNegative.issues.depositAmount).toBeTruthy();
      expect(invalidNegative.issues.securityDepositAmount).toBeTruthy();
    }

    const invalidEmptyAndSlug = await createCostume({
      db: ctx.db,
      input: {
        ...baseInput,
        slug: "Invalid Slug!!",
        title: "   ",
        characterName: "",
        ipSeries: "",
        sizeLabel: "",
      },
    });
    expect(invalidEmptyAndSlug.ok).toBe(false);
    if (!invalidEmptyAndSlug.ok && invalidEmptyAndSlug.code === "VALIDATION_ERROR") {
      expect(invalidEmptyAndSlug.issues.slug).toBeTruthy();
      expect(invalidEmptyAndSlug.issues.title).toBeTruthy();
      expect(invalidEmptyAndSlug.issues.characterName).toBeTruthy();
      expect(invalidEmptyAndSlug.issues.ipSeries).toBeTruthy();
      expect(invalidEmptyAndSlug.issues.sizeLabel).toBeTruthy();
    }

    const nulByte = await createCostume({
      db: ctx.db,
      input: {
        ...baseInput,
        slug: "nul-test",
        descriptionNotes: "正常文案\u0000注入",
      },
    });
    expect(nulByte.ok).toBe(false);
    if (!nulByte.ok && nulByte.code === "VALIDATION_ERROR") {
      expect(nulByte.issues.descriptionNotes).toBeTruthy();
    }
  });

  it("strictly isolates draft and archived costumes from public lists, search, detail, and filterOptions", async () => {
    await createCostume({
      db: ctx.db,
      input: {
        slug: "secret-draft",
        title: "秘密草稿套组",
        characterName: "保密角色A",
        ipSeries: "未公开作品IP",
        sizeLabel: "XXXL特制",
        baseRentPrice: 99,
        depositAmount: 30,
        securityDepositAmount: 200,
        descriptionNotes: "草稿内部备注",
        publishStatus: "draft",
        sortOrder: 0,
      },
    });

    await createCostume({
      db: ctx.db,
      input: {
        slug: "retired-archived",
        title: "已下架历史套组",
        characterName: "保密角色B",
        ipSeries: "已绝版作品IP",
        sizeLabel: "XS绝版",
        baseRentPrice: 88,
        depositAmount: 30,
        securityDepositAmount: 200,
        descriptionNotes: "下架说明",
        publishStatus: "archived",
        sortOrder: 0,
      },
    });

    await createCostume({
      db: ctx.db,
      input: {
        slug: "public-firefly",
        title: "流萤 匹诺康尼常服",
        characterName: "流萤",
        ipSeries: "崩坏：星穹铁道",
        sizeLabel: "S码",
        baseRentPrice: 130,
        depositAmount: 50,
        securityDepositAmount: 300,
        descriptionNotes: "含发箍与外套",
        publishStatus: "published",
        sortOrder: 1,
      },
    });

    expect(await getPublicCostumeBySlug({ db: ctx.db, slug: "secret-draft" })).toBeNull();
    expect(await getPublicCostumeBySlug({ db: ctx.db, slug: "retired-archived" })).toBeNull();
    expect(await getPublicCostumeBySlug({ db: ctx.db, slug: "does-not-exist" })).toBeNull();

    const detail = await getPublicCostumeBySlug({ db: ctx.db, slug: "public-firefly" });
    expect(detail).not.toBeNull();
    expect(detail?.characterName).toBe("流萤");
    expect("publishStatus" in (detail ?? {})).toBe(false);
    expect("id" in (detail ?? {})).toBe(false);

    const list = await listPublicCostumes({ db: ctx.db });
    expect(list.total).toBe(1);
    expect(list.items.map((c) => c.slug)).toEqual(["public-firefly"]);
    expect(list.filterOptions.ipSeriesList).toEqual(["崩坏：星穹铁道"]);
    expect(list.filterOptions.sizeLabels).toEqual(["S码"]);

    const draftSearch = await listPublicCostumes({ db: ctx.db, query: "保密角色" });
    expect(draftSearch.total).toBe(0);
    expect(draftSearch.items).toEqual([]);
  });

  it("handles 100 seeded costumes with accurate search, IP/size filtering, and duplicate-free pagination", async () => {
    const ips = ["原神", "崩坏：星穹铁道", "明日方舟", "初音未来", "蔚蓝档案"];
    const sizes = ["S码", "M码", "L码", "均码"];

    for (let i = 1; i <= 100; i += 1) {
      const ipSeries = ips[(i - 1) % ips.length]!;
      const sizeLabel = sizes[(i - 1) % sizes.length]!;
      const publishStatus =
        i <= 72 ? "published" : i <= 88 ? "draft" : ("archived" as const);
      const padded = String(i).padStart(3, "0");
      const res = await createCostume({
        db: ctx.db,
        input: {
          slug: `costume-${padded}`,
          title: `${ipSeries} 精选套组 #${padded}`,
          characterName: i === 15 ? "特殊角色_50%" : `角色${padded}`,
          ipSeries: publishStatus === "published" ? ipSeries : `仅后台IP-${publishStatus}`,
          sizeLabel: publishStatus === "published" ? sizeLabel : `仅后台码-${publishStatus}`,
          baseRentPrice: 80 + i,
          depositAmount: 40,
          securityDepositAmount: 200,
          descriptionNotes: `第 ${padded} 套说明`,
          publishStatus,
          sortOrder: i % 10,
        },
      });
      expect(res.ok).toBe(true);
    }

    const firstPage = await listPublicCostumes({ db: ctx.db, page: 1, pageSize: 12 });
    expect(firstPage.total).toBe(72);
    expect(firstPage.totalPages).toBe(6);
    expect(firstPage.items).toHaveLength(12);
    expect(firstPage.filterOptions.ipSeriesList.sort()).toEqual([...ips].sort());
    expect(firstPage.filterOptions.sizeLabels.sort()).toEqual([...sizes].sort());

    const seenSlugs = new Set<string>();
    for (let p = 1; p <= firstPage.totalPages; p += 1) {
      const pageRes = await listPublicCostumes({ db: ctx.db, page: p, pageSize: 12 });
      expect(pageRes.page).toBe(p);
      expect(pageRes.items).toHaveLength(12);
      for (const item of pageRes.items) {
        expect(seenSlugs.has(item.slug)).toBe(false);
        seenSlugs.add(item.slug);
      }
    }
    expect(seenSlugs.size).toBe(72);

    const outOfRange = await listPublicCostumes({ db: ctx.db, page: 7, pageSize: 12 });
    expect(outOfRange.items).toEqual([]);
    expect(outOfRange.total).toBe(72);

    const clamped = await listPublicCostumes({ db: ctx.db, page: -5, pageSize: 999 });
    expect(clamped.page).toBe(1);
    expect(clamped.pageSize).toBe(48);
    expect(clamped.items).toHaveLength(48);

    const ipFiltered = await listPublicCostumes({ db: ctx.db, ipSeries: "原神", pageSize: 48 });
    expect(ipFiltered.total).toBe(15);
    expect(ipFiltered.items.every((c) => c.ipSeries === "原神")).toBe(true);

    const sizeFiltered = await listPublicCostumes({ db: ctx.db, sizeLabel: "M码", pageSize: 48 });
    expect(sizeFiltered.total).toBe(18);
    expect(sizeFiltered.items.every((c) => c.sizeLabel === "M码")).toBe(true);

    const combo = await listPublicCostumes({
      db: ctx.db,
      ipSeries: "原神",
      sizeLabel: "S码",
      query: "001",
    });
    expect(combo.total).toBe(1);
    expect(combo.items[0]?.slug).toBe("costume-001");

    const wildcardSearch = await listPublicCostumes({ db: ctx.db, query: "_50%" });
    expect(wildcardSearch.total).toBe(1);
    expect(wildcardSearch.items[0]?.slug).toBe("costume-015");
  });

  it("generates distinct valid slugs for pure-Chinese costumes with the same size and checks availability with excludeId", async () => {
    const slugA = suggestCostumeSlug({
      title: "芙宁娜 枫丹礼服",
      characterName: "芙宁娜",
      sizeLabel: "M码",
    });
    const slugB = suggestCostumeSlug({
      title: "纳西妲 须弥草神",
      characterName: "纳西妲",
      sizeLabel: "M码",
    });
    expect(slugA).not.toBe(slugB);
    expect(slugA).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    expect(slugB).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

    const created = await createCostume({
      db: ctx.db,
      input: {
        slug: slugA,
        title: "芙宁娜 枫丹礼服",
        characterName: "芙宁娜",
        ipSeries: "原神",
        sizeLabel: "M码",
        baseRentPrice: 120,
        depositAmount: 50,
        securityDepositAmount: 300,
        publishStatus: "published",
      },
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    expect(await checkCostumeSlugAvailability({ db: ctx.db, slug: slugA })).toEqual({
      available: false,
      normalizedSlug: slugA,
      reason: "CONFLICT",
    });
    expect(
      await checkCostumeSlugAvailability({
        db: ctx.db,
        slug: slugA,
        excludeId: created.costume.id,
      })
    ).toEqual({
      available: true,
      normalizedSlug: slugA,
      reason: "AVAILABLE",
    });
    expect(await checkCostumeSlugAvailability({ db: ctx.db, slug: slugB })).toEqual({
      available: true,
      normalizedSlug: slugB,
      reason: "AVAILABLE",
    });
    expect(await checkCostumeSlugAvailability({ db: ctx.db, slug: "BAD SLUG!" })).toEqual({
      available: false,
      normalizedSlug: "bad slug!",
      reason: "INVALID_FORMAT",
    });
  });
});

function extractCookieToken(res: Response, name = "sheepfish_admin_session"): string | null {
  const header = res.headers.get("set-cookie");
  if (!header) return null;
  const match = header.match(new RegExp(`${name}=([^;]+)`));
  return match?.[1] ?? null;
}

describe("Costume HTTP API Route Boundaries seam (real PostgreSQL)", () => {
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

    tempStorageDir = await fs.mkdtemp(path.join(os.tmpdir(), "sheepfish-costume-api-"));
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

  async function loginAdmin(): Promise<string> {
    const res = await loginRoute(
      new NextRequest("http://127.0.0.1/api/admin/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: "admin", password: "bootstrap-password-123" }),
      })
    );
    expect(res.status).toBe(200);
    const token = extractCookieToken(res);
    expect(token).toBeTruthy();
    return token!;
  }

  it("rejects all unauthenticated admin costume endpoints with 401", async () => {
    expect(
      (await listAdminCostumesRoute(new NextRequest("http://127.0.0.1/api/admin/costumes"))).status
    ).toBe(401);
    expect(
      (
        await checkSlugRoute(
          new NextRequest("http://127.0.0.1/api/admin/costumes/check-slug?slug=test")
        )
      ).status
    ).toBe(401);
    expect(
      (
        await createAdminCostumeRoute(
          new NextRequest("http://127.0.0.1/api/admin/costumes", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ slug: "unauth-test" }),
          })
        )
      ).status
    ).toBe(401);
    expect(
      (
        await getAdminCostumeRoute(new NextRequest("http://127.0.0.1/api/admin/costumes/1"), {
          params: Promise.resolve({ id: "1" }),
        })
      ).status
    ).toBe(401);
    expect(
      (
        await updateAdminCostumeRoute(
          new NextRequest("http://127.0.0.1/api/admin/costumes/1", {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ slug: "unauth-test" }),
          }),
          { params: Promise.resolve({ id: "1" }) }
        )
      ).status
    ).toBe(401);
    expect(
      (
        await deleteAdminCostumeRoute(
          new NextRequest("http://127.0.0.1/api/admin/costumes/1", { method: "DELETE" }),
          { params: Promise.resolve({ id: "1" }) }
        )
      ).status
    ).toBe(401);
  });

  it("handles admin CRUD status codes (201/400/409/404/200), check-slug, archived 404, and strict public API visibility", async () => {
    const token = await loginAdmin();
    const authHeaders = {
      "content-type": "application/json",
      cookie: `sheepfish_admin_session=${token}`,
    };

    const badRes = await createAdminCostumeRoute(
      new NextRequest("http://127.0.0.1/api/admin/costumes", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          slug: "INVALID SLUG",
          title: "",
          characterName: "",
          ipSeries: "原神",
          sizeLabel: "M码",
          baseRentPrice: -5,
          depositAmount: 50,
          securityDepositAmount: 200,
        }),
      })
    );
    expect(badRes.status).toBe(400);
    const badJson = (await badRes.json()) as { issues?: Record<string, string> };
    expect(badJson.issues?.slug).toBeTruthy();
    expect(badJson.issues?.baseRentPrice).toBeTruthy();

    const createDraftRes = await createAdminCostumeRoute(
      new NextRequest("http://127.0.0.1/api/admin/costumes", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          slug: "nahida-sumeru-s",
          title: "纳西妲 须弥草神全套",
          characterName: "纳西妲",
          ipSeries: "原神",
          sizeLabel: "S码",
          baseRentPrice: 115,
          depositAmount: 40,
          securityDepositAmount: 260,
          descriptionNotes: "第一行：身高 150-160cm\n第二行：含披风与发饰",
          publishStatus: "draft",
          sortOrder: 2,
        }),
      })
    );
    expect(createDraftRes.status).toBe(201);
    const createdJson = (await createDraftRes.json()) as { costume: { id: number; slug: string } };
    const costumeId = createdJson.costume.id;

    const checkConflictRes = await checkSlugRoute(
      new NextRequest("http://127.0.0.1/api/admin/costumes/check-slug?slug=nahida-sumeru-s", {
        headers: { cookie: `sheepfish_admin_session=${token}` },
      })
    );
    expect(checkConflictRes.status).toBe(200);
    expect(await checkConflictRes.json()).toEqual({
      available: false,
      normalizedSlug: "nahida-sumeru-s",
      reason: "CONFLICT",
    });

    const checkSelfRes = await checkSlugRoute(
      new NextRequest(
        `http://127.0.0.1/api/admin/costumes/check-slug?slug=nahida-sumeru-s&excludeId=${costumeId}`,
        {
          headers: { cookie: `sheepfish_admin_session=${token}` },
        }
      )
    );
    expect(checkSelfRes.status).toBe(200);
    expect(await checkSelfRes.json()).toEqual({
      available: true,
      normalizedSlug: "nahida-sumeru-s",
      reason: "AVAILABLE",
    });

    const dupRes = await createAdminCostumeRoute(
      new NextRequest("http://127.0.0.1/api/admin/costumes", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          slug: "nahida-sumeru-s",
          title: "重复测试",
          characterName: "纳西妲",
          ipSeries: "原神",
          sizeLabel: "S码",
          baseRentPrice: 115,
          depositAmount: 40,
          securityDepositAmount: 260,
        }),
      })
    );
    expect(dupRes.status).toBe(409);
    const dupJson = (await dupRes.json()) as { code?: string; issues?: Record<string, string> };
    expect(dupJson.code).toBe("SLUG_CONFLICT");
    expect(dupJson.issues?.slug).toBeTruthy();

    expect(
      (
        await getPublicCostumeRoute(
          new NextRequest("http://127.0.0.1/api/public/costumes/nahida-sumeru-s"),
          { params: Promise.resolve({ slug: "nahida-sumeru-s" }) }
        )
      ).status
    ).toBe(404);

    const publicEmptyRes = await listPublicCostumesRoute(
      new NextRequest("http://127.0.0.1/api/public/costumes")
    );
    expect(publicEmptyRes.status).toBe(200);
    const publicEmptyJson = (await publicEmptyRes.json()) as {
      total: number;
      items: unknown[];
      filterOptions: { ipSeriesList: string[]; sizeLabels: string[] };
    };
    expect(publicEmptyJson.total).toBe(0);
    expect(publicEmptyJson.filterOptions).toEqual({ ipSeriesList: [], sizeLabels: [] });

    const publishRes = await updateAdminCostumeRoute(
      new NextRequest(`http://127.0.0.1/api/admin/costumes/${costumeId}`, {
        method: "PUT",
        headers: authHeaders,
        body: JSON.stringify({
          slug: "nahida-sumeru-s",
          title: "纳西妲 须弥草神全套",
          characterName: "纳西妲",
          ipSeries: "原神",
          sizeLabel: "S码",
          baseRentPrice: 128,
          depositAmount: 45,
          securityDepositAmount: 280,
          descriptionNotes: "第一行：身高 150-160cm\n第二行：含披风与发饰",
          publishStatus: "published",
          sortOrder: 1,
        }),
      }),
      { params: Promise.resolve({ id: String(costumeId) }) }
    );
    expect(publishRes.status).toBe(200);

    const publicDetailRes = await getPublicCostumeRoute(
      new NextRequest("http://127.0.0.1/api/public/costumes/nahida-sumeru-s"),
      { params: Promise.resolve({ slug: "nahida-sumeru-s" }) }
    );
    expect(publicDetailRes.status).toBe(200);
    const detailJson = (await publicDetailRes.json()) as { costume: Record<string, unknown> };
    expect(detailJson.costume.baseRentPrice).toBe(128);
    expect(detailJson.costume.publishStatus).toBeUndefined();
    expect(detailJson.costume.id).toBeUndefined();

    const publicFilteredRes = await listPublicCostumesRoute(
      new NextRequest("http://127.0.0.1/api/public/costumes?q=纳西妲&ip=原神&size=S码&page=1")
    );
    expect(publicFilteredRes.status).toBe(200);
    const publicFilteredJson = (await publicFilteredRes.json()) as {
      total: number;
      items: Array<{ slug: string }>;
    };
    expect(publicFilteredJson.total).toBe(1);
    expect(publicFilteredJson.items[0]?.slug).toBe("nahida-sumeru-s");

    const archiveRes = await updateAdminCostumeRoute(
      new NextRequest(`http://127.0.0.1/api/admin/costumes/${costumeId}`, {
        method: "PUT",
        headers: authHeaders,
        body: JSON.stringify({
          slug: "nahida-sumeru-s",
          title: "纳西妲 须弥草神全套",
          characterName: "纳西妲",
          ipSeries: "原神",
          sizeLabel: "S码",
          baseRentPrice: 128,
          depositAmount: 45,
          securityDepositAmount: 280,
          descriptionNotes: "已下架维护",
          publishStatus: "archived",
          sortOrder: 1,
        }),
      }),
      { params: Promise.resolve({ id: String(costumeId) }) }
    );
    expect(archiveRes.status).toBe(200);
    expect(
      (
        await getPublicCostumeRoute(
          new NextRequest("http://127.0.0.1/api/public/costumes/nahida-sumeru-s"),
          { params: Promise.resolve({ slug: "nahida-sumeru-s" }) }
        )
      ).status
    ).toBe(404);

    expect(
      (
        await getAdminCostumeRoute(
          new NextRequest("http://127.0.0.1/api/admin/costumes/99999999999999", {
            headers: { cookie: `sheepfish_admin_session=${token}` },
          }),
          { params: Promise.resolve({ id: "99999999999999" }) }
        )
      ).status
    ).toBe(404);

    const deleteRes = await deleteAdminCostumeRoute(
      new NextRequest(`http://127.0.0.1/api/admin/costumes/${costumeId}`, {
        method: "DELETE",
        headers: { cookie: `sheepfish_admin_session=${token}` },
      }),
      { params: Promise.resolve({ id: String(costumeId) }) }
    );
    expect(deleteRes.status).toBe(200);

    expect(
      (
        await getPublicCostumeRoute(
          new NextRequest("http://127.0.0.1/api/public/costumes/nahida-sumeru-s"),
          { params: Promise.resolve({ slug: "nahida-sumeru-s" }) }
        )
      ).status
    ).toBe(404);
  });
});
