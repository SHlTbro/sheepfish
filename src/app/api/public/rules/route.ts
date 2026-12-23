import { NextResponse } from "next/server";
import { listPublicRuleSections } from "@/domain/rules";
import { getRuntime } from "@/lib/runtime";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const runtime = await getRuntime();
  const rules = await listPublicRuleSections(runtime.db);
  return NextResponse.json({ rules }, { status: 200 });
}
