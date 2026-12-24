import { NextResponse, type NextRequest } from "next/server";
import {
  deleteExternalVideoLink,
  updateExternalVideoLink,
} from "@/domain/costume-media";
import { requireAdminApi } from "@/lib/admin-auth";
import { parsePositiveIntId } from "@/lib/costume-shared";
import { getRuntime } from "@/lib/runtime";
import { parseJsonBody } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string; linkId: string }> }
): Promise<NextResponse> {
  const auth = await requireAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }

  const { id: rawId, linkId: rawLinkId } = await context.params;
  const costumeId = parsePositiveIntId(rawId);
  const linkId = parsePositiveIntId(rawLinkId);
  if (costumeId === null || linkId === null) {
    return NextResponse.json({ error: "未找到该外链卡片" }, { status: 404 });
  }

  const body = await parseJsonBody(request);
  if (!body.ok) {
    return body.response;
  }

  const runtime = await getRuntime();
  const result = await updateExternalVideoLink({
    db: runtime.db,
    storage: runtime.storage,
    costumeId,
    linkId,
    input: body.data,
  });

  if (!result.ok) {
    switch (result.code) {
      case "NOT_FOUND":
        return NextResponse.json({ error: "未找到该外链卡片" }, { status: 404 });
      case "VALIDATION_ERROR": {
        const firstIssue = Object.values(result.issues)[0] ?? "外链信息校验失败";
        return NextResponse.json(
          { error: firstIssue, issues: result.issues },
          { status: 400 }
        );
      }
      default: {
        const _exhaustive: never = result;
        return _exhaustive;
      }
    }
  }

  return NextResponse.json({ link: result.link }, { status: 200 });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string; linkId: string }> }
): Promise<NextResponse> {
  const auth = await requireAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }

  const { id: rawId, linkId: rawLinkId } = await context.params;
  const costumeId = parsePositiveIntId(rawId);
  const linkId = parsePositiveIntId(rawLinkId);
  if (costumeId === null || linkId === null) {
    return NextResponse.json({ error: "未找到该外链卡片" }, { status: 404 });
  }

  const runtime = await getRuntime();
  const result = await deleteExternalVideoLink({
    db: runtime.db,
    storage: runtime.storage,
    costumeId,
    linkId,
  });

  if (!result.ok) {
    return NextResponse.json({ error: "未找到该外链卡片" }, { status: 404 });
  }

  return NextResponse.json({ ok: true, id: result.id }, { status: 200 });
}
