import { z } from "zod";
import {
  VIDEO_PLATFORMS,
  VIDEO_PLATFORM_LABELS,
  videoPlatformSchema,
  type VideoPlatform,
} from "@/domain/rules-shared";

export { VIDEO_PLATFORMS, VIDEO_PLATFORM_LABELS, videoPlatformSchema };
export type { VideoPlatform };

export const COSTUME_MEDIA_KINDS = ["gallery_photo", "short_clip"] as const;
export type CostumeMediaKind = (typeof COSTUME_MEDIA_KINDS)[number];
export const costumeMediaKindSchema = z.enum(COSTUME_MEDIA_KINDS);

export const EXTERNAL_VIDEO_LINK_SCOPES = [
  "costume_showcase",
  "costume_packing",
  "global_packing",
] as const;
export type ExternalVideoLinkScope = (typeof EXTERNAL_VIDEO_LINK_SCOPES)[number];
export const externalVideoLinkScopeSchema = z.enum(EXTERNAL_VIDEO_LINK_SCOPES);

export const MAX_SHORT_CLIP_BYTES = 15 * 1024 * 1024;
export const MAX_SHORT_CLIP_MB = 15;

export interface PublicCostumeMediaItem {
  id: number;
  kind: CostumeMediaKind;
  publicUrl: string;
  posterUrl: string | null;
  watermarked: boolean;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  sortOrder: number;
}

export interface PublicExternalVideoLink {
  id: number;
  scope: ExternalVideoLinkScope;
  platform: VideoPlatform;
  title: string;
  url: string;
  shareToken: string;
  coverImageUrl: string | null;
  sortOrder: number;
}

export const serializableAdminCostumeMediaSchema = z.object({
  id: z.number().int().positive(),
  costumeId: z.number().int().positive(),
  kind: costumeMediaKindSchema,
  objectKey: z.string(),
  publicUrl: z.string(),
  posterUrl: z.string().nullable(),
  watermarked: z.boolean(),
  mimeType: z.string(),
  sizeBytes: z.number().int().positive(),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
  sortOrder: z.number().int(),
  createdAt: z.string(),
});

export type SerializableAdminCostumeMedia = z.infer<
  typeof serializableAdminCostumeMediaSchema
>;

export const serializableAdminExternalVideoLinkSchema = z.object({
  id: z.number().int().positive(),
  scope: externalVideoLinkScopeSchema,
  costumeId: z.number().int().positive().nullable(),
  platform: videoPlatformSchema,
  title: z.string(),
  url: z.string(),
  shareToken: z.string(),
  coverImageUrl: z.string().nullable(),
  coverObjectKey: z.string().nullable(),
  sortOrder: z.number().int(),
  createdAt: z.string(),
});

export type SerializableAdminExternalVideoLink = z.infer<
  typeof serializableAdminExternalVideoLinkSchema
>;

export const adminMediaListResponseSchema = z.object({
  galleryPhotos: z.array(serializableAdminCostumeMediaSchema),
  shortClip: serializableAdminCostumeMediaSchema.nullable(),
  defaultWatermarkText: z.string(),
});

export const adminMediaMutationResponseSchema = z.object({
  media: serializableAdminCostumeMediaSchema.optional(),
  galleryPhotos: z.array(serializableAdminCostumeMediaSchema).optional(),
  error: z.string().optional(),
  code: z.string().optional(),
});

export const adminLinkListResponseSchema = z.object({
  links: z.array(serializableAdminExternalVideoLinkSchema),
});

export const adminLinkMutationResponseSchema = z.object({
  link: serializableAdminExternalVideoLinkSchema.optional(),
  error: z.string().optional(),
  issues: z.record(z.string(), z.string()).optional(),
});

export const adminCoverUploadResponseSchema = z.object({
  url: z.string().optional(),
  objectKey: z.string().optional(),
  error: z.string().optional(),
});
