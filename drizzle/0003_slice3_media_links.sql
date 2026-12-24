CREATE TABLE IF NOT EXISTS "costume_media" (
  "id" serial PRIMARY KEY NOT NULL,
  "costume_id" integer NOT NULL REFERENCES "costumes"("id") ON DELETE CASCADE,
  "kind" text NOT NULL,
  "object_key" text NOT NULL,
  "public_url" text NOT NULL,
  "poster_url" text,
  "watermarked" boolean DEFAULT false NOT NULL,
  "mime_type" text NOT NULL,
  "size_bytes" integer NOT NULL,
  "width" integer,
  "height" integer,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "costume_media_kind_check" CHECK ("kind" IN ('gallery_photo', 'short_clip')),
  CONSTRAINT "costume_media_size_bytes_positive" CHECK ("size_bytes" > 0)
);

CREATE INDEX IF NOT EXISTS "costume_media_costume_kind_sort_idx"
  ON "costume_media" ("costume_id", "kind", "sort_order", "id");

CREATE UNIQUE INDEX IF NOT EXISTS "costume_media_one_short_clip_per_costume_idx"
  ON "costume_media" ("costume_id")
  WHERE ("kind" = 'short_clip');

CREATE TABLE IF NOT EXISTS "external_video_links" (
  "id" serial PRIMARY KEY NOT NULL,
  "scope" text NOT NULL,
  "costume_id" integer REFERENCES "costumes"("id") ON DELETE CASCADE,
  "platform" text NOT NULL,
  "title" text NOT NULL,
  "url" text NOT NULL,
  "share_token" text DEFAULT '' NOT NULL,
  "cover_image_url" text,
  "cover_object_key" text,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "external_video_links_scope_check" CHECK (
    "scope" IN ('costume_showcase', 'costume_packing', 'global_packing')
  ),
  CONSTRAINT "external_video_links_platform_check" CHECK (
    "platform" IN ('douyin', 'xiaohongshu')
  ),
  CONSTRAINT "external_video_links_scope_costume_check" CHECK (
    ("scope" = 'global_packing' AND "costume_id" IS NULL)
    OR ("scope" IN ('costume_showcase', 'costume_packing') AND "costume_id" IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS "external_video_links_costume_scope_sort_idx"
  ON "external_video_links" ("costume_id", "scope", "sort_order", "id");
