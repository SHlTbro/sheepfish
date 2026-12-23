import { NextResponse, type NextRequest } from "next/server";
import { deletePackingStep, updatePackingStep } from "@/domain/rules";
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
      { error: "步骤编号无效", issues: { id: "步骤编号无效" } },
      { status: 400 }
    );
  }

  const body = await parseJsonBody(request);
  if (!body.ok) {
    return body.response;
  }

  const runtime = await getRuntime();
  const result = await updatePackingStep({
    db: runtime.db,
    storage: runtime.storage,
    id,
    input: body.data,
  });
  if (!result.ok) {
    switch (result.code) {
      case "VALIDATION_ERROR": {
        const firstIssue = Object.values(result.issues)[0] ?? "打包步骤内容校验失败";
        return NextResponse.json(
          { error: firstIssue, issues: result.issues },
          { status: 400 }
        );
      }
      case "NOT_FOUND":
        return NextResponse.json({ error: "未找到对应的打包步骤" }, { status: 404 });
      default: {
        const _exhaustive: never = result;
        return _exhaustive;
      }
    }
  }

  return NextResponse.json({ step: result.step }, { status: 200 });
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
    return NextResponse.json({ error: "步骤编号无效" }, { status: 400 });
  }

  const runtime = await getRuntime();
  const result = await deletePackingStep({
    db: runtime.db,
    storage: runtime.storage,
    id,
  });
  if (!result.ok) {
    return NextResponse.json({ error: "未找到对应的打包步骤" }, { status: 404 });
  }

  return NextResponse.json({ ok: true, id: result.id }, { status: 200 });
}
