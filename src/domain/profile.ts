import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db";
import { ownerProfile, type OwnerProfileRow } from "@/db/schema";
import { uploadImage } from "@/domain/media";
import type { ObjectStorageAdapter } from "@/storage/adapter";

const SINGLETON_ID = 1;

export const ownerProfileInputSchema = z.object({
  displayName: z.string().trim().min(1, "请填写博主展示昵称").max(60, "昵称不能超过 60 字"),
  douyinHandle: z.string().trim().max(60, "抖音号不能超过 60 字").default(""),
  announcement: z
    .string()
    .max(300, "公告不能超过 300 字")
    .nullable()
    .optional()
    .transform((v) => {
      if (v === null || v === undefined) return null;
      const trimmed = v.trim();
      return trimmed.length > 0 ? trimmed : null;
    }),
  qqNumber: z.string().trim().max(40, "QQ 号不能超过 40 字").default(""),
  wechatId: z.string().trim().max(60, "微信号不能超过 60 字").default(""),
  defaultWatermarkText: z.string().trim().max(80, "默认水印文案不能超过 80 字").default(""),
});

export type OwnerProfileInput = z.input<typeof ownerProfileInputSchema>;

export const profileImageSlotSchema = z.enum(["avatar", "qqQr", "wechatQr"]);
export type ProfileImageSlot = z.infer<typeof profileImageSlotSchema>;

export interface PublicOwnerProfile {
  displayName: string;
  douyinHandle: string;
  avatarUrl: string | null;
  announcement: string | null;
  qqNumber: string;
  wechatId: string;
  qqQrUrl: string | null;
  wechatQrUrl: string | null;
}

export interface AdminOwnerProfile extends PublicOwnerProfile {
  avatarObjectKey: string | null;
  qqQrObjectKey: string | null;
  wechatQrObjectKey: string | null;
  defaultWatermarkText: string;
  updatedAt: Date;
}

export function toPublicOwnerProfile(row: OwnerProfileRow): PublicOwnerProfile {
  return {
    displayName: row.displayName,
    douyinHandle: row.douyinHandle,
    avatarUrl: row.avatarUrl,
    announcement: row.announcement,
    qqNumber: row.qqNumber,
    wechatId: row.wechatId,
    qqQrUrl: row.qqQrUrl,
    wechatQrUrl: row.wechatQrUrl,
  };
}

function toAdminOwnerProfile(row: OwnerProfileRow): AdminOwnerProfile {
  return {
    ...toPublicOwnerProfile(row),
    avatarObjectKey: row.avatarObjectKey,
    qqQrObjectKey: row.qqQrObjectKey,
    wechatQrObjectKey: row.wechatQrObjectKey,
    defaultWatermarkText: row.defaultWatermarkText,
    updatedAt: row.updatedAt,
  };
}

export async function ensureDefaultProfile(db: Database): Promise<OwnerProfileRow> {
  const existing = await db
    .select()
    .from(ownerProfile)
    .where(eq(ownerProfile.id, SINGLETON_ID))
    .limit(1);

  if (existing[0]) {
    return existing[0];
  }

  await db
    .insert(ownerProfile)
    .values({
      id: SINGLETON_ID,
      displayName: "羊鱼次元衣橱",
      douyinHandle: "",
      announcement: null,
      qqNumber: "",
      wechatId: "",
      defaultWatermarkText: "",
    })
    .onConflictDoNothing();

  const created = await db
    .select()
    .from(ownerProfile)
    .where(eq(ownerProfile.id, SINGLETON_ID))
    .limit(1);

  if (!created[0]) {
    throw new Error("Failed to initialize singleton owner_profile");
  }
  return created[0];
}

export async function getPublicOwnerProfile(db: Database): Promise<PublicOwnerProfile> {
  const row = await ensureDefaultProfile(db);
  return toPublicOwnerProfile(row);
}

