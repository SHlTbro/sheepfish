import crypto from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import type { Database } from "@/db";
import { adminSessions, adminUsers } from "@/db/schema";

const SCRYPT_KEY_LENGTH = 64;
export const MIN_PASSWORD_LENGTH = 8;
const DUMMY_PASSWORD_HASH = hashPassword("dummy-timing-guard-password");

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEY_LENGTH).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(params: { password: string; storedHash: string }): boolean {
  const parts = params.storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }
  const salt = parts[1];
  const expectedHex = parts[2];
  if (!salt || !expectedHex) {
    return false;
  }
  const actual = crypto.scryptSync(params.password, salt, SCRYPT_KEY_LENGTH);
  const expected = Buffer.from(expectedHex, "hex");
  if (actual.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(actual, expected);
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function hashSessionToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function buildSessionPayload(sessionTtlDays: number, now = new Date()) {
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(now.getTime() + sessionTtlDays * 24 * 60 * 60 * 1000);
  return { token, tokenHash, expiresAt };
}

export interface AuthenticatedAdmin {
  id: number;
  username: string;
  sessionId: number;
}

export type LoginResult =
  | {
      ok: true;
      token: string;
      expiresAt: Date;
      user: { id: number; username: string };
    }
  | { ok: false; code: "INVALID_CREDENTIALS" };

export type ChangePasswordResult =
  | { ok: true; token: string; expiresAt: Date }
  | {
      ok: false;
      code:
        | "INVALID_CURRENT_PASSWORD"
        | "WEAK_NEW_PASSWORD"
        | "USER_NOT_FOUND"
        | "SESSION_REVOKED";
    };

export async function ensureBootstrapAdmin(params: {
  db: Database;
  username: string;
  password: string | undefined;
}): Promise<{ created: boolean }> {
  const existing = await params.db.select({ id: adminUsers.id }).from(adminUsers).limit(1);
  if (existing.length > 0) {
    return { created: false };
  }

  if (!params.password || params.password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(
      "ADMIN_BOOTSTRAP_PASSWORD (>= 8 chars) is required on first startup when no admin user exists."
    );
  }

  const username = params.username.trim();
  const passwordHash = hashPassword(params.password);
  const inserted = await params.db
    .insert(adminUsers)
    .values({ username, passwordHash })
    .onConflictDoNothing()
    .returning({ id: adminUsers.id });

  return { created: inserted.length > 0 };
}

export async function login(params: {
  db: Database;
  username: string;
  password: string;
  sessionTtlDays: number;
}): Promise<LoginResult> {
  if (params.username.includes("\0") || params.password.includes("\0")) {
    return { ok: false, code: "INVALID_CREDENTIALS" };
  }
  const normalizedUsername = params.username.trim();

  return params.db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(adminUsers)
      .where(eq(adminUsers.username, normalizedUsername))
      .for("update")
      .limit(1);

    const user = rows[0];
    if (!user) {
      verifyPassword({ password: params.password, storedHash: DUMMY_PASSWORD_HASH });
      return { ok: false, code: "INVALID_CREDENTIALS" };
    }

    if (!verifyPassword({ password: params.password, storedHash: user.passwordHash })) {
      return { ok: false, code: "INVALID_CREDENTIALS" };
    }

    const session = buildSessionPayload(params.sessionTtlDays);
    await tx.insert(adminSessions).values({
      tokenHash: session.tokenHash,
      adminUserId: user.id,
      expiresAt: session.expiresAt,
    });

    return {
      ok: true,
      token: session.token,
      expiresAt: session.expiresAt,
      user: { id: user.id, username: user.username },
    };
  });
}

export async function verifySession(params: {
  db: Database;
  token: string | undefined;
}): Promise<AuthenticatedAdmin | null> {
  if (!params.token || params.token.trim().length === 0 || params.token.includes("\0")) {
    return null;
  }

  const tokenHash = hashSessionToken(params.token);
  const now = new Date();
  const rows = await params.db
    .select({
      sessionId: adminSessions.id,
      id: adminUsers.id,
      username: adminUsers.username,
    })
    .from(adminSessions)
    .innerJoin(adminUsers, eq(adminSessions.adminUserId, adminUsers.id))
    .where(
      and(
        eq(adminSessions.tokenHash, tokenHash),
        isNull(adminSessions.revokedAt),
        gt(adminSessions.expiresAt, now)
      )
    )
    .limit(1);

  return rows[0] ?? null;
}

export async function logout(params: { db: Database; token: string | undefined }): Promise<void> {
  if (!params.token || params.token.trim().length === 0 || params.token.includes("\0")) {
    return;
  }
  const tokenHash = hashSessionToken(params.token);
  await params.db
    .update(adminSessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(adminSessions.tokenHash, tokenHash), isNull(adminSessions.revokedAt)));
}

export async function changePassword(params: {
  db: Database;
  adminUserId: number;
  currentSessionId?: number;
  currentPassword: string;
  newPassword: string;
  sessionTtlDays: number;
}): Promise<ChangePasswordResult> {
  if (
    params.newPassword.length < MIN_PASSWORD_LENGTH ||
    params.newPassword.includes("\0") ||
    params.currentPassword.includes("\0")
  ) {
    return { ok: false, code: "WEAK_NEW_PASSWORD" };
  }

  return params.db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(adminUsers)
      .where(eq(adminUsers.id, params.adminUserId))
      .for("update")
      .limit(1);

    const user = rows[0];
    if (!user) {
      return { ok: false, code: "USER_NOT_FOUND" };
    }

    const now = new Date();
    if (params.currentSessionId !== undefined) {
      const callerSession = await tx
        .select({ id: adminSessions.id })
        .from(adminSessions)
        .where(
          and(
            eq(adminSessions.id, params.currentSessionId),
            eq(adminSessions.adminUserId, user.id),
            isNull(adminSessions.revokedAt),
            gt(adminSessions.expiresAt, now)
          )
        )
        .limit(1);
      if (!callerSession[0]) {
        return { ok: false, code: "SESSION_REVOKED" };
      }
    }

    if (!verifyPassword({ password: params.currentPassword, storedHash: user.passwordHash })) {
      return { ok: false, code: "INVALID_CURRENT_PASSWORD" };
    }

    const nextHash = hashPassword(params.newPassword);
    const nextSession = buildSessionPayload(params.sessionTtlDays, now);

    await tx
      .update(adminUsers)
      .set({ passwordHash: nextHash, updatedAt: now })
      .where(eq(adminUsers.id, user.id));

    await tx
      .update(adminSessions)
      .set({ revokedAt: now })
      .where(and(eq(adminSessions.adminUserId, user.id), isNull(adminSessions.revokedAt)));

    await tx.insert(adminSessions).values({
      tokenHash: nextSession.tokenHash,
      adminUserId: user.id,
      expiresAt: nextSession.expiresAt,
    });

    return { ok: true, token: nextSession.token, expiresAt: nextSession.expiresAt };
  });
}
