import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse, type NextRequest } from "next/server";
import { verifySession, type AuthenticatedAdmin } from "@/domain/auth";
import type { AppEnv } from "@/lib/env";
import { getRuntime } from "@/lib/runtime";

export function resolveCookieSecure(params: { env: AppEnv; request: NextRequest }): boolean {
  switch (params.env.cookieSecureMode) {
    case "true":
      return true;
    case "false":
      return false;
    case "auto": {
      const forwardedProto = params.request.headers
        .get("x-forwarded-proto")
        ?.split(",")[0]
        ?.trim()
        .toLowerCase();
      if (forwardedProto) {
        return forwardedProto === "https";
      }
      return params.request.nextUrl.protocol === "https:";
    }
    default: {
      const _exhaustive: never = params.env.cookieSecureMode;
      return _exhaustive;
    }
  }
}

export function attachSessionCookie(params: {
  response: NextResponse;
  request: NextRequest;
  env: AppEnv;
  token: string;
  expiresAt: Date;
}): void {
  params.response.cookies.set(params.env.sessionCookieName, params.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: resolveCookieSecure({ env: params.env, request: params.request }),
    path: "/",
    expires: params.expiresAt,
  });
}

export function clearSessionCookie(params: {
  response: NextResponse;
  request: NextRequest;
  env: AppEnv;
}): void {
  params.response.cookies.set(params.env.sessionCookieName, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: resolveCookieSecure({ env: params.env, request: params.request }),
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
