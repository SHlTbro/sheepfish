import {
  listAdminCostumeOptions,
  listAdminScheduleBlocks,
} from "@/domain/schedule";
import {
  occupancyTypeSchema,
  rentalStatusSchema,
  type OccupancyType,
  type RentalStatus,
} from "@/domain/schedule-shared";
import { requireAdminPage } from "@/lib/admin-auth";
import {
  getShanghaiCurrentMonth,
  getShanghaiToday,
  parseCalendarMonth,
} from "@/lib/calendar-date";
import { getRuntime } from "@/lib/runtime";
import { parsePositiveIntId } from "@/lib/validation";
import { ScheduleManager } from "@/components/admin/ScheduleManager";

export const dynamic = "force-dynamic";

type RawSearchParams = Record<string, string | string[] | undefined>;

function readParam(params: RawSearchParams, key: string): string {
  const value = params[key];
  if (typeof value === "string") return value;
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  return "";
}

export default async function AdminSchedulePage(props: {
  searchParams: Promise<RawSearchParams>;
}) {
  await requireAdminPage();
  const [runtime, rawParams] = await Promise.all([getRuntime(), props.searchParams]);

  const rawCostumeId = readParam(rawParams, "costumeId").trim();
  const parsedCostumeId = parsePositiveIntId(rawCostumeId);

  const rawMonth = readParam(rawParams, "month").trim();
  const parsedMonth = rawMonth ? parseCalendarMonth(rawMonth) : null;

  const parsedStatus = rentalStatusSchema.safeParse(readParam(rawParams, "status").trim());
  const status: "all" | RentalStatus = parsedStatus.success ? parsedStatus.data : "all";

  const parsedOccupancy = occupancyTypeSchema.safeParse(
    readParam(rawParams, "occupancyType").trim()
  );
  const occupancyType: "all" | OccupancyType = parsedOccupancy.success
    ? parsedOccupancy.data
    : "all";

  const [costumes, scheduleResult] = await Promise.all([
    listAdminCostumeOptions(runtime.db),
    listAdminScheduleBlocks({
      db: runtime.db,
      costumeId: parsedCostumeId ?? undefined,
      month: parsedMonth ?? undefined,
      rentalStatus: status,
      occupancyType,
    }),
  ]);

  const today = getShanghaiToday();
  const currentMonth = getShanghaiCurrentMonth();

  return (
    <ScheduleManager
      costumes={costumes}
      initialBlocks={scheduleResult.items}
      initialCounts={scheduleResult.counts}
      initialFilters={{
        costumeId: parsedCostumeId !== null ? String(parsedCostumeId) : "",
        month: parsedMonth ?? "",
        status,
        occupancyType,
      }}
      today={today}
      currentMonth={currentMonth}
    />
  );
}
