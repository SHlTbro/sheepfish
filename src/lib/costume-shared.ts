import { z } from "zod";
import { COSTUME_PUBLISH_STATUSES, type CostumePublishStatus } from "@/db/schema";

export const COSTUME_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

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

export function suggestCostumeSlug(params: {
  title?: string;
  characterName?: string;
  sizeLabel?: string;
}): string {
  const combined = [params.characterName, params.title, params.sizeLabel]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join(" ");

  const ascii = combined
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);

  if (ascii.length > 0 && COSTUME_SLUG_REGEX.test(ascii)) {
    return ascii;
  }

  let hash = 0;
  for (let i = 0; i < combined.length; i += 1) {
    hash = (hash * 31 + combined.charCodeAt(i)) >>> 0;
  }
  const suffix = hash > 0 ? hash.toString(36) : Date.now().toString(36).slice(-6);
  return `costume-${suffix}`;
}

export function parsePositiveIntId(raw: string): number | null {
  if (!/^[1-9]\d*$/.test(raw)) {
    return null;
  }
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed <= 0 || parsed > 2_147_483_647) {
    return null;
  }
  return parsed;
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
