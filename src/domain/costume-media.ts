import { and, asc, eq, inArray, ne, or } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db";
import {
  costumeMedia,
  costumes,
  externalVideoLinks,
  type CostumeMediaRow,
  type ExternalVideoLinkRow,
  type ExternalVideoLinkScope,
} from "@/db/schema";
import {
  videoPlatformSchema,
  type PublicCostumeMediaItem,
  type PublicExternalVideoLink,
} from "@/domain/costume-media-shared";
import { uploadImage, uploadShortClip, type UploadImageResult } from "@/domain/media";
import { ensureDefaultProfile } from "@/domain/profile";
import { isValidInt32Id } from "@/lib/costume-shared";
import { extractZodFieldIssues, isSafeHttpUrl, noNulString } from "@/lib/validation";
import { assertSafeObjectKey, type ObjectStorageAdapter } from "@/storage/adapter";

const CONTROL_OR_WHITESPACE_REGEX = /[\u0000-\u001f\u007f\s]/;
const FALLBACK_WATERMARK_TEXT = "羊鱼 Cos 服";
export const MAX_GALLERY_PHOTOS_PER_COSTUME = 30;
export const MAX_EXTERNAL_LINKS_PER_COSTUME = 20;

export function toPublicCostumeMediaItem(row: CostumeMediaRow): PublicCostumeMediaItem {
  return {
    id: row.id,
    kind: row.kind,
    publicUrl: row.publicUrl,
    posterUrl: row.posterUrl,
    watermarked: row.watermarked,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    width: row.width,
    height: row.height,
    sortOrder: row.sortOrder,
  };
}

export function toPublicExternalVideoLink(row: ExternalVideoLinkRow): PublicExternalVideoLink {
  return {
    id: row.id,
    scope: row.scope,
    platform: row.platform,
    title: row.title,
    url: row.url,
    shareToken: row.shareToken,
    coverImageUrl: row.coverImageUrl,
    sortOrder: row.sortOrder,
  };
}

function linkCoverPrefixForCostume(costumeId: number): string {
  return `costumes/${costumeId}/link-covers/`;
}

export function normalizeLinkCoverObjectKey(
  raw: string,
  costumeId: number
): string | null {
  if (!raw || raw.startsWith("/") || CONTROL_OR_WHITESPACE_REGEX.test(raw)) {
    return null;
  }
  const prefix = linkCoverPrefixForCostume(costumeId);
  try {
    const safe = assertSafeObjectKey(raw);
    if (safe.startsWith(prefix) && safe.length > prefix.length) {
      return safe;
    }
    return null;
  } catch {
    return null;
  }
}

function isAbsoluteMediaApiUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.pathname.startsWith("/api/media/");
  } catch {
    return false;
  }
}

function isSafeLinkCoverUrl(raw: string, costumeId: number): boolean {
  if (!raw || CONTROL_OR_WHITESPACE_REGEX.test(raw)) {
    return false;
  }
  if (raw.startsWith("/api/media/")) {
    const rawKey = raw.slice("/api/media/".length);
    const normalized = normalizeLinkCoverObjectKey(rawKey, costumeId);
    return normalized !== null && normalized === rawKey;
  }
  if (!isSafeHttpUrl(raw)) {
    return false;
  }
  return !isAbsoluteMediaApiUrl(raw);
}

