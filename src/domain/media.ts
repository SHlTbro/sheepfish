import crypto from "node:crypto";
import sharp from "sharp";
import { MAX_SHORT_CLIP_BYTES } from "@/domain/costume-media-shared";
import type { ObjectStorageAdapter, SafeObjectKey } from "@/storage/adapter";

const ALLOWED_IMAGE_FORMATS = new Set(["jpeg", "png", "webp", "gif", "avif"]);
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_IMAGE_MB = MAX_IMAGE_BYTES / (1024 * 1024);
const DEFAULT_MAX_IMAGE_WIDTH = 1600;

const ALLOWED_MP4_BRANDS = new Set([
  "isom",
  "iso2",
  "iso3",
  "iso4",
  "iso5",
  "iso6",
  "mp41",
  "mp42",
  "avc1",
  "M4V ",
  "M4VH",
  "M4VP",
  "dash",
  "msdh",
  "msix",
  "f4v ",
]);

export type UploadImageResult =
  | {
      ok: true;
      key: SafeObjectKey;
      publicUrl: string;
      width: number;
      height: number;
      sizeBytes: number;
      watermarked: boolean;
    }
  | {
      ok: false;
      code: "EMPTY_FILE" | "FILE_TOO_LARGE" | "INVALID_IMAGE_TYPE";
    };

export type UploadShortClipResult =
  | {
      ok: true;
      key: SafeObjectKey;
      publicUrl: string;
      mimeType: "video/mp4" | "image/webp" | "image/gif";
      sizeBytes: number;
      width: number | null;
      height: number | null;
    }
  | {
      ok: false;
      code: "EMPTY_FILE" | "FILE_TOO_LARGE" | "INVALID_CLIP_TYPE";
    };

const XML_ILLEGAL_CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function sanitizeWatermarkText(raw: string): string {
  return raw.replace(XML_ILLEGAL_CONTROL_CHARS, "").trim().slice(0, 80);
}

function escapeSvgXml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildWatermarkSvg(params: {
  width: number;
  height: number;
  text: string;
}): Buffer {
  const safeText = escapeSvgXml(sanitizeWatermarkText(params.text));
  const minDim = Math.max(64, Math.min(params.width, params.height));
  const diagonalFontSize = Math.max(14, Math.min(44, Math.round(minDim * 0.065)));
  const badgeFontSize = Math.max(12, Math.min(24, Math.round(minDim * 0.042)));
  const padX = Math.max(10, Math.round(badgeFontSize * 0.8));
  const badgeHeight = Math.max(24, Math.round(badgeFontSize * 1.9));
  const badgeWidth = Math.min(
    Math.max(88, params.width - 16),
    Math.max(110, Math.round(safeText.length * badgeFontSize * 0.95 + padX * 2))
  );
  const badgeX = Math.max(8, params.width - badgeWidth - 12);
  const badgeY = Math.max(8, params.height - badgeHeight - 12);
  const badgeTextX = badgeX + badgeWidth / 2;
  const badgeTextY = badgeY + badgeHeight / 2 + badgeFontSize * 0.35;

  const centerX = Math.round(params.width / 2);
  const centerY = Math.round(params.height / 2);
  const upperY = Math.round(params.height * 0.25);
  const lowerY = Math.round(params.height * 0.75);

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${params.width}" height="${params.height}" viewBox="0 0 ${params.width} ${params.height}">`,
    `<g transform="rotate(-24 ${centerX} ${centerY})" opacity="0.34">`,
    `<line x1="${-params.width}" y1="${upperY}" x2="${params.width * 2}" y2="${upperY}" stroke="#ffffff" stroke-width="2" stroke-dasharray="10 10" />`,
    `<line x1="${-params.width}" y1="${lowerY}" x2="${params.width * 2}" y2="${lowerY}" stroke="#1e1924" stroke-width="1.5" stroke-dasharray="10 10" />`,
    `<text x="${centerX}" y="${upperY - 8}" text-anchor="middle" font-family="sans-serif" font-size="${diagonalFontSize}" font-weight="700" fill="#ffffff" stroke="#1e1924" stroke-width="1.2" paint-order="stroke">${safeText}</text>`,
    `<text x="${centerX}" y="${centerY}" text-anchor="middle" font-family="sans-serif" font-size="${diagonalFontSize}" font-weight="700" fill="#ffffff" stroke="#1e1924" stroke-width="1.2" paint-order="stroke">${safeText}</text>`,
    `<text x="${centerX}" y="${lowerY - 8}" text-anchor="middle" font-family="sans-serif" font-size="${diagonalFontSize}" font-weight="700" fill="#ffffff" stroke="#1e1924" stroke-width="1.2" paint-order="stroke">${safeText}</text>`,
    `</g>`,
    `<rect x="${badgeX}" y="${badgeY}" width="${badgeWidth}" height="${badgeHeight}" rx="${Math.round(badgeHeight / 2)}" fill="#1e1924" fill-opacity="0.58" stroke="#ffffff" stroke-opacity="0.5" stroke-width="1" />`,
    `<text x="${badgeTextX}" y="${badgeTextY}" text-anchor="middle" font-family="sans-serif" font-size="${badgeFontSize}" font-weight="700" fill="#ffffff" fill-opacity="0.92">${safeText}</text>`,
    `</svg>`,
  ].join("");

  return Buffer.from(svg, "utf8");
}

