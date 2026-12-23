import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";
import { parseEnv } from "@/lib/env";

export type Database = NodePgDatabase<typeof schema>;

export interface DatabaseHandle {
  db: Database;
  pool: Pool;
  close: () => Promise<void>;
}

export function createDatabase(connectionString?: string): DatabaseHandle {
  const url = connectionString ?? parseEnv().databaseUrl;
  const pool = new Pool({
    connectionString: url,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });
  const db = drizzle(pool, { schema });
  return {
    db,
    pool,
    close: async () => {
      await pool.end();
    },
  };
}

const globalForDb = globalThis as {
  __sheepfishDbHandle?: DatabaseHandle;
};

export function getDatabaseHandle(): DatabaseHandle {
  if (!globalForDb.__sheepfishDbHandle) {
    globalForDb.__sheepfishDbHandle = createDatabase();
  }
  return globalForDb.__sheepfishDbHandle;
}

export function getDb(): Database {
  return getDatabaseHandle().db;
}
