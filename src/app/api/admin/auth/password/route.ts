import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { changePassword, MIN_PASSWORD_LENGTH } from "@/domain/auth";
import { attachSessionCookie, requireAdminApi } from "@/lib/admin-auth";
import { getRuntime } from "@/lib/runtime";
import { extractZodFieldIssues, noNulString, parseJsonBody } from "@/lib/validation";

const changePasswordBodySchema = z.object({
  currentPassword: noNulString().min(1, "请输入当前密码"),
  newPassword: noNulString().min(
    MIN_PASSWORD_LENGTH,
    `新密码长度至少为 ${MIN_PASSWORD_LENGTH} 位`
  ),
});

export async function POST(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }

  const body = await parseJsonBody(request);
  if (!body.ok) {
    return body.response;
  }

  const parsed = changePasswordBodySchema.safeParse(body.data);
  if (!parsed.success) {
    const issues = extractZodFieldIssues(parsed.error);
    const firstMsg = Object.values(issues)[0] ?? "密码格式不符合要求";
    return NextResponse.json({ error: firstMsg, issues }, { status: 400 });
  }

  const runtime = await getRuntime();
  const result = await changePassword({
    db: runtime.db,
    adminUserId: auth.admin.id,
    currentSessionId: auth.admin.sessionId,
    currentPassword: parsed.data.currentPassword,
    newPassword: parsed.data.newPassword,
    sessionTtlDays: runtime.env.sessionTtlDays,
  });

  if (!result.ok) {
    switch (result.code) {
      case "INVALID_CURRENT_PASSWORD":
        return NextResponse.json(
          { error: "当前密码不正确", issues: { currentPassword: "当前密码不正确" } },
          { status: 400 }
        );
      case "WEAK_NEW_PASSWORD":
        return NextResponse.json(
          {
            error: `新密码长度至少为 ${MIN_PASSWORD_LENGTH} 位`,
            issues: { newPassword: `新密码长度至少为 ${MIN_PASSWORD_LENGTH} 位` },
          },
          { status: 400 }
        );
      case "USER_NOT_FOUND":
      case "SESSION_REVOKED":
        return NextResponse.json(
          { error: "会话已失效，请重新登录" },
          { status: 401 }
        );
      default: {
        const _exhaustive: never = result.code;
        return _exhaustive;
      }
    }
  }

  const response = NextResponse.json({ ok: true }, { status: 200 });
  attachSessionCookie({
    response,
    request,
    env: runtime.env,
    token: result.token,
    expiresAt: result.expiresAt,
  });
  return response;
}