function createExternalVideoLinkSchema(costumeId: number) {
  return z
    .object({
      platform: videoPlatformSchema,
      title: noNulString()
        .trim()
        .min(1, "请填写外链视频标题")
        .max(100, "视频标题不能超过 100 字"),
      url: noNulString()
        .trim()
        .min(1, "请填写站外视频链接")
        .max(500, "视频链接不能超过 500 字符")
        .refine(isSafeHttpUrl, "仅支持 http:// 或 https:// 开头的抖音/小红书链接"),
      shareToken: noNulString()
        .trim()
        .max(300, "复制口令不能超过 300 字")
        .default(""),
      coverImageUrl: noNulString()
        .trim()
        .max(500, "封面图地址过长")
        .nullable()
        .optional()
        .transform((value) => (value && value.length > 0 ? value : null))
        .refine(
          (value) => value === null || isSafeLinkCoverUrl(value, costumeId),
          "封面图地址格式无效"
        ),
      coverObjectKey: noNulString()
        .trim()
        .max(255, "封面图存储标识过长")
        .nullable()
        .optional()
        .transform((value) => (value && value.length > 0 ? value : null))
        .refine(
          (value) => value === null || normalizeLinkCoverObjectKey(value, costumeId) !== null,
          "封面图存储标识无效"
        )
        .transform((value) =>
          value === null ? null : normalizeLinkCoverObjectKey(value, costumeId)
        ),
      sortOrder: z
        .number({ invalid_type_error: "排序值需为整数" })
        .int("排序值需为整数")
        .min(0, "排序值不能小于 0")
        .max(9999, "排序值不能超过 9999")
        .default(0),
    })
    .superRefine((value, ctx) => {
      if (!value.coverImageUrl) {
        if (value.coverObjectKey !== null) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["coverObjectKey"],
            message: "未设置封面图地址时不能携带封面存储标识",
          });
        }
        return;
      }
      if (value.coverImageUrl.startsWith("/api/media/")) {
        const expectedKey = value.coverImageUrl.slice("/api/media/".length);
        if (value.coverObjectKey !== expectedKey) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["coverObjectKey"],
            message: "本地封面图地址与存储标识不一致",
          });
        }
      } else if (value.coverObjectKey !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["coverObjectKey"],
          message: "站外封面图链接不能携带本地存储标识",
        });
      }
    });
}

export async function costumeExists(params: {
  db: Pick<Database, "select">;
  costumeId: number;
}): Promise<boolean> {
  if (!isValidInt32Id(params.costumeId)) {
    return false;
  }
  const rows = await params.db
    .select({ id: costumes.id })
    .from(costumes)
    .where(eq(costumes.id, params.costumeId))
    .limit(1);
  return Boolean(rows[0]);
}

async function isMediaObjectKeyReferenced(params: {
  db: Pick<Database, "select">;
  objectKey: string;
  excludeMediaId?: number;
}): Promise<boolean> {
  const whereClause =
    params.excludeMediaId !== undefined
      ? and(
          eq(costumeMedia.objectKey, params.objectKey),
          ne(costumeMedia.id, params.excludeMediaId)
        )
      : eq(costumeMedia.objectKey, params.objectKey);

  const rows = await params.db
    .select({ id: costumeMedia.id })
    .from(costumeMedia)
    .where(whereClause)
    .limit(1);
  return Boolean(rows[0]);
}

async function isLinkCoverObjectKeyReferenced(params: {
  db: Pick<Database, "select">;
  objectKey: string;
  excludeLinkId?: number;
}): Promise<boolean> {
  const mediaUrl = `/api/media/${params.objectKey}`;
  const keyMatch = or(
    eq(externalVideoLinks.coverObjectKey, params.objectKey),
    eq(externalVideoLinks.coverImageUrl, mediaUrl)
  );
  const whereClause =
    params.excludeLinkId !== undefined
      ? and(keyMatch, ne(externalVideoLinks.id, params.excludeLinkId))
      : keyMatch;

  const rows = await params.db
    .select({ id: externalVideoLinks.id })
    .from(externalVideoLinks)
    .where(whereClause)
    .limit(1);
  return Boolean(rows[0]);
}

export async function resolveEffectiveWatermarkText(params: {
  db: Database;
  enabled: boolean;
  customText?: string;
}): Promise<string | undefined> {
  if (!params.enabled) {
    return undefined;
  }
  const custom = params.customText?.replace(/\0/g, "").trim();
  if (custom) {
    return custom.slice(0, 80);
  }
  const profile = await ensureDefaultProfile(params.db);
  const fromProfile = profile.defaultWatermarkText.trim() || profile.douyinHandle.trim();
  return (fromProfile || FALLBACK_WATERMARK_TEXT).slice(0, 80);
}

export async function getDefaultWatermarkText(db: Database): Promise<string> {
  const profile = await ensureDefaultProfile(db);
  return profile.defaultWatermarkText.trim() || profile.douyinHandle.trim() || FALLBACK_WATERMARK_TEXT;
}

export interface AdminCostumeMediaCollection {
  galleryPhotos: CostumeMediaRow[];
  shortClip: CostumeMediaRow | null;
}

export interface PublicCostumeMediaCollection {
  galleryPhotos: PublicCostumeMediaItem[];
  shortClip: PublicCostumeMediaItem | null;
}

