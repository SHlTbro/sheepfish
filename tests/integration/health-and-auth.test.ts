import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDatabase } from "@/db";
import { checkDatabaseHealth } from "@/domain/health";
import {
  changePassword,
  ensureBootstrapAdmin,
  login,
  logout,
  verifySession,
} from "@/domain/auth";
import { parseEnv } from "@/lib/env";
import { createTestContext, type TestContext } from "./helpers/test-env";

describe("Health, Env & Auth domain seam (real PostgreSQL)", () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  beforeEach(async () => {
    await ctx.resetDb();
  });

  afterAll(async () => {
    await ctx.cleanup();
  });

  it("fails fast on invalid STORAGE_DRIVER and requires explicit bootstrap password on empty DB", async () => {
    expect(() => parseEnv({ STORAGE_DRIVER: "oss" })).toThrow();
    expect(() => parseEnv({ STORAGE_DRIVER: "S3" })).toThrow();
    expect(parseEnv({}).adminBootstrapPassword).toBeUndefined();

    await expect(
      ensureBootstrapAdmin({ db: ctx.db, username: "admin", password: undefined })
    ).rejects.toThrow("ADMIN_BOOTSTRAP_PASSWORD");
  });

  it("reports healthy against a live PostgreSQL database and unhealthy when unreachable", async () => {
    const live = await checkDatabaseHealth(ctx.db);
    expect(live).toEqual({ ok: true, database: "connected" });

    const brokenHandle = createDatabase(
      "postgresql://sheepfish:sheepfish@127.0.0.1:1/nonexistent"
    );
    try {
      const dead = await checkDatabaseHealth(brokenHandle.db);
      expect(dead.ok).toBe(false);
      expect(dead.database).toBe("disconnected");
    } finally {
      await brokenHandle.close();
    }
  });

  it("bootstraps admin idempotently without overwriting an existing password", async () => {
    await ensureBootstrapAdmin({
      db: ctx.db,
      username: "admin",
      password: "initial-password-123",
    });

    const firstLogin = await login({
      db: ctx.db,
      username: "admin",
      password: "initial-password-123",
      sessionTtlDays: 7,
    });
    expect(firstLogin.ok).toBe(true);

    await ensureBootstrapAdmin({
      db: ctx.db,
      username: "admin",
      password: "different-password-999",
    });

    const stillOriginal = await login({
      db: ctx.db,
      username: "admin",
      password: "initial-password-123",
      sessionTtlDays: 7,
    });
    expect(stillOriginal.ok).toBe(true);

    const clobberAttempt = await login({
      db: ctx.db,
      username: "admin",
      password: "different-password-999",
      sessionTtlDays: 7,
    });
    expect(clobberAttempt).toEqual({ ok: false, code: "INVALID_CREDENTIALS" });
  });

  it("creates verifiable sessions on login, rejects bad credentials, and revokes on logout", async () => {
    await ensureBootstrapAdmin({
      db: ctx.db,
      username: "owner",
      password: "strong-password-42",
    });

    expect(
      await login({
        db: ctx.db,
        username: "owner",
        password: "wrong-password",
        sessionTtlDays: 7,
      })
    ).toEqual({ ok: false, code: "INVALID_CREDENTIALS" });

    expect(
      await login({
        db: ctx.db,
        username: "nobody",
        password: "strong-password-42",
        sessionTtlDays: 7,
      })
    ).toEqual({ ok: false, code: "INVALID_CREDENTIALS" });

    const good = await login({
      db: ctx.db,
      username: "owner",
      password: "strong-password-42",
      sessionTtlDays: 7,
    });
    expect(good.ok).toBe(true);
    if (!good.ok) return;

    const verified = await verifySession({ db: ctx.db, token: good.token });
    expect(verified?.username).toBe("owner");

    await logout({ db: ctx.db, token: good.token });
    expect(await verifySession({ db: ctx.db, token: good.token })).toBeNull();
  });

  it("serializes concurrent password rotations and concurrent logins against rotation", async () => {
    await ensureBootstrapAdmin({
      db: ctx.db,
      username: "owner",
      password: "old-password-1234",
    });

    const sessionA = await login({
      db: ctx.db,
      username: "owner",
      password: "old-password-1234",
      sessionTtlDays: 7,
    });
    const sessionB = await login({
      db: ctx.db,
      username: "owner",
      password: "old-password-1234",
      sessionTtlDays: 7,
    });
    expect(sessionA.ok && sessionB.ok).toBe(true);
    if (!sessionA.ok || !sessionB.ok) return;

    const verifiedA = await verifySession({ db: ctx.db, token: sessionA.token });
    const verifiedB = await verifySession({ db: ctx.db, token: sessionB.token });
    expect(verifiedA && verifiedB).toBeTruthy();
    if (!verifiedA || !verifiedB) return;

    const [rotA, rotB] = await Promise.all([
      changePassword({
        db: ctx.db,
        adminUserId: verifiedA.id,
        currentSessionId: verifiedA.sessionId,
        currentPassword: "old-password-1234",
        newPassword: "new-password-AAAA",
        sessionTtlDays: 7,
      }),
      changePassword({
        db: ctx.db,
        adminUserId: verifiedB.id,
        currentSessionId: verifiedB.sessionId,
        currentPassword: "old-password-1234",
        newPassword: "new-password-BBBB",
        sessionTtlDays: 7,
      }),
    ]);

    const okCount = [rotA, rotB].filter((r) => r.ok).length;
    expect(okCount).toBe(1);

    const winner = rotA.ok ? { res: rotA, pass: "new-password-AAAA" } : { res: rotB, pass: "new-password-BBBB" };
    if (!winner.res.ok) return;
    const winnerVerified = await verifySession({ db: ctx.db, token: winner.res.token });
    expect(winnerVerified).not.toBeNull();
    if (!winnerVerified) return;

    const [rotation, ...staleLogins] = await Promise.all([
      changePassword({
        db: ctx.db,
        adminUserId: winnerVerified.id,
        currentSessionId: winnerVerified.sessionId,
        currentPassword: winner.pass,
        newPassword: "final-password-ZZZZ",
        sessionTtlDays: 7,
      }),
      ...Array.from({ length: 4 }, () =>
        login({
          db: ctx.db,
          username: "owner",
          password: winner.pass,
          sessionTtlDays: 7,
        })
      ),
    ]);
    expect(rotation.ok).toBe(true);
    for (const stale of staleLogins) {
      if (stale.ok) {
        expect(await verifySession({ db: ctx.db, token: stale.token })).toBeNull();
      }
    }
  });
});
