import { NextResponse, type NextRequest } from "next/server";
import {
  createScheduleBlock,
  listAdminScheduleBlocks,
} from "@/domain/schedule";
import {
  occupancyTypeSchema,
  rentalStatusSchema,
} from "@/domain/schedule-shared";
import { requireAdminApi } from "@/lib/admin-auth";
import { parseCalendarMonth } from "@/lib/calendar-date";
import { mapScheduleMutationError } from "@/lib/schedule-http";
import { getRuntime } from "@/lib/runtime";
import { parseJsonBody, parsePositiveIntId } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }

  const { searchParams } = request.nextUrl;

  const rawCostumeId = searchParams.get("costumeId");
  let costumeId: number | undefined;
  if (rawCostumeId && rawCostumeId.trim().length > 0) {
    const parsedId = parsePositiveIntId(rawCostumeId.trim());
    if (parsedId === null) {
      return NextResponse.json({ error: "服装编号无效" }, { status: 400 });
    }
    costumeId = parsedId;
  }

  const rawMonth = searchParams.get("month");
  let month: string | undefined;
  if (rawMonth && rawMonth.trim().length > 0) {
    const parsedMonth = parseCalendarMonth(rawMonth);
    if (!parsedMonth) {
      return NextResponse.json(
        { error: "月份格式无效，请使用 YYYY-MM" },
        { status: 400 }
      );
    }
    month = parsedMonth;
  }

  const rawStatus = searchParams.get("status");
  const parsedStatus = rentalStatusSchema.safeParse(rawStatus);
  const rentalStatus = parsedStatus.success ? parsedStatus.data : "all";

  const rawOccupancy = searchParams.get("occupancyType");
  const parsedOccupancy = occupancyTypeSchema.safeParse(rawOccupancy);
  const occupancyType = parsedOccupancy.success ? parsedOccupancy.data : "all";

  const runtime = await getRuntime();
  const result = await listAdminScheduleBlocks({
    db: runtime.db,
    costumeId,
    month,
    rentalStatus,
    occupancyType,
  });

  return NextResponse.json(result, {
    status: 200,
    headers: { "cache-control": "no-store" },
  });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }

  const body = await parseJsonBody(request);
  if (!body.ok) {
    return body.response;
  }

  const runtime = await getRuntime();
  const result = await createScheduleBlock({ db: runtime.db, input: body.data });

  if (!result.ok) {
    return mapScheduleMutationError(result);
  }

  return NextResponse.json({ block: result.block }, { status: 201 });
}
