import { NextResponse, type NextRequest } from "next/server";
import { createPackingStep, listAdminPackingSteps } from "@/domain/rules";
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
  const steps = await listAdminPackingSteps(runtime.db);
  return NextResponse.json({ steps }, { status: 200 });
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
  const result = await createPackingStep({ db: runtime.db, input: body.data });
  if (!result.ok) {
    const firstIssue = Object.values(result.issues)[0] ?? "打包步骤内容校验失败";
    return NextResponse.json(
      { error: firstIssue, issues: result.issues },
      { status: 400 }
    );
  }

  return NextResponse.json({ step: result.step }, { status: 201 });
}
