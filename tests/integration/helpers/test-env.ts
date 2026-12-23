import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { sql } from "drizzle-orm";
import { createDatabase, type Database, type DatabaseHandle } from "@/db";
import { runMigrations } from "@/db/migrate";
import { LocalDiskStorageAdapter } from "@/storage/adapter";

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  "postgresql://sheepfish:sheepfish@127.0.0.1:5432/sheepfish_test";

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
    await handle.db.execute(
      sql`TRUNCATE TABLE admin_sessions, admin_users, owner_profile RESTART IDENTITY CASCADE`
    );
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
