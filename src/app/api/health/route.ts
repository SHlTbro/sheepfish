import { NextResponse } from "next/server";
import { checkDatabaseHealth } from "@/domain/health";
import { getRuntime } from "@/lib/runtime";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  try {
    const runtime = await getRuntime();
    const health = await checkDatabaseHealth(runtime.db);
    if (!health.ok) {
      return NextResponse.json(
        { status: "error", database: health.database },
        { status: 503 }
      );
    }
    return NextResponse.json({ status: "ok", database: health.database }, { status: 200 });
  } catch {
    return NextResponse.json(
      { status: "error", database: "disconnected" },
      { status: 503 }
    );
  }
}
