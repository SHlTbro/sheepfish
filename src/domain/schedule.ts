import { and, asc, desc, eq, gte, lte, ne, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db";
import {
  costumes,
  scheduleBlocks,
  type OccupancyType,
  type RentalStatus,
} from "@/db/schema";
import {
  formatScheduleConflictMessage,
  occupancyTypeSchema,
  rentalStatusSchema,
  type AdminCostumeOption,
  type AdminScheduleBlock,
  type AdminScheduleCounts,
  type AdminScheduleListResult,
  type PublicCostumeScheduleResponse,
  type PublicOccupiedSpan,
  type ScheduleConflictDetail,
} from "@/domain/schedule-shared";
import {
  getMonthBounds,
  getShanghaiToday,
  isCalendarDate,
  parseCalendarMonth,
} from "@/lib/calendar-date";
import { COSTUME_SLUG_REGEX, isValidInt32Id } from "@/lib/costume-shared";
import { extractZodFieldIssues, noNulString } from "@/lib/validation";

export const scheduleBlockInputSchema = z
  .object({
    costumeId: z
      .number({ invalid_type_error: "请选择有效的服装套组" })
      .int("请选择有效的服装套组")
      .min(1, "请选择有效的服装套组")
      .max(2_147_483_647, "请选择有效的服装套组"),
    startDate: noNulString()
      .trim()
      .refine((value) => isCalendarDate(value), "请填写合法的开始日期（YYYY-MM-DD）"),
    endDate: noNulString()
      .trim()
      .refine((value) => isCalendarDate(value), "请填写合法的结束日期（YYYY-MM-DD）"),
    occupancyType: occupancyTypeSchema,
    renterLabel: noNulString()
      .trim()
      .max(120, "租客标识或事由不能超过 120 字")
      .default(""),
    rentalStatus: rentalStatusSchema.default("deposit_paid"),
    notes: noNulString()
      .max(2000, "备注不能超过 2000 字")
      .nullish()
      .transform((value) => {
        if (value === undefined || value === null) return null;
        const normalized = value.replace(/\r\n/g, "\n").trim();
        return normalized.length > 0 ? normalized : null;
      }),
  })
  .superRefine((data, ctx) => {
    if (data.startDate > data.endDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endDate"],
        message: "结束日期不能早于开始日期",
      });
    }
    if (data.occupancyType === "rental" && data.renterLabel.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["renterLabel"],
        message: "租客出租时必须填写租客标识（昵称/QQ/微信）",
      });
    }
  });

export type ScheduleBlockInput = z.input<typeof scheduleBlockInputSchema>;

export type ScheduleMutationResult =
  | { ok: true; block: AdminScheduleBlock }
  | { ok: false; code: "VALIDATION_ERROR"; issues: Record<string, string> }
  | { ok: false; code: "COSTUME_NOT_FOUND" }
  | { ok: false; code: "NOT_FOUND" }
  | {
      ok: false;
      code: "OVERLAP_CONFLICT";
      conflict?: ScheduleConflictDetail;
      message: string;
    };

export type DeleteScheduleResult =
  | { ok: true }
  | { ok: false; code: "NOT_FOUND" };

export interface UpcomingCostumeScheduleSummary {
  upcomingCount: number;
  nextBlock: {
    startDate: string;
    endDate: string;
    occupancyType: OccupancyType;
    rentalStatus: RentalStatus;
  } | null;
}

function getPostgresErrorCode(err: unknown): string | null {
  if (typeof err !== "object" || err === null) {
    return null;
  }
  if ("code" in err && typeof err.code === "string") {
    return err.code;
  }
  if ("cause" in err && typeof err.cause === "object" && err.cause !== null) {
    if ("code" in err.cause && typeof err.cause.code === "string") {
      return err.cause.code;
    }
  }
  return null;
}

function emptyCounts(): AdminScheduleCounts {
  return {
    all: 0,
    deposit_paid: 0,
    security_paid: 0,
    shipped: 0,
    returned_inspecting: 0,
    completed: 0,
    issue_pending: 0,
  };
}

