import { createDatabase, type Database, type DatabaseHandle } from "@/db";
import { runMigrations } from "@/db/migrate";
import { ensureBootstrapAdmin } from "@/domain/auth";
import { ensureDefaultProfile } from "@/domain/profile";
import { ensureDefaultRulesAndPacking } from "@/domain/rules";
import { parseEnv, type AppEnv } from "@/lib/env";
import { createStorageAdapter, type ObjectStorageAdapter } from "@/storage/adapter";

export interface AppRuntime {
  env: AppEnv;
  db: Database;
  dbHandle: DatabaseHandle;
  storage: ObjectStorageAdapter;
}

const globalForRuntime = globalThis as {
  __sheepfishRuntimePromise?: Promise<AppRuntime>;
  __sheepfishRuntime?: AppRuntime;
};

async function initRuntime(): Promise<AppRuntime> {
  const env = parseEnv();
  const dbHandle = createDatabase(env.databaseUrl);
  const storage = createStorageAdapter(env.storage);

  try {
    await runMigrations(dbHandle.db);
    await ensureBootstrapAdmin({
      db: dbHandle.db,
      username: env.adminBootstrapUsername,
      password: env.adminBootstrapPassword,
    });
    await ensureDefaultProfile(dbHandle.db);
    await ensureDefaultRulesAndPacking(dbHandle.db);
  } catch (err: unknown) {
    await dbHandle.close().catch(() => undefined);
    throw err;
  }

  const runtime: AppRuntime = {
    env,
    db: dbHandle.db,
    dbHandle,
    storage,
  };
  globalForRuntime.__sheepfishRuntime = runtime;
  return runtime;
}

export function getRuntime(): Promise<AppRuntime> {
  if (!globalForRuntime.__sheepfishRuntimePromise) {
    globalForRuntime.__sheepfishRuntimePromise = initRuntime().catch((err: unknown) => {
      globalForRuntime.__sheepfishRuntimePromise = undefined;
      throw err;
    });
  }
  return globalForRuntime.__sheepfishRuntimePromise;
}

export async function resetRuntimeForTests(): Promise<void> {
  const existing = globalForRuntime.__sheepfishRuntime;
  globalForRuntime.__sheepfishRuntimePromise = undefined;
  globalForRuntime.__sheepfishRuntime = undefined;
  if (existing) {
    await existing.dbHandle.close().catch(() => undefined);
  }
}
