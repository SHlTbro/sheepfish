import { NextResponse, type NextRequest } from "next/server";
import { getRuntime } from "@/lib/runtime";

export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ key: string[] }> }
): Promise<NextResponse> {
  const { key: segments } = await context.params;
  if (!segments || segments.length === 0) {
    return NextResponse.json({ error: "媒体路径无效" }, { status: 400 });
  }

  const key = segments.join("/");
  const runtime = await getRuntime();
  const stored = await runtime.storage.getObject(key);
  if (!stored) {
    return NextResponse.json({ error: "媒体文件不存在" }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(stored.body), {
    status: 200,
    headers: {
      "content-type": stored.contentType,
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    },
  });
}
