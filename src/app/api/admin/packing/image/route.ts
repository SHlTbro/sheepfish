import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { MAX_IMAGE_MB } from "@/domain/media";
import {
  deleteUnreferencedPackingImage,
  packingImageKindSchema,
  uploadPackingImage,
} from "@/domain/rules";
import { requireAdminApi } from "@/lib/admin-auth";
import { getRuntime } from "@/lib/runtime";
import { parseJsonBody } from "@/lib/validation";

export const dynamic = "force-dynamic";

const deletePackingImageBodySchema = z.object({
  objectKey: z.string().trim().min(1).max(255),
});

export async function POST(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "请使用表单上传图片文件" }, { status: 400 });
  }

  const rawKind = formData.get("kind");
  const parsedKind = packingImageKindSchema.safeParse(rawKind ?? "step");
  if (!parsedKind.success) {
    return NextResponse.json({ error: "图片用途参数无效" }, { status: 400 });
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "请选择要上传的图片文件" }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const runtime = await getRuntime();
  const result = await uploadPackingImage({
    storage: runtime.storage,
    buffer,
    kind: parsedKind.data,
  });

  if (!result.ok) {
    switch (result.code) {
      case "EMPTY_FILE":
        return NextResponse.json({ error: "上传文件为空" }, { status: 400 });
      case "FILE_TOO_LARGE":
        return NextResponse.json(
          { error: `图片不能超过 ${MAX_IMAGE_MB}MB，请压缩后重试` },
          { status: 413 }
        );
      case "INVALID_IMAGE_TYPE":
        return NextResponse.json(
          { error: "仅支持 JPG、PNG、WebP、GIF 或 AVIF 格式的真实图片" },
          { status: 400 }
        );
      default: {
        const _exhaustive: never = result.code;
        return _exhaustive;
      }
    }
  }

  return NextResponse.json(
    { url: result.publicUrl, objectKey: result.key },
    { status: 200 }
  );
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }

  const body = await parseJsonBody(request);
  if (!body.ok) {
    return body.response;
  }

  const parsed = deletePackingImageBodySchema.safeParse(body.data);
  if (!parsed.success) {
    return NextResponse.json({ error: "缺少有效的图片存储标识" }, { status: 400 });
  }

  const runtime = await getRuntime();
  const result = await deleteUnreferencedPackingImage({
    db: runtime.db,
    storage: runtime.storage,
    objectKey: parsed.data.objectKey,
  });

  if (!result.ok) {
    return NextResponse.json({ error: "图片存储标识无效" }, { status: 400 });
  }

  return NextResponse.json({ ok: true, deleted: result.deleted }, { status: 200 });
}
