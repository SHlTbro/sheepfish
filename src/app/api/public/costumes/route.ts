import { NextResponse, type NextRequest } from "next/server";
import { listPublicCostumes } from "@/domain/costume";
import { getRuntime } from "@/lib/runtime";

export const dynamic = "force-dynamic";

function parseOptionalInt(value: string | null): number | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!/^-?\d+$/.test(trimmed)) return undefined;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) ? parsed : undefined;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const runtime = await getRuntime();
  const { searchParams } = request.nextUrl;

  const result = await listPublicCostumes({
    db: runtime.db,
    query: searchParams.get("q") ?? undefined,
    ipSeries: searchParams.get("ip") ?? undefined,
    sizeLabel: searchParams.get("size") ?? undefined,
    availableSoonOnly: (searchParams.get("available") ?? "").trim() === "soon",
    page: parseOptionalInt(searchParams.get("page")),
    pageSize: parseOptionalInt(searchParams.get("pageSize")),
  });

  return NextResponse.json(result, {
    status: 200,
    headers: { "cache-control": "no-store" },
  });
}
