"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpenCheck,
  CalendarClock,
  ExternalLink,
  KeyRound,
  LogOut,
  PackageCheck,
  Shirt,
  Sparkles,
  UserRoundCog,
} from "lucide-react";

interface AdminShellProps {
  username: string;
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { href: "/admin", label: "名片与联系", mobileLabel: "名片", icon: UserRoundCog },
  { href: "/admin/costumes", label: "服装衣橱", mobileLabel: "衣橱", icon: Shirt },
  { href: "/admin/schedule", label: "排期日历", mobileLabel: "排期", icon: CalendarClock },
  { href: "/admin/rules", label: "租衣规则", mobileLabel: "规则", icon: BookOpenCheck },
  { href: "/admin/packing", label: "返还打包", mobileLabel: "打包", icon: PackageCheck },
  { href: "/admin/security", label: "账号安全", mobileLabel: "安全", icon: KeyRound },
] as const;

function isNavItemActive(pathname: string, href: string): boolean {
  if (href === "/admin") {
    return pathname === "/admin";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AdminShell({ username, children }: AdminShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    setLogoutError(null);
    try {
      const response = await fetch("/api/admin/auth/logout", { method: "POST" });
      if (!response.ok) {
        setLogoutError("退出登录失败，请稍后重试");
        return;
      }
      router.replace("/admin/login");
      router.refresh();
    } catch {
      setLogoutError("网络异常，退出登录失败");
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="min-h-dvh bg-[var(--canvas)] pb-20 md:flex md:pb-0">
      <aside className="hidden w-60 shrink-0 flex-col border-r border-[var(--border)] bg-[var(--surface)] p-5 md:flex">
        <div className="flex items-center gap-2.5 border-b border-[var(--border)] pb-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-[var(--ink)]">羊鱼管理台</p>
            <p className="truncate text-xs text-[var(--muted)]">管理员：{username}</p>
          </div>
        </div>

        <nav aria-label="后台导航" className="mt-4 flex-1 space-y-1.5">
          {NAV_ITEMS.map((item) => {
            const active = isNavItemActive(pathname, item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex min-h-11 items-center gap-2.5 rounded-xl px-3.5 text-sm font-medium transition ${
                  active
                    ? "bg-[var(--accent-soft)] text-[var(--accent-strong)]"
                    : "text-[var(--muted)] hover:bg-[var(--canvas)] hover:text-[var(--ink)]"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="space-y-2 border-t border-[var(--border)] pt-4">
          <Link
            href="/"
            className="flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] px-3 text-xs font-semibold text-[var(--ink)] transition hover:bg-[var(--canvas)]"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            <span>查看前台衣橱</span>
          </Link>
          <button
            type="button"
            disabled={loggingOut}
            onClick={handleLogout}
            data-testid="admin-logout-desktop"
            className="flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{loggingOut ? "退出中..." : "退出登录"}</span>
          </button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface)]/95 px-4 py-3 backdrop-blur-xs md:hidden">
          <div className="flex min-w-0 items-center gap-2">
            <Sparkles className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
            <span className="truncate text-sm font-bold text-[var(--ink)]">
              羊鱼管理台 · {username}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Link
              href="/"
              className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 text-xs font-medium text-[var(--ink)]"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              <span>前台</span>
            </Link>
            <button
              type="button"
              disabled={loggingOut}
              onClick={handleLogout}
              data-testid="admin-logout-mobile"
              className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/70 px-2.5 text-xs font-semibold text-rose-700 disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{loggingOut ? "退出中" : "退出"}</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-4xl px-4 py-5 sm:px-6 sm:py-8">
          {logoutError ? (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
            >
              {logoutError}
            </div>
          ) : null}
          {children}
        </main>
      </div>

      <nav
        aria-label="移动端后台导航"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t border-[var(--border)] bg-[var(--surface)] px-1 py-1.5 md:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const active = isNavItemActive(pathname, item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-label={item.label}
              className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 text-[10px] font-semibold leading-tight ${
                active ? "bg-[var(--accent-soft)] text-[var(--accent-strong)]" : "text-[var(--muted)]"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="max-w-full truncate">{item.mobileLabel}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
