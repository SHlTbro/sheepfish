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
import { createTestContext, type TestContext } from "./helpers/test-env";

describe("Health & Auth domain seam (real PostgreSQL)", () => {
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

    // Second bootstrap attempt with a different password must not clobber existing admin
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

    const badPass = await login({
      db: ctx.db,
      username: "owner",
      password: "wrong-password",
      sessionTtlDays: 7,
    });
    expect(badPass).toEqual({ ok: false, code: "INVALID_CREDENTIALS" });

    const badUser = await login({
      db: ctx.db,
      username: "nobody",
      password: "strong-password-42",
      sessionTtlDays: 7,
    });
    expect(badUser).toEqual({ ok: false, code: "INVALID_CREDENTIALS" });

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

    const afterLogout = await verifySession({ db: ctx.db, token: good.token });
    expect(afterLogout).toBeNull();
  });

  it("revokes all previously issued sessions and rotates token on password change", async () => {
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

    const wrongCurrent = await changePassword({
      db: ctx.db,
      adminUserId: sessionA.user.id,
      currentPassword: "not-the-password",
      newPassword: "new-password-5678",
      sessionTtlDays: 7,
    });
    expect(wrongCurrent).toEqual({ ok: false, code: "INVALID_CURRENT_PASSWORD" });

    const tooShort = await changePassword({
      db: ctx.db,
      adminUserId: sessionA.user.id,
      currentPassword: "old-password-1234",
      newPassword: "short",
      sessionTtlDays: 7,
    });
    expect(tooShort).toEqual({ ok: false, code: "WEAK_NEW_PASSWORD" });

    const changed = await changePassword({
      db: ctx.db,
      adminUserId: sessionA.user.id,
      currentPassword: "old-password-1234",
      newPassword: "new-password-5678",
      sessionTtlDays: 7,
    });
    expect(changed.ok).toBe(true);
    if (!changed.ok) return;

    // All sessions issued prior to password change must be immediately invalid
    expect(await verifySession({ db: ctx.db, token: sessionA.token })).toBeNull();
    expect(await verifySession({ db: ctx.db, token: sessionB.token })).toBeNull();
    // Newly rotated session must be valid
    expect((await verifySession({ db: ctx.db, token: changed.token }))?.username).toBe("owner");

    // Old password rejected, new password accepted
    expect(
      await login({
        db: ctx.db,
        username: "owner",
        password: "old-password-1234",
        sessionTtlDays: 7,
      })
    ).toEqual({ ok: false, code: "INVALID_CREDENTIALS" });

    const relogin = await login({
      db: ctx.db,
      username: "owner",
      password: "new-password-5678",
      sessionTtlDays: 7,
    });
    expect(relogin.ok).toBe(true);
  });
});