export async function listAdminCostumeMedia(params: {
  db: Database;
  costumeId: number;
}): Promise<AdminCostumeMediaCollection> {
  if (!isValidInt32Id(params.costumeId)) {
    return { galleryPhotos: [], shortClip: null };
  }

  const rows = await params.db
    .select()
    .from(costumeMedia)
    .where(eq(costumeMedia.costumeId, params.costumeId))
    .orderBy(asc(costumeMedia.sortOrder), asc(costumeMedia.id));

  const galleryPhotos: CostumeMediaRow[] = [];
  let shortClip: CostumeMediaRow | null = null;
  for (const row of rows) {
    if (row.kind === "gallery_photo") {
      galleryPhotos.push(row);
    } else if (row.kind === "short_clip" && !shortClip) {
      shortClip = row;
    }
  }
  return { galleryPhotos, shortClip };
}

export async function listPublicCostumeMedia(params: {
  db: Database;
  costumeId: number;
}): Promise<PublicCostumeMediaCollection> {
  const raw = await listAdminCostumeMedia(params);
  return {
    galleryPhotos: raw.galleryPhotos.map(toPublicCostumeMediaItem),
    shortClip: raw.shortClip ? toPublicCostumeMediaItem(raw.shortClip) : null,
  };
}

export async function listCostumeMediaSummaryMap(params: {
  db: Database;
  costumeIds: readonly number[];
}): Promise<Map<number, { coverImageUrl: string | null; hasShortClip: boolean }>> {
  const summaryMap = new Map<number, { coverImageUrl: string | null; hasShortClip: boolean }>();
  if (params.costumeIds.length === 0) {
    return summaryMap;
  }

  const rows = await params.db
    .select({
      costumeId: costumeMedia.costumeId,
      kind: costumeMedia.kind,
      publicUrl: costumeMedia.publicUrl,
      sortOrder: costumeMedia.sortOrder,
      id: costumeMedia.id,
    })
    .from(costumeMedia)
    .where(inArray(costumeMedia.costumeId, [...params.costumeIds]))
    .orderBy(asc(costumeMedia.sortOrder), asc(costumeMedia.id));

  for (const row of rows) {
    const entry = summaryMap.get(row.costumeId) ?? {
      coverImageUrl: null,
      hasShortClip: false,
    };
    if (row.kind === "gallery_photo" && entry.coverImageUrl === null) {
      entry.coverImageUrl = row.publicUrl;
    } else if (row.kind === "short_clip") {
      entry.hasShortClip = true;
    }
    summaryMap.set(row.costumeId, entry);
  }

  return summaryMap;
}

export type UploadGalleryPhotoResult =
  | { ok: true; media: CostumeMediaRow }
  | {
      ok: false;
      code:
        | "COSTUME_NOT_FOUND"
        | "EMPTY_FILE"
        | "FILE_TOO_LARGE"
        | "INVALID_IMAGE_TYPE"
        | "LIMIT_EXCEEDED";
    };