const DISALLOWED_MP4_BRANDS = new Set(["qt  ", "M4A ", "M4B ", "M4P ", "M4V?"]);

function hasVideoHandlerInBox(buffer: Buffer, start: number, end: number): boolean {
  let offset = start;
  while (offset + 8 <= end) {
    const rawSize = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString("ascii");
    let headerSize = 8;
    let boxSize = rawSize;
    if (rawSize === 1) {
      if (offset + 16 > end) return false;
      const big = buffer.readBigUInt64BE(offset + 8);
      if (big > BigInt(end - offset)) return false;
      boxSize = Number(big);
      headerSize = 16;
    } else if (rawSize === 0) {
      boxSize = end - offset;
    }
    if (boxSize < headerSize || offset + boxSize > end) {
      return false;
    }
    const payloadStart = offset + headerSize;
    const payloadEnd = offset + boxSize;
    if (type === "hdlr") {
      if (payloadStart + 12 <= payloadEnd) {
        const handlerType = buffer.subarray(payloadStart + 8, payloadStart + 12).toString("ascii");
        if (handlerType === "vide") {
          return true;
        }
      }
    } else if (type === "trak" || type === "mdia" || type === "moov") {
      if (hasVideoHandlerInBox(buffer, payloadStart, payloadEnd)) {
        return true;
      }
    }
    offset = payloadEnd;
  }
  return false;
}

function isValidMp4Buffer(buffer: Buffer): boolean {
  if (buffer.length < 24) {
    return false;
  }
  const ftypSize = buffer.readUInt32BE(0);
  if (ftypSize < 16 || ftypSize % 4 !== 0 || ftypSize > buffer.length) {
    return false;
  }
  if (buffer.subarray(4, 8).toString("ascii") !== "ftyp") {
    return false;
  }

  const majorBrand = buffer.subarray(8, 12).toString("ascii");
  if (DISALLOWED_MP4_BRANDS.has(majorBrand)) {
    return false;
  }

  let hasAllowedBrand = ALLOWED_MP4_BRANDS.has(majorBrand);
  for (let offset = 16; offset + 4 <= ftypSize; offset += 4) {
    const brand = buffer.subarray(offset, offset + 4).toString("ascii");
    if (brand === "qt  ") {
      return false;
    }
    if (ALLOWED_MP4_BRANDS.has(brand)) {
      hasAllowedBrand = true;
    }
  }
  if (!hasAllowedBrand) {
    return false;
  }

  let offset = ftypSize;
  let hasMoovWithVideo = false;
  let hasMdat = false;
  while (offset < buffer.length) {
    if (offset + 8 > buffer.length) {
      return false;
    }
    const rawSize = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString("ascii");
    let headerSize = 8;
    let boxSize = rawSize;
    if (rawSize === 1) {
      if (offset + 16 > buffer.length) return false;
      const big = buffer.readBigUInt64BE(offset + 8);
      if (big > BigInt(buffer.length - offset)) return false;
      boxSize = Number(big);
      headerSize = 16;
    } else if (rawSize === 0) {
      boxSize = buffer.length - offset;
    }
    if (boxSize < headerSize || offset + boxSize > buffer.length) {
      return false;
    }
    if (type === "moov") {
      if (hasVideoHandlerInBox(buffer, offset + headerSize, offset + boxSize)) {
        hasMoovWithVideo = true;
      }
    } else if (type === "mdat") {
      hasMdat = true;
    }
    offset += boxSize;
  }

  return offset === buffer.length && hasMoovWithVideo && hasMdat;
}

