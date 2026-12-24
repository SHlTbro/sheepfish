import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  costumeExists,
  deleteUnreferencedLinkCover,
  uploadExternalVideoLinkCover,
} from "@/domain/costume-media";
import { MAX_IMAGE_BYTES, MAX_IMAGE_MB } from "@/domain/media";
import { requireAdminApi } from "@/lib/admin-auth";
import { parsePositiveIntId } from "@/lib/costume-shared";
import { getRuntime } from "@/lib/runtime";
import { parseJsonBody } from "@/lib/validation";

export const dynamic = "force-dynamic";

const MULTIPART_OVERHEAD_BYTES = 1024 * 1024;

const deleteCoverBodySchema = z.object({
  objectKey: z.string().trim().min(1).max(255),
});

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

  const rawContentLength = request.headers.get("content-length");
  if (rawContentLength) {
    const contentLength = Number.parseInt(rawContentLength, 10);
    if (
      Number.isFinite(contentLength) &&
      contentLength > MAX_IMAGE_BYTES + MULTIPART_OVERHEAD_BYTES
    ) {
      return NextResponse.json(
        { error: `封面图不能超过 ${MAX_IMAGE_MB}MB，请压缩后重试` },
        { status: 413 }
      );
    }
  }

  const runtime = await getRuntime();
  if (!(await costumeExists({ db: runtime.db, costumeId }))) {
    return NextResponse.json({ error: "未找到该服装套组" }, { status: 404 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "请使用表单上传封面图" }, { status: 400 });
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "请选择要上传的封面图" }, { status: 400 });
  }
  if (file.size === 0) {
    return NextResponse.json({ error: "上传文件为空" }, { status: 400 });
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return NextResponse.json(
      { error: `封面图不能超过 ${MAX_IMAGE_MB}MB，请压缩后重试` },
      { status: 413 }
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const result = await uploadExternalVideoLinkCover({
    db: runtime.db,
    storage: runtime.storage,
    costumeId,
    buffer,
  });

  if (!result.ok) {
    switch (result.code) {
      case "COSTUME_NOT_FOUND":
        return NextResponse.json({ error: "未找到该服装套组" }, { status: 404 });
      case "EMPTY_FILE":
        return NextResponse.json({ error: "上传文件为空" }, { status: 400 });
      case "FILE_TOO_LARGE":
        return NextResponse.json(
          { error: `封面图不能超过 ${MAX_IMAGE_MB}MB，请压缩后重试` },
          { status: 413 }
        );
      case "INVALID_IMAGE_TYPE":
        return NextResponse.json(
          { error: "仅支持 JPG、PNG、WebP、GIF 或 AVIF 格式的真实图片" },
          { status: 400 }
        );
      default: {
        const _exhaustive: never = result;
        return _exhaustive;
      }
    }
  }

  return NextResponse.json(
    { url: result.publicUrl, objectKey: result.key },
    { status: 200 }
  );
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
  const costumeId = parsePositiveIntId(rawId);
  if (costumeId === null) {
    return NextResponse.json({ error: "未找到该服装套组" }, { status: 404 });
  }

  const body = await parseJsonBody(request);
  if (!body.ok) {
    return body.response;
  }

  const parsed = deleteCoverBodySchema.safeParse(body.data);
  if (!parsed.success) {
    return NextResponse.json({ error: "缺少有效的封面存储标识" }, { status: 400 });
  }

  const runtime = await getRuntime();
  const result = await deleteUnreferencedLinkCover({
    db: runtime.db,
    storage: runtime.storage,
    costumeId,
    objectKey: parsed.data.objectKey,
  });

  if (!result.ok) {
    return NextResponse.json({ error: "封面存储标识无效" }, { status: 400 });
  }

  return NextResponse.json({ ok: true, deleted: result.deleted }, { status: 200 });
}
