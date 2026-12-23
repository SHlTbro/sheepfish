import { NextResponse, type NextRequest } from "next/server";
import { createRuleSection, listAdminRuleSections } from "@/domain/rules";
import { requireAdminApi } from "@/lib/admin-auth";
import { getRuntime } from "@/lib/runtime";
import { parseJsonBody } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }

  const runtime = await getRuntime();
  const rules = await listAdminRuleSections(runtime.db);
  return NextResponse.json({ rules }, { status: 200 });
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
  const result = await createRuleSection({ db: runtime.db, input: body.data });
  if (!result.ok) {
    const firstIssue = Object.values(result.issues)[0] ?? "规则内容校验失败";
    return NextResponse.json(
      { error: firstIssue, issues: result.issues },
      { status: 400 }
    );
  }

  return NextResponse.json({ rule: result.rule }, { status: 201 });
}
