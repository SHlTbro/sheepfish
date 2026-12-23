import { NextResponse, type NextRequest } from "next/server";
import { getPublicCostumeBySlug } from "@/domain/costume";
import { getRuntime } from "@/lib/runtime";

export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ slug: string }> }
): Promise<NextResponse> {
  const { slug } = await context.params;
  const runtime = await getRuntime();
  const costume = await getPublicCostumeBySlug({ db: runtime.db, slug });

  if (!costume) {
    return NextResponse.json({ error: "未找到该服装套组" }, { status: 404 });
  }

  return NextResponse.json(
    { costume },
    {
      status: 200,
      headers: { "cache-control": "no-store" },
    }
  );
}
