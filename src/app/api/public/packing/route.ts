import { NextResponse } from "next/server";
import { listPublicPackingSteps } from "@/domain/rules";
import { getRuntime } from "@/lib/runtime";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const runtime = await getRuntime();
  const steps = await listPublicPackingSteps(runtime.db);
  return NextResponse.json({ steps }, { status: 200 });
}
