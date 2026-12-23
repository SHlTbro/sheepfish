import { NextResponse, type NextRequest } from "next/server";
import { logout } from "@/domain/auth";
import { clearSessionCookie } from "@/lib/admin-auth";
import { getRuntime } from "@/lib/runtime";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const runtime = await getRuntime();
  const token = request.cookies.get(runtime.env.sessionCookieName)?.value;
  await logout({ db: runtime.db, token });

  const response = NextResponse.json({ ok: true }, { status: 200 });
  clearSessionCookie({ response, request, env: runtime.env });
  return response;
}