function mapJoinedRow(row: {
  id: number;
  costumeId: number;
  costumeSlug: string;
  costumeTitle: string;
  characterName: string;
  sizeLabel: string;
  publishStatus: "draft" | "published" | "archived";
  startDate: string;
  endDate: string;
  occupancyType: OccupancyType;
  renterLabel: string;
  rentalStatus: RentalStatus;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}): AdminScheduleBlock {
  return {
    id: row.id,
    costumeId: row.costumeId,
    costumeSlug: row.costumeSlug,
    costumeTitle: row.costumeTitle,
    characterName: row.characterName,
    sizeLabel: row.sizeLabel,
    publishStatus: row.publishStatus,
    startDate: row.startDate,
    endDate: row.endDate,
    occupancyType: row.occupancyType,
    renterLabel: row.renterLabel,
    rentalStatus: row.rentalStatus,
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function findOverlappingBlock(params: {
  db: Database;
  costumeId: number;
  startDate: string;
  endDate: string;
  excludeId?: number;
}): Promise<ScheduleConflictDetail | undefined> {
  const conditions: SQL[] = [
    eq(scheduleBlocks.costumeId, params.costumeId),
    lte(scheduleBlocks.startDate, params.endDate),
    gte(scheduleBlocks.endDate, params.startDate),
  ];
  if (params.excludeId !== undefined) {
    conditions.push(ne(scheduleBlocks.id, params.excludeId));
  }

  const rows = await params.db
    .select({
      id: scheduleBlocks.id,
      startDate: scheduleBlocks.startDate,
      endDate: scheduleBlocks.endDate,
      occupancyType: scheduleBlocks.occupancyType,
      renterLabel: scheduleBlocks.renterLabel,
      rentalStatus: scheduleBlocks.rentalStatus,
    })
    .from(scheduleBlocks)
    .where(and(...conditions))
    .orderBy(asc(scheduleBlocks.startDate), asc(scheduleBlocks.id))
    .limit(1);

  return rows[0];
}

export async function getPublicCostumeSchedule(params: {
  db: Database;
  slug: string;
  month?: string;
}): Promise<PublicCostumeScheduleResponse | null> {
  const slug = params.slug.replace(/\0/g, "").trim().toLowerCase();
  if (!slug || !COSTUME_SLUG_REGEX.test(slug)) {
    return null;
  }

  const costumeRows = await params.db
    .select({ id: costumes.id })
    .from(costumes)
    .where(and(eq(costumes.slug, slug), eq(costumes.publishStatus, "published")))
    .limit(1);

  const costume = costumeRows[0];
  if (!costume) {
    return null;
  }

  const conditions: SQL[] = [eq(scheduleBlocks.costumeId, costume.id)];
  if (params.month !== undefined) {
    const parsedMonth = parseCalendarMonth(params.month);
    if (parsedMonth) {
      const bounds = getMonthBounds(parsedMonth);
      conditions.push(lte(scheduleBlocks.startDate, bounds.lastDay));
      conditions.push(gte(scheduleBlocks.endDate, bounds.firstDay));
    }
  }

  const rows = await params.db
    .select({
      startDate: scheduleBlocks.startDate,
      endDate: scheduleBlocks.endDate,
    })
    .from(scheduleBlocks)
    .where(and(...conditions))
    .orderBy(asc(scheduleBlocks.startDate), asc(scheduleBlocks.endDate));

  const spans: PublicOccupiedSpan[] = rows.map((row) => ({
    startDate: row.startDate,
    endDate: row.endDate,
  }));

  return { spans };
}

export async function getAdminScheduleBlockById(params: {
  db: Database;
  id: number;
}): Promise<AdminScheduleBlock | null> {
  if (!isValidInt32Id(params.id)) {
    return null;
  }

  const rows = await params.db
    .select({
      id: scheduleBlocks.id,
      costumeId: scheduleBlocks.costumeId,
      costumeSlug: costumes.slug,
      costumeTitle: costumes.title,
      characterName: costumes.characterName,
      sizeLabel: costumes.sizeLabel,
      publishStatus: costumes.publishStatus,
      startDate: scheduleBlocks.startDate,
      endDate: scheduleBlocks.endDate,
      occupancyType: scheduleBlocks.occupancyType,
      renterLabel: scheduleBlocks.renterLabel,
      rentalStatus: scheduleBlocks.rentalStatus,
      notes: scheduleBlocks.notes,
      createdAt: scheduleBlocks.createdAt,
      updatedAt: scheduleBlocks.updatedAt,
    })
    .from(scheduleBlocks)
    .innerJoin(costumes, eq(scheduleBlocks.costumeId, costumes.id))
    .where(eq(scheduleBlocks.id, params.id))
    .limit(1);

  const row = rows[0];
  return row ? mapJoinedRow(row) : null;
}

export async function listAdminScheduleBlocks(params: {
  db: Database;
  costumeId?: number;
  month?: string;
  rentalStatus?: RentalStatus | "all";
  occupancyType?: OccupancyType | "all";
}): Promise<AdminScheduleListResult> {
  const baseConditions: SQL[] = [];

  if (params.costumeId !== undefined && isValidInt32Id(params.costumeId)) {
    baseConditions.push(eq(scheduleBlocks.costumeId, params.costumeId));
  }

  if (params.month) {
    const parsedMonth = parseCalendarMonth(params.month);
    if (parsedMonth) {
      const bounds = getMonthBounds(parsedMonth);
      baseConditions.push(lte(scheduleBlocks.startDate, bounds.lastDay));
      baseConditions.push(gte(scheduleBlocks.endDate, bounds.firstDay));
    }
  }

  if (params.occupancyType && params.occupancyType !== "all") {
    baseConditions.push(eq(scheduleBlocks.occupancyType, params.occupancyType));
  }

  const itemConditions = [...baseConditions];
  if (params.rentalStatus && params.rentalStatus !== "all") {
    itemConditions.push(eq(scheduleBlocks.rentalStatus, params.rentalStatus));
  }

  const baseWhere = baseConditions.length > 0 ? and(...baseConditions) : undefined;
  const itemWhere = itemConditions.length > 0 ? and(...itemConditions) : undefined;

  const [rows, groupedCounts] = await Promise.all([
    params.db
      .select({
        id: scheduleBlocks.id,
        costumeId: scheduleBlocks.costumeId,
        costumeSlug: costumes.slug,
        costumeTitle: costumes.title,
        characterName: costumes.characterName,
        sizeLabel: costumes.sizeLabel,
        publishStatus: costumes.publishStatus,
        startDate: scheduleBlocks.startDate,
        endDate: scheduleBlocks.endDate,
        occupancyType: scheduleBlocks.occupancyType,
        renterLabel: scheduleBlocks.renterLabel,
        rentalStatus: scheduleBlocks.rentalStatus,
        notes: scheduleBlocks.notes,
        createdAt: scheduleBlocks.createdAt,
        updatedAt: scheduleBlocks.updatedAt,
      })
      .from(scheduleBlocks)
      .innerJoin(costumes, eq(scheduleBlocks.costumeId, costumes.id))
      .where(itemWhere)
      .orderBy(asc(scheduleBlocks.startDate), asc(scheduleBlocks.endDate), desc(scheduleBlocks.id)),
    params.db
      .select({
        status: scheduleBlocks.rentalStatus,
        count: sql<number>`count(*)::int`,
      })
      .from(scheduleBlocks)
      .where(baseWhere)
      .groupBy(scheduleBlocks.rentalStatus),
  ]);

  const counts = emptyCounts();
  for (const entry of groupedCounts) {
    counts.all += entry.count;
    switch (entry.status) {
      case "deposit_paid":
        counts.deposit_paid = entry.count;
        break;
      case "security_paid":
        counts.security_paid = entry.count;
        break;
      case "shipped":
        counts.shipped = entry.count;
        break;
      case "returned_inspecting":
        counts.returned_inspecting = entry.count;
        break;
      case "completed":
        counts.completed = entry.count;
        break;
      case "issue_pending":
        counts.issue_pending = entry.count;
        break;
      default: {
        const _exhaustive: never = entry.status;
        void _exhaustive;
      }
    }
  }

  return {
    items: rows.map(mapJoinedRow),
    counts,
  };
}

export async function createScheduleBlock(params: {
  db: Database;
  input: unknown;
}): Promise<ScheduleMutationResult> {
  const parsed = scheduleBlockInputSchema.safeParse(params.input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      issues: extractZodFieldIssues(parsed.error),
    };
  }

  const data = parsed.data;

  const costumeRows = await params.db
    .select({ id: costumes.id })
    .from(costumes)
    .where(eq(costumes.id, data.costumeId))
    .limit(1);
  if (!costumeRows[0]) {
    return { ok: false, code: "COSTUME_NOT_FOUND" };
  }

  const preConflict = await findOverlappingBlock({
    db: params.db,
    costumeId: data.costumeId,
    startDate: data.startDate,
    endDate: data.endDate,
  });
  if (preConflict) {
    return {
      ok: false,
      code: "OVERLAP_CONFLICT",
      conflict: preConflict,
      message: formatScheduleConflictMessage(preConflict),
    };
  }

  try {
    const inserted = await params.db
      .insert(scheduleBlocks)
      .values({
        costumeId: data.costumeId,
        startDate: data.startDate,
        endDate: data.endDate,
        occupancyType: data.occupancyType,
        renterLabel: data.renterLabel,
        rentalStatus: data.rentalStatus,
        notes: data.notes,
      })
      .returning({ id: scheduleBlocks.id });

    const createdId = inserted[0]?.id;
    if (!createdId) {
      throw new Error("Failed to insert schedule block");
    }

    const block = await getAdminScheduleBlockById({ db: params.db, id: createdId });
    if (!block) {
      throw new Error("Inserted schedule block could not be reloaded");
    }
    return { ok: true, block };
  } catch (err: unknown) {
    const pgCode = getPostgresErrorCode(err);
    if (pgCode === "23P01") {
      const conflict = await findOverlappingBlock({
        db: params.db,
        costumeId: data.costumeId,
        startDate: data.startDate,
        endDate: data.endDate,
      });
      return {
        ok: false,
        code: "OVERLAP_CONFLICT",
        conflict,
        message: formatScheduleConflictMessage(conflict),
      };
    }
    if (pgCode === "23503") {
      return { ok: false, code: "COSTUME_NOT_FOUND" };
    }
    if (pgCode === "23514") {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        issues: { endDate: "排期日期或状态不合法" },
      };
    }
    throw err;
  }
}

