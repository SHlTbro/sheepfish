import { NextResponse, type NextRequest } from "next/server";
import { deleteCostumeMedia } from "@/domain/costume-media";
import { requireAdminApi } from "@/lib/admin-auth";
import { parsePositiveIntId } from "@/lib/costume-shared";
import { getRuntime } from "@/lib/runtime";

export const dynamic = "force-dynamic";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string; mediaId: string }> }
): Promise<NextResponse> {
  const auth = await requireAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }

  const { id: rawId, mediaId: rawMediaId } = await context.params;
  const costumeId = parsePositiveIntId(rawId);
  const mediaId = parsePositiveIntId(rawMediaId);
  if (costumeId === null || mediaId === null) {
    return NextResponse.json({ error: "未找到该媒体项" }, { status: 404 });
  }

  const runtime = await getRuntime();
  const result = await deleteCostumeMedia({
    db: runtime.db,
    storage: runtime.storage,
    costumeId,
    mediaId,
  });

  if (!result.ok) {
    return NextResponse.json({ error: "未找到该媒体项" }, { status: 404 });
  }

  return NextResponse.json({ ok: true, id: result.id }, { status: 200 });
}
