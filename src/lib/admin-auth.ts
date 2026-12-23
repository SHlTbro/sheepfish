import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse, type NextRequest } from "next/server";
import { verifySession, type AuthenticatedAdmin } from "@/domain/auth";
import type { AppEnv } from "@/lib/env";
import { getRuntime } from "@/lib/runtime";

export function attachSessionCookie(
  response: NextResponse,
  env: AppEnv,
  token: string,
  expiresAt: Date
): void {
  response.cookies.set(env.sessionCookieName, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.cookieSecure,
    path: "/",
    expires: expiresAt,
  });
}

export function clearSessionCookie(response: NextResponse, env: AppEnv): void {
  response.cookies.set(env.sessionCookieName, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: env.cookieSecure,
    path: "/",
    maxAge: 0,
  });
}

export async function getAuthenticatedAdminFromCookies(): Promise<AuthenticatedAdmin | null> {
  const runtime = await getRuntime();
  const cookieStore = await cookies();
  const token = cookieStore.get(runtime.env.sessionCookieName)?.value;
  return verifySession({ db: runtime.db, token });
}

export async function requireAdminPage(): Promise<AuthenticatedAdmin> {
  const admin = await getAuthenticatedAdminFromCookies();
  if (!admin) {
    redirect("/admin/login");
  }
  return admin;
}

export type AdminApiAuthResult =
  | { ok: true; admin: AuthenticatedAdmin; token: string }
  | { ok: false; response: NextResponse };

export async function requireAdminApi(request: NextRequest): Promise<AdminApiAuthResult> {
  const runtime = await getRuntime();
  const token = request.cookies.get(runtime.env.sessionCookieName)?.value;
  const admin = await verifySession({ db: runtime.db, token });
  if (!admin || !token) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "未登录或会话已失效，请重新登录" },
        { status: 401 }
      ),
    };
  }
  return { ok: true, admin, token };
}
