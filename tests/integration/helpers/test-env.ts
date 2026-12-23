import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { sql } from "drizzle-orm";
import { createDatabase, type Database, type DatabaseHandle } from "@/db";
import { runMigrations } from "@/db/migrate";
import { LocalDiskStorageAdapter } from "@/storage/adapter";

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  process.env.DATABASE_URL ??
  "postgresql://sheepfish:sheepfish@127.0.0.1:5432/sheepfish_test";

export async function truncateAllTables(db: Database): Promise<void> {
  await db.execute(
    sql`TRUNCATE TABLE costume_media, external_video_links, costumes, admin_sessions, admin_users, owner_profile, rule_sections, packing_steps, app_seed_flags RESTART IDENTITY CASCADE`
  );
}

export async function truncateSlice1Tables(db: Database): Promise<void> {
  await truncateAllTables(db);
}

export async function makeTestPng(
  width = 64,
  height = 64,
  color = { r: 210, g: 80, b: 130 }
): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: color },
  })
    .png()
    .toBuffer();
}

export async function makeTestJpeg(
  width = 80,
  height = 80,
  color = { r: 40, g: 130, b: 220 }
): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: color },
  })
    .jpeg({ quality: 90 })
    .toBuffer();
}

export interface TestContext {
  handle: DatabaseHandle;
  db: Database;
  storageDir: string;
  storage: LocalDiskStorageAdapter;
  resetDb: () => Promise<void>;
  cleanup: () => Promise<void>;
}

export async function createTestContext(): Promise<TestContext> {
  const handle = createDatabase(TEST_DATABASE_URL);
  await runMigrations(handle.db);
  const storageDir = await fs.mkdtemp(path.join(os.tmpdir(), "sheepfish-test-storage-"));
  const storage = new LocalDiskStorageAdapter(storageDir);

  async function resetDb(): Promise<void> {
    await truncateSlice1Tables(handle.db);
  }

  async function cleanup(): Promise<void> {
    await handle.close();
    await fs.rm(storageDir, { recursive: true, force: true });
  }

  return {
    handle,
    db: handle.db,
    storageDir,
    storage,
    resetDb,
    cleanup,
  };
}
