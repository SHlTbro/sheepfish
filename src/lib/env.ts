import path from "node:path";
import { z } from "zod";

const baseEnvSchema = z.object({
  DATABASE_URL: z
    .string()
    .min(1)
    .default("postgresql://sheepfish:sheepfish@127.0.0.1:5432/sheepfish_dev"),
  ADMIN_BOOTSTRAP_USERNAME: z.string().trim().min(1).default("admin"),
  ADMIN_BOOTSTRAP_PASSWORD: z
    .string()
    .min(8, "ADMIN_BOOTSTRAP_PASSWORD must be at least 8 characters")
    .default("sheepfish-dev-admin"),
  COOKIE_SECURE: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
  SESSION_COOKIE_NAME: z.string().min(1).default("sheepfish_admin_session"),
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(14),
});

const localStorageEnvSchema = z.object({
  STORAGE_DRIVER: z.literal("local").default("local"),
  LOCAL_STORAGE_DIR: z.string().min(1).default("./uploads"),
});

const s3StorageEnvSchema = z.object({
  STORAGE_DRIVER: z.literal("s3"),
  S3_ENDPOINT: z.string().url(),
  S3_REGION: z.string().min(1).default("auto"),
  S3_BUCKET: z.string().min(1),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  S3_PUBLIC_BASE_URL: z.string().url(),
  S3_FORCE_PATH_STYLE: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});

export type StorageConfig =
  | {
      kind: "local";
      localStorageDir: string;
    }
  | {
      kind: "s3";
      endpoint: string;
      region: string;
      bucket: string;
      accessKeyId: string;
      secretAccessKey: string;
      publicBaseUrl: string;
      forcePathStyle: boolean;
    };

export interface AppEnv {
  databaseUrl: string;
  adminBootstrapUsername: string;
  adminBootstrapPassword: string;
  cookieSecure: boolean;
  sessionCookieName: string;
  sessionTtlDays: number;
  storage: StorageConfig;
}

export function parseEnv(raw: Record<string, string | undefined> = process.env): AppEnv {
  const base = baseEnvSchema.parse(raw);
  const driver = raw.STORAGE_DRIVER ?? "local";

  let storage: StorageConfig;
  if (driver === "s3") {
    const s3 = s3StorageEnvSchema.parse(raw);
    storage = {
      kind: "s3",
      endpoint: s3.S3_ENDPOINT,
      region: s3.S3_REGION,
      bucket: s3.S3_BUCKET,
      accessKeyId: s3.S3_ACCESS_KEY_ID,
      secretAccessKey: s3.S3_SECRET_ACCESS_KEY,
      publicBaseUrl: s3.S3_PUBLIC_BASE_URL.replace(/\/+$/, ""),
      forcePathStyle: s3.S3_FORCE_PATH_STYLE,
    };
  } else {
    const local = localStorageEnvSchema.parse({
      STORAGE_DRIVER: "local",
      LOCAL_STORAGE_DIR: raw.LOCAL_STORAGE_DIR,
    });
    storage = {
      kind: "local",
      localStorageDir: path.resolve(process.cwd(), local.LOCAL_STORAGE_DIR),
    };
  }

  return {
    databaseUrl: base.DATABASE_URL,
    adminBootstrapUsername: base.ADMIN_BOOTSTRAP_USERNAME,
    adminBootstrapPassword: base.ADMIN_BOOTSTRAP_PASSWORD,
    cookieSecure: base.COOKIE_SECURE,
    sessionCookieName: base.SESSION_COOKIE_NAME,
    sessionTtlDays: base.SESSION_TTL_DAYS,
    storage,
  };
}