export async function uploadCostumeGalleryPhoto(params: {
  db: Database;
  storage: ObjectStorageAdapter;
  costumeId: number;
  buffer: Buffer;
  watermarkEnabled: boolean;
  watermarkText?: string;
}): Promise<UploadGalleryPhotoResult> {
  if (!(await costumeExists({ db: params.db, costumeId: params.costumeId }))) {
    return { ok: false, code: "COSTUME_NOT_FOUND" };
  }

  const resolvedWatermark = await resolveEffectiveWatermarkText({
    db: params.db,
    enabled: params.watermarkEnabled,
    customText: params.watermarkText,
  });

  const uploaded = await uploadImage({
    storage: params.storage,
    buffer: params.buffer,
    folder: `costumes/${params.costumeId}/gallery`,
    maxWidth: 1600,
    watermarkText: resolvedWatermark,
  });
  if (!uploaded.ok) {
    return uploaded;
  }

  try {
    const txRes = await params.db.transaction(async (tx) => {
      const lockedCostume = await tx
        .select({ id: costumes.id })
        .from(costumes)
        .where(eq(costumes.id, params.costumeId))
        .for("update")
        .limit(1);
      if (!lockedCostume[0]) {
        return { ok: false as const, code: "COSTUME_NOT_FOUND" as const };
      }

      const existing = await tx
        .select({ id: costumeMedia.id, sortOrder: costumeMedia.sortOrder })
        .from(costumeMedia)
        .where(
          and(
            eq(costumeMedia.costumeId, params.costumeId),
            eq(costumeMedia.kind, "gallery_photo")
          )
        );

      if (existing.length >= MAX_GALLERY_PHOTOS_PER_COSTUME) {
        return { ok: false as const, code: "LIMIT_EXCEEDED" as const };
      }

      const nextSortOrder =
        existing.length === 0
          ? 10
          : Math.min(9999, Math.max(...existing.map((row) => row.sortOrder)) + 10);

      const inserted = await tx
        .insert(costumeMedia)
        .values({
          costumeId: params.costumeId,
          kind: "gallery_photo",
          objectKey: uploaded.key,
          publicUrl: uploaded.publicUrl,
          posterUrl: null,
          watermarked: uploaded.watermarked,
          mimeType: "image/webp",
          sizeBytes: uploaded.sizeBytes,
          width: uploaded.width,
          height: uploaded.height,
          sortOrder: nextSortOrder,
        })
        .returning();

      const row = inserted[0];
      if (!row) {
        throw new Error("Failed to insert gallery photo record");
      }
      return { ok: true as const, media: row };
    });

    if (!txRes.ok) {
      await params.storage.deleteObject(uploaded.key).catch(() => undefined);
    }
    return txRes;
  } catch (err: unknown) {
    await params.storage.deleteObject(uploaded.key).catch(() => undefined);
    throw err;
  }
}

export type UploadCostumeShortClipResult =
  | { ok: true; media: CostumeMediaRow }
  | {
      ok: false;
      code:
        | "COSTUME_NOT_FOUND"
        | "EMPTY_FILE"
        | "FILE_TOO_LARGE"
        | "INVALID_CLIP_TYPE";
    };

export async function uploadCostumeShortClip(params: {
  db: Database;
  storage: ObjectStorageAdapter;
  costumeId: number;
  buffer: Buffer;
}): Promise<UploadCostumeShortClipResult> {
  if (!(await costumeExists({ db: params.db, costumeId: params.costumeId }))) {
    return { ok: false, code: "COSTUME_NOT_FOUND" };
  }

  const uploaded = await uploadShortClip({
    storage: params.storage,
    buffer: params.buffer,
    folder: `costumes/${params.costumeId}/clip`,
  });
  if (!uploaded.ok) {
    return uploaded;
  }

  let supersededKey: string | null = null;
  let insertedRow: CostumeMediaRow | undefined;

  try {
    const txRes = await params.db.transaction(async (tx) => {
      const lockedCostume = await tx
        .select({ id: costumes.id })
        .from(costumes)
        .where(eq(costumes.id, params.costumeId))
        .for("update")
        .limit(1);
      if (!lockedCostume[0]) {
        return null;
      }

      const existingClips = await tx
        .select()
        .from(costumeMedia)
        .where(
          and(
            eq(costumeMedia.costumeId, params.costumeId),
            eq(costumeMedia.kind, "short_clip")
          )
        )
        .for("update");

      const previous = existingClips[0];
      if (previous) {
        await tx.delete(costumeMedia).where(eq(costumeMedia.id, previous.id));
      }

      const inserted = await tx
        .insert(costumeMedia)
        .values({
          costumeId: params.costumeId,
          kind: "short_clip",
          objectKey: uploaded.key,
          publicUrl: uploaded.publicUrl,
          posterUrl: null,
          watermarked: false,
          mimeType: uploaded.mimeType,
          sizeBytes: uploaded.sizeBytes,
          width: uploaded.width,
          height: uploaded.height,
          sortOrder: 0,
        })
        .returning();

      const row = inserted[0];
      if (!row) {
        throw new Error("Failed to insert short_clip record");
      }

      let keyToDelete: string | null = null;
      if (previous && previous.objectKey !== uploaded.key) {
        const stillUsed = await isMediaObjectKeyReferenced({
          db: tx,
          objectKey: previous.objectKey,
        });
        if (!stillUsed) {
          keyToDelete = previous.objectKey;
        }
      }

      return { row, keyToDelete };
    });

    if (!txRes) {
      await params.storage.deleteObject(uploaded.key).catch(() => undefined);
      return { ok: false, code: "COSTUME_NOT_FOUND" };
    }

    insertedRow = txRes.row;
    supersededKey = txRes.keyToDelete;
  } catch (err: unknown) {
    await params.storage.deleteObject(uploaded.key).catch(() => undefined);
    throw err;
  }

  if (supersededKey) {
    await params.storage.deleteObject(supersededKey).catch(() => undefined);
  }

  return { ok: true, media: insertedRow };
}

