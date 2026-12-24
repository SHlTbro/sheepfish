import { NextResponse, type NextRequest } from "next/server";
import {
  deleteScheduleBlock,
  getAdminScheduleBlockById,
  updateScheduleBlock,
} from "@/domain/schedule";
import { requireAdminApi } from "@/lib/admin-auth";
import { mapScheduleMutationError } from "@/lib/schedule-http";
import { getRuntime } from "@/lib/runtime";
import { parseJsonBody, parsePositiveIntId } from "@/lib/validation";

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
    return NextResponse.json({ error: "无效的排期编号" }, { status: 400 });
  }

  const runtime = await getRuntime();
  const block = await getAdminScheduleBlockById({ db: runtime.db, id });
  if (!block) {
    return NextResponse.json({ error: "未找到该排期记录" }, { status: 404 });
  }

  return NextResponse.json({ block }, { status: 200 });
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
    return NextResponse.json({ error: "无效的排期编号" }, { status: 400 });
  }

  const body = await parseJsonBody(request);
  if (!body.ok) {
    return body.response;
  }

  const runtime = await getRuntime();
  const result = await updateScheduleBlock({
    db: runtime.db,
    id,
    input: body.data,
  });

  if (!result.ok) {
    return mapScheduleMutationError(result);
  }

  return NextResponse.json({ block: result.block }, { status: 200 });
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
    return NextResponse.json({ error: "无效的排期编号" }, { status: 400 });
  }

  const runtime = await getRuntime();
  const result = await deleteScheduleBlock({ db: runtime.db, id });
  if (!result.ok) {
    return NextResponse.json({ error: "未找到该排期记录" }, { status: 404 });
  }

  return NextResponse.json({ deleted: true }, { status: 200 });
}
