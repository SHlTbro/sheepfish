import { requireAdminPage } from "@/lib/admin-auth";
import { ChangePasswordForm } from "@/components/admin/ChangePasswordForm";

export const dynamic = "force-dynamic";

export default async function AdminSecurityPage() {
  await requireAdminPage();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[var(--ink)]">账号安全与密码管理</h1>
        <p className="mt-1 text-xs text-[var(--muted)] sm:text-sm">
          修改密码后会立即撤销此前在所有设备上登录的旧会话，确保后台仅由你本人访问。
        </p>
      </div>
      <ChangePasswordForm />
    </div>
  );
}