export type ReorderGalleryPhotosResult =
  | { ok: true; galleryPhotos: CostumeMediaRow[] }
  | { ok: false; code: "COSTUME_NOT_FOUND" | "INVALID_ORDER" };

export async function reorderCostumeGalleryPhotos(params: {
  db: Database;
  costumeId: number;
  orderedIds: readonly number[];
}): Promise<ReorderGalleryPhotosResult> {
  if (!(await costumeExists({ db: params.db, costumeId: params.costumeId }))) {
    return { ok: false, code: "COSTUME_NOT_FOUND" };
  }

  const updated = await params.db.transaction(async (tx) => {
    const existing = await tx
      .select()
      .from(costumeMedia)
      .where(
        and(
          eq(costumeMedia.costumeId, params.costumeId),
          eq(costumeMedia.kind, "gallery_photo")
        )
      )
      .for("update");

    if (existing.length !== params.orderedIds.length) {
      return null;
    }

    const existingSet = new Set(existing.map((row) => row.id));
    const seen = new Set<number>();
    for (const id of params.orderedIds) {
      if (!existingSet.has(id) || seen.has(id)) {
        return null;
      }
      seen.add(id);
    }

    for (let index = 0; index < params.orderedIds.length; index += 1) {
      const id = params.orderedIds[index];
      if (id === undefined) continue;
      await tx
        .update(costumeMedia)
        .set({ sortOrder: (index + 1) * 10 })
        .where(
          and(
            eq(costumeMedia.id, id),
            eq(costumeMedia.costumeId, params.costumeId),
            eq(costumeMedia.kind, "gallery_photo")
          )
        );
    }

    return tx
      .select()
      .from(costumeMedia)
      .where(
        and(
          eq(costumeMedia.costumeId, params.costumeId),
          eq(costumeMedia.kind, "gallery_photo")
        )
      )
      .orderBy(asc(costumeMedia.sortOrder), asc(costumeMedia.id));
  });

  if (!updated) {
    return { ok: false, code: "INVALID_ORDER" };
  }

  return { ok: true, galleryPhotos: updated };
}

export type DeleteMediaResult = { ok: true; id: number } | { ok: false; code: "NOT_FOUND" };

export async function deleteCostumeMedia(params: {
  db: Database;
  storage: ObjectStorageAdapter;
  costumeId: number;
  mediaId: number;
}): Promise<DeleteMediaResult> {
  if (!isValidInt32Id(params.costumeId) || !isValidInt32Id(params.mediaId)) {
    return { ok: false, code: "NOT_FOUND" };
  }

  const txRes = await params.db.transaction(async (tx) => {
    const deleted = await tx
      .delete(costumeMedia)
      .where(
        and(
          eq(costumeMedia.id, params.mediaId),
          eq(costumeMedia.costumeId, params.costumeId)
        )
      )
      .returning();

    const row = deleted[0];
    if (!row) {
      return null;
    }

    const stillReferenced = await isMediaObjectKeyReferenced({
      db: tx,
      objectKey: row.objectKey,
    });
    return {
      id: row.id,
      keyToDelete: stillReferenced ? null : row.objectKey,
    };
  });

  if (!txRes) {
    return { ok: false, code: "NOT_FOUND" };
  }

  if (txRes.keyToDelete) {
    await params.storage.deleteObject(txRes.keyToDelete).catch(() => undefined);
  }
  return { ok: true, id: txRes.id };
}

export async function listAdminExternalVideoLinks(params: {
  db: Database;
  costumeId: number;
  scope?: Exclude<ExternalVideoLinkScope, "global_packing">;
}): Promise<ExternalVideoLinkRow[]> {
  if (!isValidInt32Id(params.costumeId)) {
    return [];
  }
  const scope = params.scope ?? "costume_showcase";
  return params.db
    .select()
    .from(externalVideoLinks)
    .where(
      and(
        eq(externalVideoLinks.costumeId, params.costumeId),
        eq(externalVideoLinks.scope, scope)
      )
    )
    .orderBy(asc(externalVideoLinks.sortOrder), asc(externalVideoLinks.id));
}

