import { NextResponse, type NextRequest } from "next/server";
import {
  deleteCostume,
  getAdminCostumeById,
  updateCostume,
} from "@/domain/costume";
import { requireAdminApi } from "@/lib/admin-auth";
import { parsePositiveIntId } from "@/lib/costume-shared";
import { getRuntime } from "@/lib/runtime";
import { parseJsonBody } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const auth = await requireAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }

  const { id: rawId } = await context.params;
  const id = parsePositiveIntId(rawId);
  if (id === null) {
    return NextResponse.json({ error: "未找到该服装套组" }, { status: 404 });
  }

  const runtime = await getRuntime();
  const costume = await getAdminCostumeById({ db: runtime.db, id });
  if (!costume) {
    return NextResponse.json({ error: "未找到该服装套组" }, { status: 404 });
  }

  return NextResponse.json({ costume }, { status: 200 });
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const auth = await requireAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }

  const { id: rawId } = await context.params;
  const id = parsePositiveIntId(rawId);
  if (id === null) {
    return NextResponse.json({ error: "未找到该服装套组" }, { status: 404 });
  }

  const body = await parseJsonBody(request);
  if (!body.ok) {
    return body.response;
  }

  const runtime = await getRuntime();
  const result = await updateCostume({ db: runtime.db, id, input: body.data });

  if (!result.ok) {
    switch (result.code) {
      case "VALIDATION_ERROR": {
        const firstIssue = Object.values(result.issues)[0] ?? "表单内容校验失败";
        return NextResponse.json(
          { error: firstIssue, code: result.code, issues: result.issues },
          { status: 400 }
        );
      }
      case "SLUG_CONFLICT":
        return NextResponse.json(
          {
            error: "该 URL 标识（slug）已被其他服装占用，请更换后再保存",
            code: result.code,
            issues: { slug: "该 URL 标识已被占用，请更换" },
          },
          { status: 409 }
        );
      case "NOT_FOUND":
        return NextResponse.json({ error: "未找到该服装套组" }, { status: 404 });
      default: {
        const _exhaustive: never = result;
        return _exhaustive;
      }
    }
  }

  return NextResponse.json({ costume: result.costume }, { status: 200 });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const auth = await requireAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }

  const { id: rawId } = await context.params;
  const id = parsePositiveIntId(rawId);
  if (id === null) {
    return NextResponse.json({ error: "未找到该服装套组" }, { status: 404 });
  }

  const runtime = await getRuntime();
  const result = await deleteCostume({ db: runtime.db, id });
  if (!result.ok) {
    return NextResponse.json({ error: "未找到该服装套组" }, { status: 404 });
  }

  return NextResponse.json({ ok: true }, { status: 200 });
}
