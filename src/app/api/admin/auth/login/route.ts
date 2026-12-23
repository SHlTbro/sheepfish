import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { login } from "@/domain/auth";
import { attachSessionCookie } from "@/lib/admin-auth";
import { getRuntime } from "@/lib/runtime";

const loginBodySchema = z.object({
  username: z.string().trim().min(1, "请输入管理员账号"),
  password: z.string().min(1, "请输入管理员密码"),
});

export async function POST(request: NextRequest): Promise<NextResponse> {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "请求体格式无效" }, { status: 400 });
  }

  const parsed = loginBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstMsg = parsed.error.issues[0]?.message ?? "请填写完整的账号与密码";
    return NextResponse.json({ error: firstMsg }, { status: 400 });
  }

  const runtime = await getRuntime();
  const result = await login({
    db: runtime.db,
    username: parsed.data.username,
    password: parsed.data.password,
    sessionTtlDays: runtime.env.sessionTtlDays,
  });

  if (!result.ok) {
    return NextResponse.json({ error: "账号或密码错误" }, { status: 401 });
  }

  const response = NextResponse.json(
    { ok: true, user: result.user },
    { status: 200 }
  );
  attachSessionCookie(response, runtime.env, result.token, result.expiresAt);
  return response;
}
