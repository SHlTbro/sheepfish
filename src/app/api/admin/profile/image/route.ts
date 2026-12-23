import { NextResponse, type NextRequest } from "next/server";
import { MAX_IMAGE_MB } from "@/domain/media";
import {
  profileImageSlotSchema,
  updateOwnerProfileImage,
} from "@/domain/profile";
import { requireAdminApi } from "@/lib/admin-auth";
import { getRuntime } from "@/lib/runtime";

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

  const rawSlot = formData.get("slot");
  const parsedSlot = profileImageSlotSchema.safeParse(rawSlot);
  if (!parsedSlot.success) {
    return NextResponse.json({ error: "图片位置参数无效" }, { status: 400 });
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "请选择要上传的图片文件" }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const runtime = await getRuntime();
  const result = await updateOwnerProfileImage({
    db: runtime.db,
    storage: runtime.storage,
    slot: parsedSlot.data,
    buffer,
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

  return NextResponse.json({ profile: result.profile }, { status: 200 });
}
