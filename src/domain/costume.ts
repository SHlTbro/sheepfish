import { and, asc, desc, eq, ilike, inArray, ne, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db";
import {
  COSTUME_PUBLISH_STATUSES,
  costumeMedia,
  costumes,
  externalVideoLinks,
  scheduleBlocks,
  type CostumePublishStatus,
  type CostumeRow,
} from "@/db/schema";
import {
  listCostumeMediaSummaryMap,
  listPublicCostumeMedia,
  listPublicExternalVideoLinks,
} from "@/domain/costume-media";
import type {
  PublicCostumeMediaItem,
  PublicExternalVideoLink,
} from "@/domain/costume-media-shared";
import {
  getSoonAvailabilityWindow,
  type CalendarDate,
} from "@/lib/calendar-date";
import { COSTUME_SLUG_REGEX, isValidInt32Id } from "@/lib/costume-shared";
import { extractZodFieldIssues, noNulString } from "@/lib/validation";
import type { ObjectStorageAdapter } from "@/storage/adapter";

export const DEFAULT_PUBLIC_PAGE_SIZE = 12;
export const MAX_PUBLIC_PAGE_SIZE = 48;

export const costumePublishStatusSchema = z.enum(COSTUME_PUBLISH_STATUSES);

export const costumeInputSchema = z.object({
  slug: noNulString()
    .trim()
    .toLowerCase()
    .min(1, "请填写唯一的 URL 标识（slug）")
    .max(80, "URL 标识不能超过 80 个字符")
    .regex(
      COSTUME_SLUG_REGEX,
      "URL 标识仅支持小写字母、数字和连字符（如 furina-fontaine）"
    ),
  title: noNulString()
    .trim()
    .min(1, "请填写服装标题")
    .max(120, "服装标题不能超过 120 字"),
  characterName: noNulString()
    .trim()
    .min(1, "请填写角色名")
    .max(80, "角色名不能超过 80 字"),
  ipSeries: noNulString()
    .trim()
    .min(1, "请填写所属作品 / IP")
    .max(80, "所属作品不能超过 80 字"),
  sizeLabel: noNulString()
    .trim()
    .min(1, "请填写尺码标签")
    .max(40, "尺码标签不能超过 40 字"),
  baseRentPrice: z
    .number({ invalid_type_error: "基础租金需为整数金额" })
    .int("基础租金需为整数金额")
    .min(0, "基础租金不能为负数")
    .max(1_000_000, "基础租金超出合理范围"),
  depositAmount: z
    .number({ invalid_type_error: "定金需为整数金额" })
    .int("定金需为整数金额")
    .min(0, "定金不能为负数")
    .max(1_000_000, "定金超出合理范围"),
  securityDepositAmount: z
    .number({ invalid_type_error: "押金需为整数金额" })
    .int("押金需为整数金额")
    .min(0, "押金不能为负数")
    .max(1_000_000, "押金超出合理范围"),
  descriptionNotes: noNulString()
    .max(5000, "说明文案不能超过 5000 字")
    .default("")
    .transform((value) => value.replace(/\r\n/g, "\n")),
  publishStatus: costumePublishStatusSchema.default("draft"),
  sortOrder: z
    .number({ invalid_type_error: "排序值需为整数" })
    .int("排序值需为整数")
    .min(-9999, "排序值不能小于 -9999")
    .max(9999, "排序值不能大于 9999")
    .default(0),
});

export type CostumeInput = z.input<typeof costumeInputSchema>;

export type PublicCostumeSummary = Pick<
  CostumeRow,
  | "slug"
  | "title"
  | "characterName"
  | "ipSeries"
  | "sizeLabel"
  | "baseRentPrice"
  | "depositAmount"
  | "securityDepositAmount"
  | "sortOrder"
> & {
  coverImageUrl: string | null;
  hasShortClip: boolean;
  availableSoon: boolean;
};

export type PublicCostumeDetail = Pick<
  CostumeRow,
  | "slug"
  | "title"
  | "characterName"
  | "ipSeries"
  | "sizeLabel"
  | "baseRentPrice"
  | "depositAmount"
  | "securityDepositAmount"
  | "descriptionNotes"
  | "sortOrder"
  | "updatedAt"
> & {
  galleryPhotos: PublicCostumeMediaItem[];
  shortClip: PublicCostumeMediaItem | null;
  externalVideoLinks: PublicExternalVideoLink[];
};

export type AdminCostume = CostumeRow;

export interface PublicCostumeFilterOptions {
  ipSeriesList: string[];
  sizeLabels: string[];
}

export interface PublicCostumeListResult {
  items: PublicCostumeSummary[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  filterOptions: PublicCostumeFilterOptions;
}

export interface AdminCostumeListResult {
  items: AdminCostume[];
  counts: {
    all: number;
    draft: number;
    published: number;
    archived: number;
  };
}

export type CreateCostumeResult =
  | { ok: true; costume: AdminCostume }
  | { ok: false; code: "VALIDATION_ERROR"; issues: Record<string, string> }
  | { ok: false; code: "SLUG_CONFLICT" };

export type CostumeMutationResult =
  | CreateCostumeResult
  | { ok: false; code: "NOT_FOUND" };

export type SlugAvailabilityResult = {
  available: boolean;
  normalizedSlug: string;
  reason: "AVAILABLE" | "CONFLICT" | "INVALID_FORMAT";
};

export type DeleteCostumeResult =
  | { ok: true }
  | { ok: false; code: "NOT_FOUND" };

function toPublicCostumeSummary(
  row: CostumeRow,
  options: {
    mediaSummary?: { coverImageUrl: string | null; hasShortClip: boolean };
    availableSoon: boolean;
  }
): PublicCostumeSummary {
  return {
    slug: row.slug,
    title: row.title,
    characterName: row.characterName,
    ipSeries: row.ipSeries,
    sizeLabel: row.sizeLabel,
    baseRentPrice: row.baseRentPrice,
    depositAmount: row.depositAmount,
    securityDepositAmount: row.securityDepositAmount,
    sortOrder: row.sortOrder,
    coverImageUrl: options.mediaSummary?.coverImageUrl ?? null,
    hasShortClip: options.mediaSummary?.hasShortClip ?? false,
    availableSoon: options.availableSoon,
  };
}

function toPublicCostumeDetail(params: {
  row: CostumeRow;
  galleryPhotos: PublicCostumeMediaItem[];
  shortClip: PublicCostumeMediaItem | null;
  externalVideoLinks: PublicExternalVideoLink[];
}): PublicCostumeDetail {
  return {
    slug: params.row.slug,
    title: params.row.title,
    characterName: params.row.characterName,
    ipSeries: params.row.ipSeries,
    sizeLabel: params.row.sizeLabel,
    baseRentPrice: params.row.baseRentPrice,
    depositAmount: params.row.depositAmount,
    securityDepositAmount: params.row.securityDepositAmount,
    descriptionNotes: params.row.descriptionNotes,
    sortOrder: params.row.sortOrder,
    updatedAt: params.row.updatedAt,
    galleryPhotos: params.galleryPhotos,
    shortClip: params.shortClip,
    externalVideoLinks: params.externalVideoLinks,
  };
}

function isPostgresUniqueViolation(err: unknown): boolean {
  if (typeof err !== "object" || err === null) {
    return false;
  }
  if ("code" in err && err.code === "23505") {
    return true;
  }
  if ("cause" in err && typeof err.cause === "object" && err.cause !== null) {
    return "code" in err.cause && err.cause.code === "23505";
  }
  return false;
}

function sanitizeFilterText(value: string | undefined): string {
  if (!value) return "";
  return value.replace(/\0/g, "").trim();
}

function escapeIlikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

function normalizePositiveInt(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(1, Math.trunc(value));
}

function buildSearchCondition(query: string): SQL | undefined {
  if (!query) return undefined;
  const pattern = `%${escapeIlikePattern(query)}%`;
  return or(
    ilike(costumes.characterName, pattern),
    ilike(costumes.ipSeries, pattern),
    ilike(costumes.title, pattern)
  );
}

export async function listPublicCostumes(params: {
  db: Database;
  query?: string;
  ipSeries?: string;
  sizeLabel?: string;
  availableSoonOnly?: boolean;
  referenceDate?: CalendarDate;
  page?: number;
  pageSize?: number;
}): Promise<PublicCostumeListResult> {
  const query = sanitizeFilterText(params.query);
  const ipSeries = sanitizeFilterText(params.ipSeries);
  const sizeLabel = sanitizeFilterText(params.sizeLabel);
  const page = normalizePositiveInt(params.page, 1);
  const pageSize = Math.min(
    MAX_PUBLIC_PAGE_SIZE,
    normalizePositiveInt(params.pageSize, DEFAULT_PUBLIC_PAGE_SIZE)
  );

  const soonWindow = getSoonAvailabilityWindow(params.referenceDate);
  const availableSoonExpr = sql<boolean>`NOT EXISTS (
    SELECT 1 FROM ${scheduleBlocks} AS "sb"
    WHERE "sb"."costume_id" = "costumes"."id"
      AND "sb"."start_date" <= ${soonWindow.endDate}
      AND "sb"."end_date" >= ${soonWindow.startDate}
  )`;

  const conditions: SQL[] = [eq(costumes.publishStatus, "published")];
  const searchCond = buildSearchCondition(query);
  if (searchCond) {
    conditions.push(searchCond);
  }
  if (ipSeries) {
    conditions.push(eq(costumes.ipSeries, ipSeries));
  }
  if (sizeLabel) {
    conditions.push(eq(costumes.sizeLabel, sizeLabel));
  }
  if (params.availableSoonOnly) {
    conditions.push(availableSoonExpr);
  }

  const whereClause = and(...conditions);
  const offset = (page - 1) * pageSize;

  const [countRows, rows, ipRows, sizeRows] = await Promise.all([
    params.db
      .select({ total: sql<number>`count(*)::int` })
      .from(costumes)
      .where(whereClause),
    params.db
      .select({
        costume: costumes,
        availableSoon: availableSoonExpr,
      })
      .from(costumes)
      .where(whereClause)
      .orderBy(asc(costumes.sortOrder), desc(costumes.createdAt), desc(costumes.id))
      .limit(pageSize)
      .offset(offset),
    params.db
      .selectDistinct({ ipSeries: costumes.ipSeries })
      .from(costumes)
      .where(eq(costumes.publishStatus, "published"))
      .orderBy(asc(costumes.ipSeries)),
    params.db
      .selectDistinct({ sizeLabel: costumes.sizeLabel })
      .from(costumes)
      .where(eq(costumes.publishStatus, "published"))
      .orderBy(asc(costumes.sizeLabel)),
  ]);

  const total = countRows[0]?.total ?? 0;
  const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize);
  const mediaSummaryMap = await listCostumeMediaSummaryMap({
    db: params.db,
    costumeIds: rows.map((entry) => entry.costume.id),
  });

  return {
    items: rows.map((entry) =>
      toPublicCostumeSummary(entry.costume, {
        mediaSummary: mediaSummaryMap.get(entry.costume.id),
        availableSoon: Boolean(entry.availableSoon),
      })
    ),
    total,
    page,
    pageSize,
    totalPages,
    filterOptions: {
      ipSeriesList: ipRows.map((row) => row.ipSeries),
      sizeLabels: sizeRows.map((row) => row.sizeLabel),
    },
  };
}

export async function getPublicCostumeBySlug(params: {
  db: Database;
  slug: string;
}): Promise<PublicCostumeDetail | null> {
  const slug = sanitizeFilterText(params.slug).toLowerCase();
  if (!slug || !COSTUME_SLUG_REGEX.test(slug)) {
    return null;
  }

  const rows = await params.db
    .select()
    .from(costumes)
    .where(and(eq(costumes.slug, slug), eq(costumes.publishStatus, "published")))
    .limit(1);

  const row = rows[0];
  if (!row) {
    return null;
  }

  const [media, links] = await Promise.all([
    listPublicCostumeMedia({ db: params.db, costumeId: row.id }),
    listPublicExternalVideoLinks({
      db: params.db,
      costumeId: row.id,
      scope: "costume_showcase",
    }),
  ]);

  return toPublicCostumeDetail({
    row,
    galleryPhotos: media.galleryPhotos,
    shortClip: media.shortClip,
    externalVideoLinks: links,
  });
}

export async function listAdminCostumes(params: {
  db: Database;
  status?: CostumePublishStatus | "all";
  query?: string;
}): Promise<AdminCostumeListResult> {
  const status = params.status ?? "all";
  const query = sanitizeFilterText(params.query);

  const conditions: SQL[] = [];
  if (status !== "all") {
    conditions.push(eq(costumes.publishStatus, status));
  }
  const searchCond = buildSearchCondition(query);
  if (searchCond) {
    conditions.push(searchCond);
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [rows, groupedCounts] = await Promise.all([
    params.db
      .select()
      .from(costumes)
      .where(whereClause)
      .orderBy(asc(costumes.sortOrder), desc(costumes.createdAt), desc(costumes.id)),
    params.db
      .select({
        status: costumes.publishStatus,
        count: sql<number>`count(*)::int`,
      })
      .from(costumes)
      .groupBy(costumes.publishStatus),
  ]);

  const counts = { all: 0, draft: 0, published: 0, archived: 0 };
  for (const entry of groupedCounts) {
    counts.all += entry.count;
    switch (entry.status) {
      case "draft":
        counts.draft = entry.count;
        break;
      case "published":
        counts.published = entry.count;
        break;
      case "archived":
        counts.archived = entry.count;
        break;
      default: {
        const _exhaustive: never = entry.status;
        void _exhaustive;
      }
    }
  }

  return { items: rows, counts };
}

export async function checkCostumeSlugAvailability(params: {
  db: Database;
  slug: string;
  excludeId?: number;
}): Promise<SlugAvailabilityResult> {
  const normalizedSlug = sanitizeFilterText(params.slug).toLowerCase();
  if (
    !normalizedSlug ||
    normalizedSlug.length > 80 ||
    !COSTUME_SLUG_REGEX.test(normalizedSlug)
  ) {
    return {
      available: false,
      normalizedSlug,
      reason: "INVALID_FORMAT",
    };
  }

  const whereClause =
    params.excludeId !== undefined && isValidInt32Id(params.excludeId)
      ? and(eq(costumes.slug, normalizedSlug), ne(costumes.id, params.excludeId))
      : eq(costumes.slug, normalizedSlug);

  const existing = await params.db
    .select({ id: costumes.id })
    .from(costumes)
    .where(whereClause)
    .limit(1);

  if (existing[0]) {
    return {
      available: false,
      normalizedSlug,
      reason: "CONFLICT",
    };
  }

  return {
    available: true,
    normalizedSlug,
    reason: "AVAILABLE",
  };
}

export async function getAdminCostumeById(params: {
  db: Database;
  id: number;
}): Promise<AdminCostume | null> {
  if (!isValidInt32Id(params.id)) {
    return null;
  }

  const rows = await params.db
    .select()
    .from(costumes)
    .where(eq(costumes.id, params.id))
    .limit(1);

  return rows[0] ?? null;
}

export async function createCostume(params: {
  db: Database;
  input: unknown;
}): Promise<CreateCostumeResult> {
  const parsed = costumeInputSchema.safeParse(params.input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      issues: extractZodFieldIssues(parsed.error),
    };
  }

  try {
    const inserted = await params.db
      .insert(costumes)
      .values({
        slug: parsed.data.slug,
        title: parsed.data.title,
        characterName: parsed.data.characterName,
        ipSeries: parsed.data.ipSeries,
        sizeLabel: parsed.data.sizeLabel,
        baseRentPrice: parsed.data.baseRentPrice,
        depositAmount: parsed.data.depositAmount,
        securityDepositAmount: parsed.data.securityDepositAmount,
        descriptionNotes: parsed.data.descriptionNotes,
        publishStatus: parsed.data.publishStatus,
        sortOrder: parsed.data.sortOrder,
      })
      .returning();

    const row = inserted[0];
    if (!row) {
      throw new Error("Failed to insert costume row");
    }
    return { ok: true, costume: row };
  } catch (err: unknown) {
    if (isPostgresUniqueViolation(err)) {
      return { ok: false, code: "SLUG_CONFLICT" };
    }
    throw err;
  }
}

export async function updateCostume(params: {
  db: Database;
  id: number;
  input: unknown;
}): Promise<CostumeMutationResult> {
  if (!isValidInt32Id(params.id)) {
    return { ok: false, code: "NOT_FOUND" };
  }

  const parsed = costumeInputSchema.safeParse(params.input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      issues: extractZodFieldIssues(parsed.error),
    };
  }

  try {
    const updated = await params.db
      .update(costumes)
      .set({
        slug: parsed.data.slug,
        title: parsed.data.title,
        characterName: parsed.data.characterName,
        ipSeries: parsed.data.ipSeries,
        sizeLabel: parsed.data.sizeLabel,
        baseRentPrice: parsed.data.baseRentPrice,
        depositAmount: parsed.data.depositAmount,
        securityDepositAmount: parsed.data.securityDepositAmount,
        descriptionNotes: parsed.data.descriptionNotes,
        publishStatus: parsed.data.publishStatus,
        sortOrder: parsed.data.sortOrder,
        updatedAt: new Date(),
      })
      .where(eq(costumes.id, params.id))
      .returning();

    const row = updated[0];
    if (!row) {
      return { ok: false, code: "NOT_FOUND" };
    }
    return { ok: true, costume: row };
  } catch (err: unknown) {
    if (isPostgresUniqueViolation(err)) {
      return { ok: false, code: "SLUG_CONFLICT" };
    }
    throw err;
  }
}