export async function listPublicExternalVideoLinks(params: {
  db: Database;
  costumeId: number;
  scope?: Exclude<ExternalVideoLinkScope, "global_packing">;
}): Promise<PublicExternalVideoLink[]> {
  const rows = await listAdminExternalVideoLinks(params);
  return rows.map(toPublicExternalVideoLink);
}

export type UploadLinkCoverResult =
  | UploadImageResult
  | { ok: false; code: "COSTUME_NOT_FOUND" };

export async function uploadExternalVideoLinkCover(params: {
  db: Database;
  storage: ObjectStorageAdapter;
  costumeId: number;
  buffer: Buffer;
}): Promise<UploadLinkCoverResult> {
  if (!(await costumeExists({ db: params.db, costumeId: params.costumeId }))) {
    return { ok: false, code: "COSTUME_NOT_FOUND" };
  }

  return uploadImage({
    storage: params.storage,
    buffer: params.buffer,
    folder: `costumes/${params.costumeId}/link-covers`,
    maxWidth: 1200,
  });
}

export async function deleteUnreferencedLinkCover(params: {
  db: Database;
  storage: ObjectStorageAdapter;
  costumeId: number;
  objectKey: string;
}): Promise<{ ok: true; deleted: boolean } | { ok: false; code: "INVALID_KEY" }> {
  const normalized = normalizeLinkCoverObjectKey(params.objectKey, params.costumeId);
  if (!normalized) {
    return { ok: false, code: "INVALID_KEY" };
  }

  const stillReferenced = await isLinkCoverObjectKeyReferenced({
    db: params.db,
    objectKey: normalized,
  });
  if (stillReferenced) {
    return { ok: true, deleted: false };
  }

  await params.storage.deleteObject(normalized).catch(() => undefined);
  return { ok: true, deleted: true };
}

export type CreateExternalLinkResult =
  | { ok: true; link: ExternalVideoLinkRow }
  | { ok: false; code: "COSTUME_NOT_FOUND" | "LIMIT_EXCEEDED" }
  | { ok: false; code: "VALIDATION_ERROR"; issues: Record<string, string> };

export async function createExternalVideoLink(params: {
  db: Database;
  costumeId: number;
  scope?: Exclude<ExternalVideoLinkScope, "global_packing">;
  input: unknown;
}): Promise<CreateExternalLinkResult> {
  if (!(await costumeExists({ db: params.db, costumeId: params.costumeId }))) {
    return { ok: false, code: "COSTUME_NOT_FOUND" };
  }

  const schema = createExternalVideoLinkSchema(params.costumeId);
  const parsed = schema.safeParse(params.input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      issues: extractZodFieldIssues(parsed.error),
    };
  }

  const scope = params.scope ?? "costume_showcase";
  const txRes = await params.db.transaction(async (tx) => {
    const lockedCostume = await tx
      .select({ id: costumes.id })
      .from(costumes)
      .where(eq(costumes.id, params.costumeId))
      .for("update")
      .limit(1);
    if (!lockedCostume[0]) {
      return { ok: false as const, code: "COSTUME_NOT_FOUND" as const };
    }

    const existing = await tx
      .select({ id: externalVideoLinks.id })
      .from(externalVideoLinks)
      .where(
        and(
          eq(externalVideoLinks.costumeId, params.costumeId),
          eq(externalVideoLinks.scope, scope)
        )
      );

    if (existing.length >= MAX_EXTERNAL_LINKS_PER_COSTUME) {
      return { ok: false as const, code: "LIMIT_EXCEEDED" as const };
    }

    const inserted = await tx
      .insert(externalVideoLinks)
      .values({
        scope,
        costumeId: params.costumeId,
        platform: parsed.data.platform,
        title: parsed.data.title,
        url: parsed.data.url,
        shareToken: parsed.data.shareToken,
        coverImageUrl: parsed.data.coverImageUrl,
        coverObjectKey: parsed.data.coverObjectKey,
        sortOrder: parsed.data.sortOrder,
      })
      .returning();

    const row = inserted[0];
    if (!row) {
      throw new Error("Failed to insert external video link");
    }
    return { ok: true as const, link: row };
  });

  return txRes;
}

