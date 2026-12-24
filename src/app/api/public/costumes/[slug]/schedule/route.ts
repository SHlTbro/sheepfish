import { NextResponse, type NextRequest } from "next/server";
import { getPublicCostumeSchedule } from "@/domain/schedule";
import { parseCalendarMonth } from "@/lib/calendar-date";
import { getRuntime } from "@/lib/runtime";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
): Promise<NextResponse> {
  const { slug } = await context.params;
  const rawMonth = request.nextUrl.searchParams.get("month");

  let month: string | undefined;
  if (rawMonth !== null && rawMonth.trim().length > 0) {
    const parsedMonth = parseCalendarMonth(rawMonth);
    if (!parsedMonth) {
      return NextResponse.json(
        { error: "月份格式无效，请使用 YYYY-MM（例如 2026-05）" },
        { status: 400, headers: { "cache-control": "no-store" } }
      );
    }
    month = parsedMonth;
  }

  const runtime = await getRuntime();
  const schedule = await getPublicCostumeSchedule({
    db: runtime.db,
    slug,
    month,
  });

  if (!schedule) {
    return NextResponse.json(
      { error: "未找到该服装套组" },
      { status: 404, headers: { "cache-control": "no-store" } }
    );
  }

  return NextResponse.json(schedule, {
    status: 200,
    headers: { "cache-control": "no-store" },
  });
}
