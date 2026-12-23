import { NextResponse } from "next/server";
import { getPublicOwnerProfile } from "@/domain/profile";
import { getRuntime } from "@/lib/runtime";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const runtime = await getRuntime();
  const profile = await getPublicOwnerProfile(runtime.db);
  return NextResponse.json(profile, { status: 200 });
}
