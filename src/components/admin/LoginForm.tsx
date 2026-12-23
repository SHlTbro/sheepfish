"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2, LockKeyhole } from "lucide-react";
import { z } from "zod";

const apiErrorSchema = z.object({ error: z.string().optional() });

type FormStatus =
  | { kind: "idle" }
  | { kind: "submitting" }
  | { kind: "error"; message: string };

export function LoginForm() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<FormStatus>({ kind: "idle" });

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status.kind === "submitting") return;
    setStatus({ kind: "submitting" });

    try {
      const response = await fetch("/api/admin/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      const parsed = apiErrorSchema.safeParse(await response.json().catch(() => null));
      if (!response.ok) {
        setStatus({
          kind: "error",
          message: parsed.success && parsed.data.error ? parsed.data.error : "登录失败，请检查账号或密码",
        });
        return;
      }

      router.replace("/admin");
      router.refresh();
    } catch {
      setStatus({ kind: "error", message: "网络连接异常，请稍后重试" });
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <div>
        <label htmlFor="admin-username" className="block text-xs font-semibold text-[var(--ink)]">
          管理员账号
        </label>
        <input
          id="admin-username"
          name="username"
          type="text"
          autoComplete="username"
          required
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="请输入账号"
          className="mt-1.5 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] outline-none transition focus:border-[var(--accent)] focus:bg-white"
        />
      </div>

      <div>
        <label htmlFor="admin-password" className="block text-xs font-semibold text-[var(--ink)]">
          密码
        </label>
        <input
          id="admin-password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="请输入密码"
          className="mt-1.5 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] outline-none transition focus:border-[var(--accent)] focus:bg-white"
        />
      </div>

      {status.kind === "error" ? (
        <div
          role="alert"
          data-testid="login-error"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
        >
          {status.message}
        </div>
      ) : null}

      <button
        type="submit"
        disabled={status.kind === "submitting"}
        data-testid="login-submit"
        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white transition hover:bg-[var(--accent-strong)] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {status.kind === "submitting" ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>登录中...</span>
          </>
        ) : (
          <>
            <LockKeyhole className="h-4 w-4" aria-hidden="true" />
            <span>登录管理工作台</span>
          </>
        )}
      </button>
    </form>
  );
}