export type UpdateExternalLinkResult =
  | { ok: true; link: ExternalVideoLinkRow }
  | { ok: false; code: "NOT_FOUND" }
  | { ok: false; code: "VALIDATION_ERROR"; issues: Record<string, string> };

export async function updateExternalVideoLink(params: {
  db: Database;
  storage: ObjectStorageAdapter;
  costumeId: number;
  linkId: number;
  scope?: Exclude<ExternalVideoLinkScope, "global_packing">;
  input: unknown;
}): Promise<UpdateExternalLinkResult> {
  if (!isValidInt32Id(params.costumeId) || !isValidInt32Id(params.linkId)) {
    return { ok: false, code: "NOT_FOUND" };
  }

  const schema = createExternalVideoLinkSchema(params.costumeId);
  const parsed = schema.safeParse(params.input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      issues: extractZodFieldIssues(parsed.error),
    };
  }

  const scope = params.scope ?? "costume_showcase";
  const txRes = await params.db.transaction(async (tx) => {
    const locked = await tx
      .select()
      .from(externalVideoLinks)
      .where(
        and(
          eq(externalVideoLinks.id, params.linkId),
          eq(externalVideoLinks.costumeId, params.costumeId),
          eq(externalVideoLinks.scope, scope)
        )
      )
      .for("update")
      .limit(1);

    const existing = locked[0];
    if (!existing) {
      return null;
    }

    const updated = await tx
      .update(externalVideoLinks)
      .set({
        platform: parsed.data.platform,
        title: parsed.data.title,
        url: parsed.data.url,
        shareToken: parsed.data.shareToken,
        coverImageUrl: parsed.data.coverImageUrl,
        coverObjectKey: parsed.data.coverObjectKey,
        sortOrder: parsed.data.sortOrder,
      })
      .where(
        and(
          eq(externalVideoLinks.id, params.linkId),
          eq(externalVideoLinks.scope, scope)
        )
      )
      .returning();

    const row = updated[0];
    if (!row) {
      return null;
    }

    let supersededCoverKey: string | null = null;
    if (
      existing.coverObjectKey &&
      existing.coverObjectKey !== row.coverObjectKey
    ) {
      const stillReferenced = await isLinkCoverObjectKeyReferenced({
        db: tx,
        objectKey: existing.coverObjectKey,
        excludeLinkId: params.linkId,
      });
      if (!stillReferenced) {
        supersededCoverKey = existing.coverObjectKey;
      }
    }

    return { row, supersededCoverKey };
  });

  if (!txRes) {
    return { ok: false, code: "NOT_FOUND" };
  }

  if (txRes.supersededCoverKey) {
    await params.storage.deleteObject(txRes.supersededCoverKey).catch(() => undefined);
  }

  return { ok: true, link: txRes.row };
}

export async function deleteExternalVideoLink(params: {
  db: Database;
  storage: ObjectStorageAdapter;
  costumeId: number;
  linkId: number;
  scope?: Exclude<ExternalVideoLinkScope, "global_packing">;
}): Promise<DeleteMediaResult> {
  if (!isValidInt32Id(params.costumeId) || !isValidInt32Id(params.linkId)) {
    return { ok: false, code: "NOT_FOUND" };
  }

  const scope = params.scope ?? "costume_showcase";
  const txRes = await params.db.transaction(async (tx) => {
    const deleted = await tx
      .delete(externalVideoLinks)
      .where(
        and(
          eq(externalVideoLinks.id, params.linkId),
          eq(externalVideoLinks.costumeId, params.costumeId),
          eq(externalVideoLinks.scope, scope)
        )
      )
      .returning();

    const row = deleted[0];
    if (!row) {
      return null;
    }

    let coverKeyToDelete: string | null = null;
    if (row.coverObjectKey) {
      const stillReferenced = await isLinkCoverObjectKeyReferenced({
        db: tx,
        objectKey: row.coverObjectKey,
      });
      if (!stillReferenced) {
        coverKeyToDelete = row.coverObjectKey;
      }
    }

    return { id: row.id, coverKeyToDelete };
  });

  if (!txRes) {
    return { ok: false, code: "NOT_FOUND" };
  }

  if (txRes.coverKeyToDelete) {
    await params.storage.deleteObject(txRes.coverKeyToDelete).catch(() => undefined);
  }

  return { ok: true, id: txRes.id };
}
