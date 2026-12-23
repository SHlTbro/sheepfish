import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { changePassword } from "@/domain/auth";
import { attachSessionCookie, requireAdminApi } from "@/lib/admin-auth";
import { getRuntime } from "@/lib/runtime";

const changePasswordBodySchema = z.object({
  currentPassword: z.string().min(1, "请输入当前密码"),
  newPassword: z.string().min(8, "新密码长度至少为 8 位"),
});

export async function POST(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "请求体格式无效" }, { status: 400 });
  }

  const parsed = changePasswordBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstMsg = parsed.error.issues[0]?.message ?? "密码格式不符合要求";
    return NextResponse.json({ error: firstMsg }, { status: 400 });
  }

  const runtime = await getRuntime();
  const result = await changePassword({
    db: runtime.db,
    adminUserId: auth.admin.id,
    currentPassword: parsed.data.currentPassword,
    newPassword: parsed.data.newPassword,
    sessionTtlDays: runtime.env.sessionTtlDays,
  });

  if (!result.ok) {
    switch (result.code) {
      case "INVALID_CURRENT_PASSWORD":
        return NextResponse.json({ error: "当前密码不正确" }, { status: 400 });
      case "WEAK_NEW_PASSWORD":
        return NextResponse.json({ error: "新密码长度至少为 8 位" }, { status: 400 });
      case "USER_NOT_FOUND":
        return NextResponse.json({ error: "管理员账号不存在" }, { status: 401 });
      default: {
        const _exhaustive: never = result.code;
        return _exhaustive;
      }
    }
  }

  const response = NextResponse.json({ ok: true }, { status: 200 });
  attachSessionCookie(response, runtime.env, result.token, result.expiresAt);
  return response;
}
