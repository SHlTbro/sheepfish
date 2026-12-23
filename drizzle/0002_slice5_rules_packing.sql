CREATE TABLE IF NOT EXISTS "app_seed_flags" (
  "seed_key" text PRIMARY KEY NOT NULL,
  "seeded_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "rule_sections" (
  "id" serial PRIMARY KEY NOT NULL,
  "category" text NOT NULL,
  "title" text NOT NULL,
  "items" jsonb NOT NULL,
  "is_published" boolean DEFAULT true NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "rule_sections_category_check" CHECK (
    "category" IN ('hygiene', 'unboxing', 'deposit', 'cleaning', 'damage', 'overdue', 'other')
  )
);

CREATE INDEX IF NOT EXISTS "rule_sections_sort_idx"
  ON "rule_sections" ("is_published", "sort_order", "id");

CREATE TABLE IF NOT EXISTS "packing_steps" (
  "id" serial PRIMARY KEY NOT NULL,
  "title" text NOT NULL,
  "description" text NOT NULL,
  "checklist_tip" text,
  "photos" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "video_links" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "is_published" boolean DEFAULT true NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "packing_steps_sort_idx"
  ON "packing_steps" ("is_published", "sort_order", "id");
