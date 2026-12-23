"use client";

import { useState, type FormEvent } from "react";
import { CheckCircle2, KeyRound, Loader2 } from "lucide-react";
import { z } from "zod";

const MIN_PASSWORD_LENGTH = 8;
const apiErrorSchema = z.object({ error: z.string().optional() });

type SubmitStatus =
  | { kind: "idle" }
  | { kind: "submitting" }
  | { kind: "error"; message: string }
  | { kind: "success"; message: string };

export function ChangePasswordForm() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [status, setStatus] = useState<SubmitStatus>({ kind: "idle" });

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status.kind === "submitting") return;

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setStatus({ kind: "error", message: `新密码长度至少为 ${MIN_PASSWORD_LENGTH} 位` });
      return;
    }
    if (newPassword !== confirmPassword) {
      setStatus({ kind: "error", message: "两次输入的新密码不一致" });
      return;
    }

    setStatus({ kind: "submitting" });
    try {
      const response = await fetch("/api/admin/auth/password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });

      const parsed = apiErrorSchema.safeParse(await response.json().catch(() => null));
      if (!response.ok) {
        setStatus({
          kind: "error",
          message: parsed.success && parsed.data.error ? parsed.data.error : "修改密码失败，请稍后重试",
        });
        return;
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setStatus({
        kind: "success",
        message: "密码已修改，此前签发的所有旧登录会话已立即失效",
      });
    } catch {
      setStatus({ kind: "error", message: "网络异常，修改密码失败" });
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-4 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs sm:p-6"
      noValidate
    >
      <div>
        <label htmlFor="current-password" className="block text-xs font-semibold text-[var(--ink)]">
          当前密码
        </label>
        <input
          id="current-password"
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          required
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          className="mt-1.5 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
        />
      </div>

      <div>
        <label htmlFor="new-password" className="block text-xs font-semibold text-[var(--ink)]">
          新密码（至少 {MIN_PASSWORD_LENGTH} 位）
        </label>
        <input
          id="new-password"
          name="newPassword"
          type="password"
          autoComplete="new-password"
          required
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          className="mt-1.5 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
        />
      </div>

      <div>
        <label htmlFor="confirm-password" className="block text-xs font-semibold text-[var(--ink)]">
          确认新密码
        </label>
        <input
          id="confirm-password"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          required
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          className="mt-1.5 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
        />
      </div>

      {status.kind === "error" ? (
        <div
          role="alert"
          data-testid="password-error"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
        >
          {status.message}
        </div>
      ) : null}

      {status.kind === "success" ? (
        <div
          role="status"
          data-testid="password-success"
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{status.message}</span>
        </div>
      ) : null}

      <button
        type="submit"
        disabled={status.kind === "submitting"}
        data-testid="password-submit"
        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-sm font-semibold text-white transition hover:bg-[var(--accent-strong)] disabled:opacity-60 sm:w-auto"
      >
        {status.kind === "submitting" ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>提交中...</span>
          </>
        ) : (
          <>
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            <span>确认修改密码</span>
          </>
        )}
      </button>
    </form>
  );
}