export async function getAdminOwnerProfile(db: Database): Promise<AdminOwnerProfile> {
  const row = await ensureDefaultProfile(db);
  return toAdminOwnerProfile(row);
}

export type UpdateOwnerProfileResult =
  | { ok: true; profile: AdminOwnerProfile }
  | { ok: false; code: "VALIDATION_ERROR"; issues: Record<string, string> };

export async function updateOwnerProfile(params: {
  db: Database;
  input: unknown;
}): Promise<UpdateOwnerProfileResult> {
  const parsed = ownerProfileInputSchema.safeParse(params.input);
  if (!parsed.success) {
    const issues: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path.join(".") || "form";
      if (!issues[field]) {
        issues[field] = issue.message;
      }
    }
    return { ok: false, code: "VALIDATION_ERROR", issues };
  }

  await ensureDefaultProfile(params.db);
  const updated = await params.db
    .update(ownerProfile)
    .set({
      displayName: parsed.data.displayName,
      douyinHandle: parsed.data.douyinHandle,
      announcement: parsed.data.announcement,
      qqNumber: parsed.data.qqNumber,
      wechatId: parsed.data.wechatId,
      defaultWatermarkText: parsed.data.defaultWatermarkText,
      updatedAt: new Date(),
    })
    .where(eq(ownerProfile.id, SINGLETON_ID))
    .returning();

  const row = updated[0];
  if (!row) {
    throw new Error("Singleton owner_profile update returned no row");
  }
  return { ok: true, profile: toAdminOwnerProfile(row) };
}

export type UpdateProfileImageResult =
  | { ok: true; profile: AdminOwnerProfile }
  | { ok: false; code: "EMPTY_FILE" | "FILE_TOO_LARGE" | "INVALID_IMAGE_TYPE" };

export async function updateOwnerProfileImage(params: {
  db: Database;
  storage: ObjectStorageAdapter;
  slot: ProfileImageSlot;
  buffer: Buffer;
}): Promise<UpdateProfileImageResult> {
  const current = await ensureDefaultProfile(params.db);
  const maxWidth = params.slot === "avatar" ? 800 : 1200;

  const uploaded = await uploadImage({
    storage: params.storage,
    buffer: params.buffer,
    folder: `profile/${params.slot}`,
    maxWidth,
  });
  if (!uploaded.ok) {
    return uploaded;
  }

  let previousKey: string | null = null;
  let patch: Partial<typeof ownerProfile.$inferInsert>;

  switch (params.slot) {
    case "avatar":
      previousKey = current.avatarObjectKey;
      patch = {
        avatarUrl: uploaded.publicUrl,
        avatarObjectKey: uploaded.key,
        updatedAt: new Date(),
      };
      break;
    case "qqQr":
      previousKey = current.qqQrObjectKey;
      patch = {
        qqQrUrl: uploaded.publicUrl,
        qqQrObjectKey: uploaded.key,
        updatedAt: new Date(),
      };
      break;
    case "wechatQr":
      previousKey = current.wechatQrObjectKey;
      patch = {
        wechatQrUrl: uploaded.publicUrl,
        wechatQrObjectKey: uploaded.key,
        updatedAt: new Date(),
      };
      break;
    default: {
      const _exhaustive: never = params.slot;
      return _exhaustive;
    }
  }

  let row: OwnerProfileRow | undefined;
  try {
    const updated = await params.db
      .update(ownerProfile)
      .set(patch)
      .where(eq(ownerProfile.id, SINGLETON_ID))
      .returning();
    row = updated[0];
  } catch (err: unknown) {
    await params.storage.deleteObject(uploaded.key).catch(() => undefined);
    throw err;
  }

  if (!row) {
    await params.storage.deleteObject(uploaded.key).catch(() => undefined);
    throw new Error("Failed to persist uploaded profile image");
  }

  if (previousKey && previousKey !== uploaded.key) {
    await params.storage.deleteObject(previousKey).catch(() => undefined);
  }

  return { ok: true, profile: toAdminOwnerProfile(row) };
}