export async function updateScheduleBlock(params: {
  db: Database;
  id: number;
  input: unknown;
}): Promise<ScheduleMutationResult> {
  if (!isValidInt32Id(params.id)) {
    return { ok: false, code: "NOT_FOUND" };
  }

  const parsed = scheduleBlockInputSchema.safeParse(params.input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      issues: extractZodFieldIssues(parsed.error),
    };
  }

  const data = parsed.data;

  const [existingRows, costumeRows] = await Promise.all([
    params.db
      .select({ id: scheduleBlocks.id })
      .from(scheduleBlocks)
      .where(eq(scheduleBlocks.id, params.id))
      .limit(1),
    params.db
      .select({ id: costumes.id })
      .from(costumes)
      .where(eq(costumes.id, data.costumeId))
      .limit(1),
  ]);

  if (!existingRows[0]) {
    return { ok: false, code: "NOT_FOUND" };
  }
  if (!costumeRows[0]) {
    return { ok: false, code: "COSTUME_NOT_FOUND" };
  }

  const preConflict = await findOverlappingBlock({
    db: params.db,
    costumeId: data.costumeId,
    startDate: data.startDate,
    endDate: data.endDate,
    excludeId: params.id,
  });
  if (preConflict) {
    return {
      ok: false,
      code: "OVERLAP_CONFLICT",
      conflict: preConflict,
      message: formatScheduleConflictMessage(preConflict),
    };
  }

  try {
    const updated = await params.db
      .update(scheduleBlocks)
      .set({
        costumeId: data.costumeId,
        startDate: data.startDate,
        endDate: data.endDate,
        occupancyType: data.occupancyType,
        renterLabel: data.renterLabel,
        rentalStatus: data.rentalStatus,
        notes: data.notes,
        updatedAt: new Date(),
      })
      .where(eq(scheduleBlocks.id, params.id))
      .returning({ id: scheduleBlocks.id });

    if (!updated[0]) {
      return { ok: false, code: "NOT_FOUND" };
    }

    const block = await getAdminScheduleBlockById({ db: params.db, id: params.id });
    if (!block) {
      return { ok: false, code: "NOT_FOUND" };
    }
    return { ok: true, block };
  } catch (err: unknown) {
    const pgCode = getPostgresErrorCode(err);
    if (pgCode === "23P01") {
      const conflict = await findOverlappingBlock({
        db: params.db,
        costumeId: data.costumeId,
        startDate: data.startDate,
        endDate: data.endDate,
        excludeId: params.id,
      });
      return {
        ok: false,
        code: "OVERLAP_CONFLICT",
        conflict,
        message: formatScheduleConflictMessage(conflict),
      };
    }
    if (pgCode === "23503") {
      return { ok: false, code: "COSTUME_NOT_FOUND" };
    }
    if (pgCode === "23514") {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        issues: { endDate: "排期日期或状态不合法" },
      };
    }
    throw err;
  }
}

