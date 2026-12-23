import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Sparkles } from "lucide-react";
import { getAuthenticatedAdminFromCookies } from "@/lib/admin-auth";
import { LoginForm } from "@/components/admin/LoginForm";

export const dynamic = "force-dynamic";

export default async function AdminLoginPage() {
  const admin = await getAuthenticatedAdminFromCookies();
  if (admin) {
    redirect("/admin");
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-[var(--canvas)] px-4 py-10">
      <div className="w-full max-w-sm">
        <Link
          href="/"
          className="mb-5 inline-flex min-h-10 items-center gap-1.5 text-xs font-medium text-[var(--muted)] hover:text-[var(--ink)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>返回前台次元衣橱</span>
        </Link>

        <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[0_14px_36px_rgba(30,25,36,0.06)] sm:p-7">
          <div className="mb-5 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-[var(--ink)]">博主管理后台</h1>
              <p className="text-xs text-[var(--muted)]">单管理员安全登录</p>
            </div>
          </div>

          <LoginForm />
        </section>
      </div>
    </main>
  );
}
