import path from "node:path";
import { z } from "zod";

const cookieSecureSchema = z.enum(["auto", "true", "false"]).default("auto");
const storageDriverSchema = z.enum(["local", "s3"]).default("local");

const baseEnvSchema = z.object({
  DATABASE_URL: z
    .string()
    .min(1)
    .default("postgresql://sheepfish:sheepfish@127.0.0.1:5432/sheepfish_dev"),
  ADMIN_BOOTSTRAP_USERNAME: z.string().trim().min(1).default("admin"),
  ADMIN_BOOTSTRAP_PASSWORD: z
    .string()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined))
    .refine(
      (v) => v === undefined || v.length >= 8,
      "ADMIN_BOOTSTRAP_PASSWORD must be at least 8 characters when set"
    ),
  COOKIE_SECURE: cookieSecureSchema,
  SESSION_COOKIE_NAME: z.string().min(1).default("sheepfish_admin_session"),
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(14),
});

const localStorageEnvSchema = z.object({
  LOCAL_STORAGE_DIR: z.string().min(1).default("./uploads"),
});

const s3StorageEnvSchema = z.object({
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

export type CookieSecureMode = z.infer<typeof cookieSecureSchema>;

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
  adminBootstrapPassword: string | undefined;
  cookieSecureMode: CookieSecureMode;
  sessionCookieName: string;
  sessionTtlDays: number;
  storage: StorageConfig;
}

export function parseEnv(raw: Record<string, string | undefined> = process.env): AppEnv {
  const base = baseEnvSchema.parse(raw);
  const driver = storageDriverSchema.parse(raw.STORAGE_DRIVER);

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
    cookieSecureMode: base.COOKIE_SECURE,
    sessionCookieName: base.SESSION_COOKIE_NAME,
    sessionTtlDays: base.SESSION_TTL_DAYS,
    storage,
  };
}
