import { NextResponse, type NextRequest } from "next/server";
import { getRuntime } from "@/lib/runtime";

export const dynamic = "force-dynamic";

type ParsedByteRange =
  | { kind: "none" }
  | { kind: "valid"; start: number; end: number }
  | { kind: "unsatisfiable" };

function parseSingleByteRange(rangeHeader: string | null, totalSize: number): ParsedByteRange {
  if (!rangeHeader) {
    return { kind: "none" };
  }
  const trimmed = rangeHeader.trim();
  const match = /^bytes=(\d*)-(\d*)$/i.exec(trimmed);
  if (!match) {
    return { kind: "unsatisfiable" };
  }
  const rawStart = match[1] ?? "";
  const rawEnd = match[2] ?? "";
  if (rawStart === "" && rawEnd === "") {
    return { kind: "unsatisfiable" };
  }
  if (totalSize <= 0) {
    return { kind: "unsatisfiable" };
  }

  if (rawStart === "") {
    const suffixLength = Number.parseInt(rawEnd, 10);
    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) {
      return { kind: "unsatisfiable" };
    }
    const start = Math.max(0, totalSize - suffixLength);
    return { kind: "valid", start, end: totalSize - 1 };
  }

  const start = Number.parseInt(rawStart, 10);
  if (!Number.isSafeInteger(start) || start < 0 || start >= totalSize) {
    return { kind: "unsatisfiable" };
  }

  if (rawEnd === "") {
    return { kind: "valid", start, end: totalSize - 1 };
  }

  const parsedEnd = Number.parseInt(rawEnd, 10);
  if (!Number.isSafeInteger(parsedEnd) || parsedEnd < start) {
    return { kind: "unsatisfiable" };
  }
  const end = Math.min(parsedEnd, totalSize - 1);
  return { kind: "valid", start, end };
}

export async function GET(
  request: NextRequest,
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

  const totalSize = stored.body.byteLength;
  const parsedRange = parseSingleByteRange(request.headers.get("range"), totalSize);

  if (parsedRange.kind === "unsatisfiable") {
    return new NextResponse(null, {
      status: 416,
      headers: {
        "accept-ranges": "bytes",
        "content-range": `bytes */${totalSize}`,
        "x-content-type-options": "nosniff",
      },
    });
  }

  if (parsedRange.kind === "valid") {
    const slice = stored.body.subarray(parsedRange.start, parsedRange.end + 1);
    return new NextResponse(new Uint8Array(slice), {
      status: 206,
      headers: {
        "content-type": stored.contentType,
        "content-length": String(slice.byteLength),
        "content-range": `bytes ${parsedRange.start}-${parsedRange.end}/${totalSize}`,
        "accept-ranges": "bytes",
        "cache-control": "public, max-age=31536000, immutable",
        "x-content-type-options": "nosniff",
      },
    });
  }

  return new NextResponse(new Uint8Array(stored.body), {
    status: 200,
    headers: {
      "content-type": stored.contentType,
      "content-length": String(totalSize),
      "accept-ranges": "bytes",
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    },
  });
}
