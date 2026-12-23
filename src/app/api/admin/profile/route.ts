import { NextResponse, type NextRequest } from "next/server";
import { getAdminOwnerProfile, updateOwnerProfile } from "@/domain/profile";
import { requireAdminApi } from "@/lib/admin-auth";
import { getRuntime } from "@/lib/runtime";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }
  const runtime = await getRuntime();
  const profile = await getAdminOwnerProfile(runtime.db);
  return NextResponse.json({ profile }, { status: 200 });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "请求体格式无效" }, { status: 400 });
  }

  const runtime = await getRuntime();
  const result = await updateOwnerProfile({ db: runtime.db, input: rawBody });
  if (!result.ok) {
    const firstIssue = Object.values(result.issues)[0] ?? "表单内容校验失败";
    return NextResponse.json(
      { error: firstIssue, issues: result.issues },
      { status: 400 }
    );
  }

  return NextResponse.json({ profile: result.profile }, { status: 200 });
}
