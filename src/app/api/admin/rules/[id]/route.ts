import { NextResponse, type NextRequest } from "next/server";
import { deleteRuleSection, updateRuleSection } from "@/domain/rules";
import { requireAdminApi } from "@/lib/admin-auth";
import { getRuntime } from "@/lib/runtime";
import { parseJsonBody, parsePositiveIntId } from "@/lib/validation";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PUT(
  request: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  const auth = await requireAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }

  const { id: rawId } = await context.params;
  const id = parsePositiveIntId(rawId);
  if (id === null) {
    return NextResponse.json(
      { error: "规则编号无效", issues: { id: "规则编号无效" } },
      { status: 400 }
    );
  }

  const body = await parseJsonBody(request);
  if (!body.ok) {
    return body.response;
  }

  const runtime = await getRuntime();
  const result = await updateRuleSection({ db: runtime.db, id, input: body.data });
  if (!result.ok) {
    switch (result.code) {
      case "VALIDATION_ERROR": {
        const firstIssue = Object.values(result.issues)[0] ?? "规则内容校验失败";
        return NextResponse.json(
          { error: firstIssue, issues: result.issues },
          { status: 400 }
        );
      }
      case "NOT_FOUND":
        return NextResponse.json({ error: "未找到对应的规则卡片" }, { status: 404 });
      default: {
        const _exhaustive: never = result;
        return _exhaustive;
      }
    }
  }

  return NextResponse.json({ rule: result.rule }, { status: 200 });
}

export async function DELETE(
  request: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  const auth = await requireAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }

  const { id: rawId } = await context.params;
  const id = parsePositiveIntId(rawId);
  if (id === null) {
    return NextResponse.json({ error: "规则编号无效" }, { status: 400 });
  }

  const runtime = await getRuntime();
  const result = await deleteRuleSection({ db: runtime.db, id });
  if (!result.ok) {
    return NextResponse.json({ error: "未找到对应的规则卡片" }, { status: 404 });
  }

  return NextResponse.json({ ok: true, id: result.id }, { status: 200 });
}
