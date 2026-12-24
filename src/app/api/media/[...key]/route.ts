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
  if (!/^bytes=/i.test(trimmed)) {
    return { kind: "none" };
  }
  if (trimmed.includes(",")) {
    return { kind: "none" };
  }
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

  const totalBig = BigInt(totalSize);

  if (rawStart === "") {
    const suffixLength = BigInt(rawEnd);
    if (suffixLength <= BigInt(0)) {
      return { kind: "unsatisfiable" };
    }
    const clampedSuffix = suffixLength > totalBig ? totalBig : suffixLength;
    const start = Number(totalBig - clampedSuffix);
    return { kind: "valid", start, end: totalSize - 1 };
  }

  const startBig = BigInt(rawStart);
  if (startBig >= totalBig) {
    return { kind: "unsatisfiable" };
  }
  const start = Number(startBig);

  if (rawEnd === "") {
    return { kind: "valid", start, end: totalSize - 1 };
  }

  const endBig = BigInt(rawEnd);
  if (endBig < startBig) {
    return { kind: "unsatisfiable" };
  }
  const clampedEnd = endBig >= totalBig ? totalSize - 1 : Number(endBig);
  return { kind: "valid", start, end: clampedEnd };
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
  const rangeHeader = request.headers.get("range");

  const meta = await runtime.storage.headObject(key);
  if (!meta) {
    return NextResponse.json({ error: "媒体文件不存在" }, { status: 404 });
  }

  const totalSize = meta.sizeBytes;
  const parsedRange = parseSingleByteRange(rangeHeader, totalSize);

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

  const baseHeaders = {
    "content-type": meta.contentType,
    "accept-ranges": "bytes",
    "cache-control": "public, max-age=31536000, immutable",
    "x-content-type-options": "nosniff",
  };

  if (parsedRange.kind === "valid") {
    const ranged = await runtime.storage.getObject(key, {
      range: { start: parsedRange.start, end: parsedRange.end },
    });
    if (!ranged) {
      return NextResponse.json({ error: "媒体文件不存在" }, { status: 404 });
    }
    return new NextResponse(new Uint8Array(ranged.body), {
      status: 206,
      headers: {
        ...baseHeaders,
        "content-length": String(ranged.body.byteLength),
        "content-range": `bytes ${parsedRange.start}-${parsedRange.end}/${totalSize}`,
      },
    });
  }

  const stored = await runtime.storage.getObject(key);
  if (!stored) {
    return NextResponse.json({ error: "媒体文件不存在" }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(stored.body), {
    status: 200,
    headers: {
      ...baseHeaders,
      "content-length": String(stored.body.byteLength),
    },
  });
}
