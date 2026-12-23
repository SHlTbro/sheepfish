import { z } from "zod";
import { COSTUME_PUBLISH_STATUSES, type CostumePublishStatus } from "@/db/schema";

export const COSTUME_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_PG_INT32 = 2_147_483_647;

export const COSTUME_PUBLISH_STATUS_META: Record<
  CostumePublishStatus,
  { label: string; badgeClass: string }
> = {
  draft: {
    label: "草稿",
    badgeClass: "border-amber-200 bg-amber-50 text-amber-800",
  },
  published: {
    label: "已上架",
    badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
  archived: {
    label: "已下架",
    badgeClass: "border-stone-200 bg-stone-100 text-stone-600",
  },
};

function toAsciiSlugPart(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function suggestCostumeSlug(params: {
  title?: string;
  characterName?: string;
  sizeLabel?: string;
}): string {
  const identityCombined = [params.characterName, params.title]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join(" ");
  const sizeAscii = params.sizeLabel ? toAsciiSlugPart(params.sizeLabel).slice(0, 12) : "";
  const identityAscii = toAsciiSlugPart(identityCombined).slice(0, 48);

  if (identityAscii.length >= 2 && COSTUME_SLUG_REGEX.test(identityAscii)) {
    const withSize =
      sizeAscii && !identityAscii.endsWith(`-${sizeAscii}`) && identityAscii !== sizeAscii
        ? `${identityAscii}-${sizeAscii}`
        : identityAscii;
    const trimmed = withSize.slice(0, 64).replace(/-+$/g, "");
    if (COSTUME_SLUG_REGEX.test(trimmed)) {
      return trimmed;
    }
  }

  const hashSource = [identityCombined, params.sizeLabel ?? ""].join("|").trim();
  let hash = 2166136261;
  for (let i = 0; i < hashSource.length; i += 1) {
    hash ^= hashSource.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  const suffix = hashSource.length > 0 ? hash.toString(36) : Date.now().toString(36).slice(-6);
  return sizeAscii ? `costume-${suffix}-${sizeAscii}` : `costume-${suffix}`;
}

export function isValidInt32Id(id: number): boolean {
  return Number.isSafeInteger(id) && id > 0 && id <= MAX_PG_INT32;
}

export function parsePositiveIntId(raw: string): number | null {
  if (!/^[1-9]\d*$/.test(raw)) {
    return null;
  }
  const parsed = Number(raw);
  return isValidInt32Id(parsed) ? parsed : null;
}

export const serializableAdminCostumeSchema = z.object({
  id: z.number().int().positive(),
  slug: z.string(),
  title: z.string(),
  characterName: z.string(),
  ipSeries: z.string(),
  sizeLabel: z.string(),
  baseRentPrice: z.number().int().min(0),
  depositAmount: z.number().int().min(0),
  securityDepositAmount: z.number().int().min(0),
  descriptionNotes: z.string(),
  publishStatus: z.enum(COSTUME_PUBLISH_STATUSES),
  sortOrder: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type SerializableAdminCostume = z.infer<typeof serializableAdminCostumeSchema>;

export const adminCostumeMutationResponseSchema = z.object({
  costume: serializableAdminCostumeSchema.optional(),
  error: z.string().optional(),
  code: z.string().optional(),
  issues: z.record(z.string(), z.string()).optional(),
});

export const adminCostumeDeleteResponseSchema = z.object({
  ok: z.boolean().optional(),
  error: z.string().optional(),
});

export const slugCheckResponseSchema = z.object({
  available: z.boolean(),
  normalizedSlug: z.string(),
  reason: z.enum(["AVAILABLE", "CONFLICT", "INVALID_FORMAT"]).optional(),
  error: z.string().optional(),
});
