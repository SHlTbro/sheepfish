import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import {
  COSTUME_MEDIA_KINDS,
  EXTERNAL_VIDEO_LINK_SCOPES,
  type CostumeMediaKind,
  type ExternalVideoLinkScope,
} from "@/domain/costume-media-shared";
import {
  RULE_CATEGORIES,
  VIDEO_PLATFORMS,
  type PackingPhotoRecord,
  type PackingVideoLinkRecord,
  type RuleCategory,
  type VideoPlatform,
} from "@/domain/rules-shared";
import {
  OCCUPANCY_TYPES,
  RENTAL_STATUSES,
  type OccupancyType,
  type RentalStatus,
} from "@/domain/schedule-shared";

export {
  COSTUME_MEDIA_KINDS,
  EXTERNAL_VIDEO_LINK_SCOPES,
  OCCUPANCY_TYPES,
  RENTAL_STATUSES,
  RULE_CATEGORIES,
  VIDEO_PLATFORMS,
};
export type {
  CostumeMediaKind,
  ExternalVideoLinkScope,
  OccupancyType,
  PackingPhotoRecord,
  PackingVideoLinkRecord,
  RentalStatus,
  RuleCategory,
  VideoPlatform,
};

export const adminUsers = pgTable("admin_users", {
  id: serial("id").primaryKey(),
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const adminSessions = pgTable(
  "admin_sessions",
  {
    id: serial("id").primaryKey(),
    tokenHash: text("token_hash").notNull().unique(),
    adminUserId: integer("admin_user_id")
      .notNull()
      .references(() => adminUsers.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("admin_sessions_admin_user_id_idx").on(table.adminUserId)]
);

export const ownerProfile = pgTable(
  "owner_profile",
  {
    id: integer("id").primaryKey().default(1),
    displayName: text("display_name").notNull(),
    douyinHandle: text("douyin_handle").notNull().default(""),
    avatarUrl: text("avatar_url"),
    avatarObjectKey: text("avatar_object_key"),
    announcement: text("announcement"),
    qqNumber: text("qq_number").notNull().default(""),
    wechatId: text("wechat_id").notNull().default(""),
    qqQrUrl: text("qq_qr_url"),
    qqQrObjectKey: text("qq_qr_object_key"),
    wechatQrUrl: text("wechat_qr_url"),
    wechatQrObjectKey: text("wechat_qr_object_key"),
    defaultWatermarkText: text("default_watermark_text").notNull().default(""),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [check("owner_profile_singleton", sql`${table.id} = 1`)]
);

export const COSTUME_PUBLISH_STATUSES = ["draft", "published", "archived"] as const;
export type CostumePublishStatus = (typeof COSTUME_PUBLISH_STATUSES)[number];

export const costumes = pgTable(
  "costumes",
  {
    id: serial("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    characterName: text("character_name").notNull(),
    ipSeries: text("ip_series").notNull(),
    sizeLabel: text("size_label").notNull(),
    baseRentPrice: integer("base_rent_price").notNull(),
    depositAmount: integer("deposit_amount").notNull(),
    securityDepositAmount: integer("security_deposit_amount").notNull(),
    descriptionNotes: text("description_notes").notNull().default(""),
    publishStatus: text("publish_status")
      .$type<CostumePublishStatus>()
      .notNull()
      .default("draft"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check("costumes_base_rent_price_non_negative", sql`${table.baseRentPrice} >= 0`),
    check("costumes_deposit_amount_non_negative", sql`${table.depositAmount} >= 0`),
    check(
      "costumes_security_deposit_amount_non_negative",
      sql`${table.securityDepositAmount} >= 0`
    ),
    check(
      "costumes_publish_status_valid",
      sql`${table.publishStatus} IN ('draft', 'published', 'archived')`
    ),
    index("costumes_publish_status_sort_created_idx").on(
      table.publishStatus,
      table.sortOrder,
      table.createdAt
    ),
    index("costumes_ip_series_idx").on(table.ipSeries),
    index("costumes_size_label_idx").on(table.sizeLabel),
  ]
);

export const costumeMedia = pgTable(
  "costume_media",
  {
    id: serial("id").primaryKey(),
    costumeId: integer("costume_id")
      .notNull()
      .references(() => costumes.id, { onDelete: "cascade" }),
    kind: text("kind").$type<CostumeMediaKind>().notNull(),
    objectKey: text("object_key").notNull(),
    publicUrl: text("public_url").notNull(),
    posterUrl: text("poster_url"),
    watermarked: boolean("watermarked").default(false).notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    width: integer("width"),
    height: integer("height"),
    sortOrder: integer("sort_order").default(0).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check("costume_media_kind_check", sql`${table.kind} IN ('gallery_photo', 'short_clip')`),
    check("costume_media_size_bytes_positive", sql`${table.sizeBytes} > 0`),
    index("costume_media_costume_kind_sort_idx").on(
      table.costumeId,
      table.kind,
      table.sortOrder,
      table.id
    ),
    uniqueIndex("costume_media_one_short_clip_per_costume_idx")
      .on(table.costumeId)
      .where(sql`${table.kind} = 'short_clip'`),
  ]
);

export const externalVideoLinks = pgTable(
  "external_video_links",
  {
    id: serial("id").primaryKey(),
    scope: text("scope").$type<ExternalVideoLinkScope>().notNull(),
    costumeId: integer("costume_id").references(() => costumes.id, {
      onDelete: "cascade",
    }),
    platform: text("platform").$type<VideoPlatform>().notNull(),
    title: text("title").notNull(),
    url: text("url").notNull(),
    shareToken: text("share_token").default("").notNull(),
    coverImageUrl: text("cover_image_url"),
    coverObjectKey: text("cover_object_key"),
    sortOrder: integer("sort_order").default(0).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check(
      "external_video_links_scope_check",
      sql`${table.scope} IN ('costume_showcase', 'costume_packing', 'global_packing')`
    ),
    check(
      "external_video_links_platform_check",
      sql`${table.platform} IN ('douyin', 'xiaohongshu')`
    ),
    check(
      "external_video_links_scope_costume_check",
      sql`(${table.scope} = 'global_packing' AND ${table.costumeId} IS NULL) OR (${table.scope} IN ('costume_showcase', 'costume_packing') AND ${table.costumeId} IS NOT NULL)`
    ),
    index("external_video_links_costume_scope_sort_idx").on(
      table.costumeId,
      table.scope,
      table.sortOrder,
      table.id
    ),
  ]
);

export const appSeedFlags = pgTable("app_seed_flags", {
  seedKey: text("seed_key").primaryKey(),
  seededAt: timestamp("seeded_at", { withTimezone: true }).defaultNow().notNull(),
});

export const ruleSections = pgTable(
  "rule_sections",
  {
    id: serial("id").primaryKey(),
    category: text("category").$type<RuleCategory>().notNull(),
    title: text("title").notNull(),
    items: jsonb("items").$type<string[]>().notNull(),
    isPublished: boolean("is_published").default(true).notNull(),
    sortOrder: integer("sort_order").default(0).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check(
      "rule_sections_category_check",
      sql`${table.category} IN ('hygiene','unboxing','deposit','cleaning','damage','overdue','other')`
    ),
    index("rule_sections_sort_idx").on(table.isPublished, table.sortOrder, table.id),
  ]
);

export const packingSteps = pgTable(
  "packing_steps",
  {
    id: serial("id").primaryKey(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    checklistTip: text("checklist_tip"),
    photos: jsonb("photos")
      .$type<PackingPhotoRecord[]>()
      .default(sql`'[]'::jsonb`)
      .notNull(),
    videoLinks: jsonb("video_links")
      .$type<PackingVideoLinkRecord[]>()
      .default(sql`'[]'::jsonb`)
      .notNull(),
    isPublished: boolean("is_published").default(true).notNull(),
    sortOrder: integer("sort_order").default(0).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("packing_steps_sort_idx").on(table.isPublished, table.sortOrder, table.id),
  ]
);

export const scheduleBlocks = pgTable(
  "schedule_blocks",
  {
    id: serial("id").primaryKey(),
    costumeId: integer("costume_id")
      .notNull()
      .references(() => costumes.id, { onDelete: "cascade" }),
    startDate: date("start_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }).notNull(),
    occupancyType: text("occupancy_type").$type<OccupancyType>().notNull(),
    renterLabel: text("renter_label").default("").notNull(),
    rentalStatus: text("rental_status").$type<RentalStatus>().notNull(),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check(
      "schedule_blocks_occupancy_type_check",
      sql`${table.occupancyType} IN ('rental', 'self_use')`
    ),
    check(
      "schedule_blocks_rental_status_check",
      sql`${table.rentalStatus} IN ('deposit_paid', 'security_paid', 'shipped', 'returned_inspecting', 'completed', 'issue_pending')`
    ),
    check("schedule_blocks_date_order", sql`${table.startDate} <= ${table.endDate}`),
    index("schedule_blocks_costume_dates_idx").on(
      table.costumeId,
      table.startDate,
      table.endDate
    ),
    index("schedule_blocks_status_start_idx").on(table.rentalStatus, table.startDate),
    index("schedule_blocks_dates_idx").on(table.startDate, table.endDate),
  ]
);

export type AdminUserRow = typeof adminUsers.$inferSelect;
export type AdminSessionRow = typeof adminSessions.$inferSelect;
export type OwnerProfileRow = typeof ownerProfile.$inferSelect;
export type CostumeRow = typeof costumes.$inferSelect;
export type CostumeMediaRow = typeof costumeMedia.$inferSelect;
export type ExternalVideoLinkRow = typeof externalVideoLinks.$inferSelect;
export type AppSeedFlagRow = typeof appSeedFlags.$inferSelect;
export type RuleSectionRow = typeof ruleSections.$inferSelect;
export type PackingStepRow = typeof packingSteps.$inferSelect;
export type ScheduleBlockRow = typeof scheduleBlocks.$inferSelect;
