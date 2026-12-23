import crypto from "node:crypto";
import sharp from "sharp";
import type { ObjectStorageAdapter, SafeObjectKey } from "@/storage/adapter";

const ALLOWED_IMAGE_FORMATS = new Set(["jpeg", "png", "webp", "gif", "avif"]);
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_IMAGE_MB = MAX_IMAGE_BYTES / (1024 * 1024);
const DEFAULT_MAX_IMAGE_WIDTH = 1600;

export type UploadImageResult =
  | {
      ok: true;
      key: SafeObjectKey;
      publicUrl: string;
      width: number;
      height: number;
      sizeBytes: number;
    }
  | {
      ok: false;
      code: "EMPTY_FILE" | "FILE_TOO_LARGE" | "INVALID_IMAGE_TYPE";
    };

export async function uploadImage(params: {
  storage: ObjectStorageAdapter;
  buffer: Buffer;
  folder: string;
  maxBytes?: number;
  maxWidth?: number;
}): Promise<UploadImageResult> {
  const maxBytes = params.maxBytes ?? MAX_IMAGE_BYTES;
  const maxWidth = params.maxWidth ?? DEFAULT_MAX_IMAGE_WIDTH;

  if (params.buffer.length === 0) {
    return { ok: false, code: "EMPTY_FILE" };
  }
  if (params.buffer.length > maxBytes) {
    return { ok: false, code: "FILE_TOO_LARGE" };
  }

  let converted: { data: Buffer; info: sharp.OutputInfo };
  try {
    const metadata = await sharp(params.buffer, { failOn: "error" }).metadata();
    if (!metadata.format || !ALLOWED_IMAGE_FORMATS.has(metadata.format)) {
      return { ok: false, code: "INVALID_IMAGE_TYPE" };
    }
    converted = await sharp(params.buffer, { failOn: "error" })
      .rotate()
      .resize({ width: maxWidth, withoutEnlargement: true })
      .webp({ quality: 84 })
      .toBuffer({ resolveWithObject: true });
  } catch {
    return { ok: false, code: "INVALID_IMAGE_TYPE" };
  }

  const key = `${params.folder}/${Date.now()}-${crypto.randomUUID()}.webp`;
  const stored = await params.storage.putObject({
    key,
    body: converted.data,
    contentType: "image/webp",
  });

  return {
    ok: true,
    key: stored.key,
    publicUrl: stored.publicUrl,
    width: converted.info.width,
    height: converted.info.height,
    sizeBytes: converted.info.size,
  };
}
