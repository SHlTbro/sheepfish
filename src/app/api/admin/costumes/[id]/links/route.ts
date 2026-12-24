import { NextResponse, type NextRequest } from "next/server";
import {
  createExternalVideoLink,
  listAdminExternalVideoLinks,
  MAX_EXTERNAL_LINKS_PER_COSTUME,
} from "@/domain/costume-media";
import { getAdminCostumeById } from "@/domain/costume";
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
  const costumeId = parsePositiveIntId(rawId);
  if (costumeId === null) {
    return NextResponse.json({ error: "未找到该服装套组" }, { status: 404 });
  }

  const runtime = await getRuntime();
  const costume = await getAdminCostumeById({ db: runtime.db, id: costumeId });
  if (!costume) {
    return NextResponse.json({ error: "未找到该服装套组" }, { status: 404 });
  }

  const links = await listAdminExternalVideoLinks({
    db: runtime.db,
    costumeId,
    scope: "costume_showcase",
  });
  return NextResponse.json({ links }, { status: 200 });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const auth = await requireAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }

  const { id: rawId } = await context.params;
  const costumeId = parsePositiveIntId(rawId);
  if (costumeId === null) {
    return NextResponse.json({ error: "未找到该服装套组" }, { status: 404 });
  }

  const body = await parseJsonBody(request);
  if (!body.ok) {
    return body.response;
  }

  const runtime = await getRuntime();
  const result = await createExternalVideoLink({
    db: runtime.db,
    costumeId,
    scope: "costume_showcase",
    input: body.data,
  });

  if (!result.ok) {
    switch (result.code) {
      case "COSTUME_NOT_FOUND":
        return NextResponse.json({ error: "未找到该服装套组" }, { status: 404 });
      case "LIMIT_EXCEEDED":
        return NextResponse.json(
          { error: `单套服装最多添加 ${MAX_EXTERNAL_LINKS_PER_COSTUME} 条外链视频卡片` },
          { status: 400 }
        );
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

  return NextResponse.json({ link: result.link }, { status: 201 });
}
