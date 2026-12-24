import { NextResponse, type NextRequest } from "next/server";
import {
  deleteCostume,
  getAdminCostumeById,
  updateCostume,
} from "@/domain/costume";
import { requireAdminApi } from "@/lib/admin-auth";
import { mapCostumeMutationError } from "@/lib/costume-http";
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
    return mapCostumeMutationError(result);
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
  const result = await deleteCostume({
    db: runtime.db,
    storage: runtime.storage,
    id,
  });
  if (!result.ok) {
    return NextResponse.json({ error: "未找到该服装套组" }, { status: 404 });
  }

  return NextResponse.json({ ok: true }, { status: 200 });
}
