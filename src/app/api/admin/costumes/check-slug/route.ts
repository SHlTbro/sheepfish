import { NextResponse, type NextRequest } from "next/server";
import { checkCostumeSlugAvailability } from "@/domain/costume";
import { requireAdminApi } from "@/lib/admin-auth";
import { parsePositiveIntId } from "@/lib/costume-shared";
import { getRuntime } from "@/lib/runtime";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }

  const rawSlug = request.nextUrl.searchParams.get("slug") ?? "";
  const rawExcludeId = request.nextUrl.searchParams.get("excludeId");
  const excludeId = rawExcludeId ? parsePositiveIntId(rawExcludeId) : null;

  const runtime = await getRuntime();
  const result = await checkCostumeSlugAvailability({
    db: runtime.db,
    slug: rawSlug,
    excludeId: excludeId ?? undefined,
  });

  return NextResponse.json(result, { status: 200 });
}
