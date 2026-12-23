import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

import {
  RULE_CATEGORIES,
  VIDEO_PLATFORMS,
  type PackingPhotoRecord,
  type PackingVideoLinkRecord,
  type RuleCategory,
  type VideoPlatform,
} from "@/domain/rules-shared";

export { RULE_CATEGORIES, VIDEO_PLATFORMS };
export type {
  PackingPhotoRecord,
  PackingVideoLinkRecord,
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

export type AdminUserRow = typeof adminUsers.$inferSelect;
export type AdminSessionRow = typeof adminSessions.$inferSelect;
export type OwnerProfileRow = typeof ownerProfile.$inferSelect;
export type CostumeRow = typeof costumes.$inferSelect;
export type AppSeedFlagRow = typeof appSeedFlags.$inferSelect;
export type RuleSectionRow = typeof ruleSections.$inferSelect;
export type PackingStepRow = typeof packingSteps.$inferSelect;
