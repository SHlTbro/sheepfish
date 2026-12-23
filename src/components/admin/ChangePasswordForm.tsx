"use client";

import { useState, type FormEvent } from "react";
import { CheckCircle2, KeyRound, Loader2 } from "lucide-react";

export function ChangePasswordForm() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setSuccess(null);

    if (newPassword.length < 8) {
      setError("新密码长度至少为 8 位");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("两次输入的新密码不一致");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/admin/auth/password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });

      const payload = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(payload?.error ?? "修改密码失败，请稍后重试");
        return;
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setSuccess("密码已修改，此前签发的所有旧登录会话已立即失效");
    } catch {
      setError("网络异常，修改密码失败");
    } finally {
      setSubmitting(false);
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
          新密码（至少 8 位）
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

      {error ? (
        <div
          role="alert"
          data-testid="password-error"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
        >
          {error}
        </div>
      ) : null}

      {success ? (
        <div
          role="status"
          data-testid="password-success"
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{success}</span>
        </div>
      ) : null}

      <button
        type="submit"
        disabled={submitting}
        data-testid="password-submit"
        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-sm font-semibold text-white transition hover:bg-[var(--accent-strong)] disabled:opacity-60 sm:w-auto"
      >
        {submitting ? (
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
