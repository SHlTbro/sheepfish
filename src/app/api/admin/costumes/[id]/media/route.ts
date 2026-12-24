import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  costumeExists,
  getDefaultWatermarkText,
  listAdminCostumeMedia,
  MAX_GALLERY_PHOTOS_PER_COSTUME,
  reorderCostumeGalleryPhotos,
  uploadCostumeGalleryPhoto,
  uploadCostumeShortClip,
} from "@/domain/costume-media";
import {
  costumeMediaKindSchema,
  MAX_SHORT_CLIP_BYTES,
  MAX_SHORT_CLIP_MB,
} from "@/domain/costume-media-shared";
import { getAdminCostumeById } from "@/domain/costume";
import { MAX_IMAGE_BYTES, MAX_IMAGE_MB } from "@/domain/media";
import { requireAdminApi } from "@/lib/admin-auth";
import { parsePositiveIntId } from "@/lib/costume-shared";
import { getRuntime } from "@/lib/runtime";
import { parseJsonBody } from "@/lib/validation";

export const dynamic = "force-dynamic";

const MULTIPART_OVERHEAD_BYTES = 1024 * 1024;

const reorderBodySchema = z.object({
  orderedIds: z.array(z.number().int().positive()).min(1).max(MAX_GALLERY_PHOTOS_PER_COSTUME),
});

export async function GET(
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

  const runtime = await getRuntime();
  const costume = await getAdminCostumeById({ db: runtime.db, id: costumeId });
  if (!costume) {
    return NextResponse.json({ error: "未找到该服装套组" }, { status: 404 });
  }

  const [media, defaultWatermarkText] = await Promise.all([
    listAdminCostumeMedia({ db: runtime.db, costumeId }),
    getDefaultWatermarkText(runtime.db),
  ]);

  return NextResponse.json(
    {
      galleryPhotos: media.galleryPhotos,
      shortClip: media.shortClip,
      defaultWatermarkText,
    },
    { status: 200 }
  );
}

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
    const maxRequestBytes = Math.max(MAX_IMAGE_BYTES, MAX_SHORT_CLIP_BYTES) + MULTIPART_OVERHEAD_BYTES;
    if (Number.isFinite(contentLength) && contentLength > maxRequestBytes) {
      return NextResponse.json(
        {
          error: `上身短展示仅支持 ${MAX_SHORT_CLIP_MB}MB 以内的 MP4/WebP/GIF，长视频请添加抖音或小红书外链卡片`,
        },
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
    return NextResponse.json({ error: "请使用表单上传媒体文件" }, { status: 400 });
  }

  const parsedKind = costumeMediaKindSchema.safeParse(formData.get("kind") ?? "gallery_photo");
  if (!parsedKind.success) {
    return NextResponse.json({ error: "媒体类型参数无效" }, { status: 400 });
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "请选择要上传的媒体文件" }, { status: 400 });
  }
  if (file.size === 0) {
    return NextResponse.json({ error: "上传文件为空" }, { status: 400 });
  }
  const maxAllowedBytes =
    parsedKind.data === "gallery_photo" ? MAX_IMAGE_BYTES : MAX_SHORT_CLIP_BYTES;
  if (file.size > maxAllowedBytes) {
    return NextResponse.json(
      {
        error:
          parsedKind.data === "gallery_photo"
            ? `实拍图不能超过 ${MAX_IMAGE_MB}MB，请压缩后重试`
            : `上身短展示仅支持 ${MAX_SHORT_CLIP_MB}MB 以内的 MP4/WebP/GIF，长视频请添加抖音或小红书外链卡片`,
      },
      { status: 413 }
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());

  if (parsedKind.data === "gallery_photo") {
    const rawWatermarkEnabled = formData.get("watermarkEnabled");
    const watermarkEnabled =
      rawWatermarkEnabled === "true" || rawWatermarkEnabled === "1";
    const rawWatermarkText = formData.get("watermarkText");
    const watermarkText =
      typeof rawWatermarkText === "string" ? rawWatermarkText : undefined;

    const result = await uploadCostumeGalleryPhoto({
      db: runtime.db,
      storage: runtime.storage,
      costumeId,
      buffer,
      watermarkEnabled,
      watermarkText,
    });

    if (!result.ok) {
      switch (result.code) {
        case "COSTUME_NOT_FOUND":
          return NextResponse.json({ error: "未找到该服装套组" }, { status: 404 });
        case "EMPTY_FILE":
          return NextResponse.json({ error: "上传文件为空" }, { status: 400 });
        case "FILE_TOO_LARGE":
          return NextResponse.json(
            { error: `实拍图不能超过 ${MAX_IMAGE_MB}MB，请压缩后重试` },
            { status: 413 }
          );
        case "INVALID_IMAGE_TYPE":
          return NextResponse.json(
            { error: "仅支持 JPG、PNG、WebP、GIF 或 AVIF 格式的真实图片" },
            { status: 400 }
          );
        case "LIMIT_EXCEEDED":
          return NextResponse.json(
            { error: `单套服装最多上传 ${MAX_GALLERY_PHOTOS_PER_COSTUME} 张实拍图` },
            { status: 400 }
          );
        default: {
          const _exhaustive: never = result.code;
          return _exhaustive;
        }
      }
    }

    return NextResponse.json({ media: result.media }, { status: 201 });
  }

  const clipResult = await uploadCostumeShortClip({
    db: runtime.db,
    storage: runtime.storage,
    costumeId,
    buffer,
  });

  if (!clipResult.ok) {
    switch (clipResult.code) {
      case "COSTUME_NOT_FOUND":
        return NextResponse.json({ error: "未找到该服装套组" }, { status: 404 });
      case "EMPTY_FILE":
        return NextResponse.json({ error: "上传文件为空" }, { status: 400 });
      case "FILE_TOO_LARGE":
        return NextResponse.json(
          {
            error: `上身短展示仅支持 ${MAX_SHORT_CLIP_MB}MB 以内的 MP4/WebP/GIF，长视频请添加抖音或小红书外链卡片`,
          },
          { status: 413 }
        );
      case "INVALID_CLIP_TYPE":
        return NextResponse.json(
          {
            error: `上身短展示仅支持 ${MAX_SHORT_CLIP_MB}MB 以内的 MP4/WebP/GIF，长视频请添加抖音或小红书外链卡片`,
          },
          { status: 400 }
        );
      default: {
        const _exhaustive: never = clipResult.code;
        return _exhaustive;
      }
    }
  }

  return NextResponse.json({ media: clipResult.media }, { status: 201 });
}

export async function PATCH(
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

  const parsed = reorderBodySchema.safeParse(body.data);
  if (!parsed.success) {
    return NextResponse.json({ error: "实拍图排序参数无效" }, { status: 400 });
  }

  const runtime = await getRuntime();
  const result = await reorderCostumeGalleryPhotos({
    db: runtime.db,
    costumeId,
    orderedIds: parsed.data.orderedIds,
  });

  if (!result.ok) {
    switch (result.code) {
      case "COSTUME_NOT_FOUND":
        return NextResponse.json({ error: "未找到该服装套组" }, { status: 404 });
      case "INVALID_ORDER":
        return NextResponse.json(
          { error: "排序列表与当前实拍图不匹配，请刷新页面后重试" },
          { status: 400 }
        );
      default: {
        const _exhaustive: never = result.code;
        return _exhaustive;
      }
    }
  }

  return NextResponse.json({ galleryPhotos: result.galleryPhotos }, { status: 200 });
}
