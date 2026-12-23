import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { login } from "@/domain/auth";
import { attachSessionCookie } from "@/lib/admin-auth";
import { getRuntime } from "@/lib/runtime";
import { extractZodFieldIssues, noNulString, parseJsonBody } from "@/lib/validation";

const loginBodySchema = z.object({
  username: noNulString().trim().min(1, "请输入管理员账号"),
  password: noNulString().min(1, "请输入管理员密码"),
});

export async function POST(request: NextRequest): Promise<NextResponse> {
  const body = await parseJsonBody(request);
  if (!body.ok) {
    return body.response;
  }

  const parsed = loginBodySchema.safeParse(body.data);
  if (!parsed.success) {
    const issues = extractZodFieldIssues(parsed.error);
    const firstMsg = Object.values(issues)[0] ?? "请填写完整的账号与密码";
    return NextResponse.json({ error: firstMsg, issues }, { status: 400 });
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

  const response = NextResponse.json({ ok: true, user: result.user }, { status: 200 });
  attachSessionCookie({
    response,
    request,
    env: runtime.env,
    token: result.token,
    expiresAt: result.expiresAt,
  });
  return response;
}