export async function deleteScheduleBlock(params: {
  db: Database;
  id: number;
}): Promise<DeleteScheduleResult> {
  if (!isValidInt32Id(params.id)) {
    return { ok: false, code: "NOT_FOUND" };
  }

  const deleted = await params.db
    .delete(scheduleBlocks)
    .where(eq(scheduleBlocks.id, params.id))
    .returning({ id: scheduleBlocks.id });

  if (!deleted[0]) {
    return { ok: false, code: "NOT_FOUND" };
  }
  return { ok: true };
}

export async function listAdminCostumeOptions(db: Database): Promise<AdminCostumeOption[]> {
  return db
    .select({
      id: costumes.id,
      slug: costumes.slug,
      title: costumes.title,
      characterName: costumes.characterName,
      sizeLabel: costumes.sizeLabel,
      publishStatus: costumes.publishStatus,
    })
    .from(costumes)
    .orderBy(asc(costumes.sortOrder), desc(costumes.createdAt), desc(costumes.id));
}

export async function getUpcomingScheduleSummaryForCostume(params: {
  db: Database;
  costumeId: number;
}): Promise<UpcomingCostumeScheduleSummary> {
  const today = getShanghaiToday();
  const [countRows, nextRows] = await Promise.all([
    params.db
      .select({ total: sql<number>`count(*)::int` })
      .from(scheduleBlocks)
      .where(
        and(
          eq(scheduleBlocks.costumeId, params.costumeId),
          gte(scheduleBlocks.endDate, today)
        )
      ),
    params.db
      .select({
        startDate: scheduleBlocks.startDate,
        endDate: scheduleBlocks.endDate,
        occupancyType: scheduleBlocks.occupancyType,
        rentalStatus: scheduleBlocks.rentalStatus,
      })
      .from(scheduleBlocks)
      .where(
        and(
          eq(scheduleBlocks.costumeId, params.costumeId),
          gte(scheduleBlocks.endDate, today)
        )
      )
      .orderBy(asc(scheduleBlocks.startDate), asc(scheduleBlocks.endDate))
      .limit(1),
  ]);

  return {
    upcomingCount: countRows[0]?.total ?? 0,
    nextBlock: nextRows[0] ?? null,
  };
}
