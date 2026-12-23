import { sql } from "drizzle-orm";
import type { Database } from "@/db";

export type HealthCheckResult =
  | { ok: true; database: "connected" }
  | { ok: false; database: "disconnected"; error: string };

export async function checkDatabaseHealth(db: Database): Promise<HealthCheckResult> {
  try {
    await db.execute(sql`SELECT 1`);
    return { ok: true, database: "connected" };
  } catch (err: unknown) {
    return {
      ok: false,
      database: "disconnected",
      error: err instanceof Error ? err.message : "Database unavailable",
    };
  }
}
