CREATE TABLE IF NOT EXISTS "admin_users" (
  "id" serial PRIMARY KEY NOT NULL,
  "username" text NOT NULL UNIQUE,
  "password_hash" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "admin_sessions" (
  "id" serial PRIMARY KEY NOT NULL,
  "token_hash" text NOT NULL UNIQUE,
  "admin_user_id" integer NOT NULL REFERENCES "admin_users"("id") ON DELETE cascade,
  "expires_at" timestamp with time zone NOT NULL,
  "revoked_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "admin_sessions_admin_user_id_idx"
  ON "admin_sessions" ("admin_user_id");

CREATE TABLE IF NOT EXISTS "owner_profile" (
  "id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
  "display_name" text NOT NULL,
  "douyin_handle" text DEFAULT '' NOT NULL,
  "avatar_url" text,
  "avatar_object_key" text,
  "announcement" text,
  "qq_number" text DEFAULT '' NOT NULL,
  "wechat_id" text DEFAULT '' NOT NULL,
  "qq_qr_url" text,
  "qq_qr_object_key" text,
  "wechat_qr_url" text,
  "wechat_qr_object_key" text,
  "default_watermark_text" text DEFAULT '' NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "owner_profile_singleton" CHECK ("id" = 1)
);