function hasGifHeader(buffer: Buffer): boolean {
  if (buffer.length < 6) {
    return false;
  }
  const header = buffer.subarray(0, 6).toString("ascii");
  return header === "GIF87a" || header === "GIF89a";
}

function hasWebpHeader(buffer: Buffer): boolean {
  if (buffer.length < 12) {
    return false;
  }
  return (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  );
}

export async function uploadImage(params: {
  storage: ObjectStorageAdapter;
  buffer: Buffer;
  folder: string;
  maxBytes?: number;
  maxWidth?: number;
  watermarkText?: string;
}): Promise<UploadImageResult> {
  const maxBytes = params.maxBytes ?? MAX_IMAGE_BYTES;
  const maxWidth = params.maxWidth ?? DEFAULT_MAX_IMAGE_WIDTH;
  const trimmedWatermark = params.watermarkText?.trim() ?? "";
  const shouldWatermark = trimmedWatermark.length > 0;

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

    if (shouldWatermark) {
      const resized = await sharp(params.buffer, { failOn: "error" })
        .rotate()
        .resize({ width: maxWidth, withoutEnlargement: true })
        .png()
        .toBuffer({ resolveWithObject: true });

      const watermarkSvg = buildWatermarkSvg({
        width: resized.info.width,
        height: resized.info.height,
        text: trimmedWatermark,
      });

      converted = await sharp(resized.data, { failOn: "error" })
        .composite([{ input: watermarkSvg, top: 0, left: 0 }])
        .webp({ quality: 84 })
        .toBuffer({ resolveWithObject: true });
    } else {
      converted = await sharp(params.buffer, { failOn: "error" })
        .rotate()
        .resize({ width: maxWidth, withoutEnlargement: true })
        .webp({ quality: 84 })
        .toBuffer({ resolveWithObject: true });
    }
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
    watermarked: shouldWatermark,
  };
}

export async function uploadShortClip(params: {
  storage: ObjectStorageAdapter;
  buffer: Buffer;
  folder: string;
  maxBytes?: number;
}): Promise<UploadShortClipResult> {
  const maxBytes = params.maxBytes ?? MAX_SHORT_CLIP_BYTES;

  if (params.buffer.length === 0) {
    return { ok: false, code: "EMPTY_FILE" };
  }
  if (params.buffer.length > maxBytes) {
    return { ok: false, code: "FILE_TOO_LARGE" };
  }

  let mimeType: "video/mp4" | "image/webp" | "image/gif";
  let ext: "mp4" | "webp" | "gif";
  let width: number | null = null;
  let height: number | null = null;

  if (isValidMp4Buffer(params.buffer)) {
    mimeType = "video/mp4";
    ext = "mp4";
  } else if (hasGifHeader(params.buffer)) {
    if (params.buffer[params.buffer.length - 1] !== 0x3b) {
      return { ok: false, code: "INVALID_CLIP_TYPE" };
    }
    try {
      const meta = await sharp(params.buffer, { animated: true, failOn: "error" }).metadata();
      if (meta.format !== "gif" || (meta.pages ?? 1) <= 1) {
        return { ok: false, code: "INVALID_CLIP_TYPE" };
      }
      mimeType = "image/gif";
      ext = "gif";
      width = meta.width ?? null;
      height = meta.pageHeight ?? meta.height ?? null;
    } catch {
      return { ok: false, code: "INVALID_CLIP_TYPE" };
    }
  } else if (hasWebpHeader(params.buffer)) {
    try {
      const meta = await sharp(params.buffer, { animated: true, failOn: "error" }).metadata();
      if (meta.format !== "webp" || (meta.pages ?? 1) <= 1) {
        return { ok: false, code: "INVALID_CLIP_TYPE" };
      }
      mimeType = "image/webp";
      ext = "webp";
      width = meta.width ?? null;
      height = meta.pageHeight ?? meta.height ?? null;
    } catch {
      return { ok: false, code: "INVALID_CLIP_TYPE" };
    }
  } else {
    return { ok: false, code: "INVALID_CLIP_TYPE" };
  }

  const key = `${params.folder}/${Date.now()}-${crypto.randomUUID()}.${ext}`;
  const stored = await params.storage.putObject({
    key,
    body: params.buffer,
    contentType: mimeType,
  });

  return {
    ok: true,
    key: stored.key,
    publicUrl: stored.publicUrl,
    mimeType,
    sizeBytes: params.buffer.length,
    width,
    height,
  };
}
