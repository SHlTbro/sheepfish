CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE IF NOT EXISTS "schedule_blocks" (
  "id" serial PRIMARY KEY NOT NULL,
  "costume_id" integer NOT NULL REFERENCES "costumes"("id") ON DELETE cascade,
  "start_date" date NOT NULL,
  "end_date" date NOT NULL,
  "occupancy_type" text NOT NULL,
  "renter_label" text DEFAULT '' NOT NULL,
  "rental_status" text NOT NULL,
  "notes" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "schedule_blocks_occupancy_type_check" CHECK (
    "occupancy_type" IN ('rental', 'self_use')
  ),
  CONSTRAINT "schedule_blocks_rental_status_check" CHECK (
    "rental_status" IN (
      'deposit_paid',
      'security_paid',
      'shipped',
      'returned_inspecting',
      'completed',
      'issue_pending'
    )
  ),
  CONSTRAINT "schedule_blocks_date_order" CHECK ("start_date" <= "end_date"),
  CONSTRAINT "schedule_blocks_no_overlap" EXCLUDE USING gist (
    "costume_id" WITH =,
    daterange("start_date", "end_date", '[]') WITH &&
  )
);

CREATE INDEX IF NOT EXISTS "schedule_blocks_costume_dates_idx"
  ON "schedule_blocks" ("costume_id", "start_date", "end_date");

CREATE INDEX IF NOT EXISTS "schedule_blocks_status_start_idx"
  ON "schedule_blocks" ("rental_status", "start_date");

CREATE INDEX IF NOT EXISTS "schedule_blocks_dates_idx"
  ON "schedule_blocks" ("start_date", "end_date");