export async function deleteCostume(params: {
  db: Database;
  storage: ObjectStorageAdapter;
  id: number;
}): Promise<DeleteCostumeResult> {
  if (!isValidInt32Id(params.id)) {
    return { ok: false, code: "NOT_FOUND" };
  }

  const txResult = await params.db.transaction(async (tx) => {
    const mediaRows = await tx
      .select({ objectKey: costumeMedia.objectKey })
      .from(costumeMedia)
      .where(eq(costumeMedia.costumeId, params.id));

    const linkRows = await tx
      .select({ coverObjectKey: externalVideoLinks.coverObjectKey })
      .from(externalVideoLinks)
      .where(eq(externalVideoLinks.costumeId, params.id));

    const deleted = await tx
      .delete(costumes)
      .where(eq(costumes.id, params.id))
      .returning({ id: costumes.id });

    if (!deleted[0]) {
      return null;
    }

    const candidateKeys = new Set<string>();
    for (const row of mediaRows) {
      if (row.objectKey) {
        candidateKeys.add(row.objectKey);
      }
    }
    for (const row of linkRows) {
      if (row.coverObjectKey) {
        candidateKeys.add(row.coverObjectKey);
      }
    }

    if (candidateKeys.size === 0) {
      return { keysToDelete: [] as string[] };
    }

    const keyList = [...candidateKeys];
    const [remainingMedia, remainingLinks] = await Promise.all([
      tx
        .select({ objectKey: costumeMedia.objectKey })
        .from(costumeMedia)
        .where(inArray(costumeMedia.objectKey, keyList)),
      tx
        .select({ coverObjectKey: externalVideoLinks.coverObjectKey })
        .from(externalVideoLinks)
        .where(inArray(externalVideoLinks.coverObjectKey, keyList)),
    ]);

    const stillReferenced = new Set<string>();
    for (const row of remainingMedia) {
      stillReferenced.add(row.objectKey);
    }
    for (const row of remainingLinks) {
      if (row.coverObjectKey) {
        stillReferenced.add(row.coverObjectKey);
      }
    }

    const keysToDelete = keyList.filter((key) => !stillReferenced.has(key));
    return { keysToDelete };
  });

  if (!txResult) {
    return { ok: false, code: "NOT_FOUND" };
  }

  for (const key of txResult.keysToDelete) {
    await params.storage.deleteObject(key).catch(() => undefined);
  }

  return { ok: true };
}
