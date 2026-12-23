import { NextResponse, type NextRequest } from "next/server";
import {
  costumePublishStatusSchema,
  createCostume,
  listAdminCostumes,
} from "@/domain/costume";
import { requireAdminApi } from "@/lib/admin-auth";
import { mapCostumeMutationError } from "@/lib/costume-http";
import { getRuntime } from "@/lib/runtime";
import { parseJsonBody } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }

  const rawStatus = request.nextUrl.searchParams.get("status");
  const parsedStatus = costumePublishStatusSchema.safeParse(rawStatus);
  const status = parsedStatus.success ? parsedStatus.data : "all";
  const query = request.nextUrl.searchParams.get("q") ?? undefined;

  const runtime = await getRuntime();
  const result = await listAdminCostumes({
    db: runtime.db,
    status,
    query,
  });

  return NextResponse.json(result, { status: 200 });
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
  const result = await createCostume({ db: runtime.db, input: body.data });

  if (!result.ok) {
    return mapCostumeMutationError(result);
  }

  return NextResponse.json({ costume: result.costume }, { status: 201 });
}
