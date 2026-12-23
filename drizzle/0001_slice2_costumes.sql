CREATE TABLE IF NOT EXISTS "costumes" (
  "id" serial PRIMARY KEY NOT NULL,
  "slug" text NOT NULL UNIQUE,
  "title" text NOT NULL,
  "character_name" text NOT NULL,
  "ip_series" text NOT NULL,
  "size_label" text NOT NULL,
  "base_rent_price" integer NOT NULL,
  "deposit_amount" integer NOT NULL,
  "security_deposit_amount" integer NOT NULL,
  "description_notes" text DEFAULT '' NOT NULL,
  "publish_status" text DEFAULT 'draft' NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "costumes_base_rent_price_non_negative" CHECK ("base_rent_price" >= 0),
  CONSTRAINT "costumes_deposit_amount_non_negative" CHECK ("deposit_amount" >= 0),
  CONSTRAINT "costumes_security_deposit_amount_non_negative" CHECK ("security_deposit_amount" >= 0),
  CONSTRAINT "costumes_publish_status_valid" CHECK ("publish_status" IN ('draft', 'published', 'archived'))
);

CREATE INDEX IF NOT EXISTS "costumes_publish_status_sort_created_idx"
  ON "costumes" ("publish_status", "sort_order", "created_at");

CREATE INDEX IF NOT EXISTS "costumes_ip_series_idx"
  ON "costumes" ("ip_series");

CREATE INDEX IF NOT EXISTS "costumes_size_label_idx"
  ON "costumes" ("size_label");
