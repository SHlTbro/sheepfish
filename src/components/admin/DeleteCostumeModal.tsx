"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Loader2, Trash2, X } from "lucide-react";
import {
  adminCostumeDeleteResponseSchema,
  type SerializableAdminCostume,
} from "@/lib/costume-shared";

interface DeleteCostumeModalProps {
  costume: Pick<SerializableAdminCostume, "id" | "title" | "characterName" | "slug">;
  onClose: () => void;
  onDeleted: (deletedId: number) => void;
}

export function DeleteCostumeModal({
  costume,
  onClose,
  onDeleted,
}: DeleteCostumeModalProps) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !deleting) {
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [deleting, onClose]);

  async function handleConfirmDelete() {
    if (deleting) return;
    setDeleting(true);
    setError(null);

    try {
      const response = await fetch(`/api/admin/costumes/${costume.id}`, {
        method: "DELETE",
      });
      const parsed = adminCostumeDeleteResponseSchema.safeParse(
        await response.json().catch(() => null)
      );

      if (!response.ok || !parsed.success || !parsed.data.ok) {
        setError(
          parsed.success && parsed.data.error
            ? parsed.data.error
            : "删除失败，请稍后重试"
        );
        return;
      }

      onDeleted(costume.id);
    } catch {
      setError("网络异常，删除操作未完成");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-costume-modal-title"
      data-testid="delete-costume-modal"
      onClick={(event) => {
        if (event.target === event.currentTarget && !deleting) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-md rounded-t-3xl bg-[var(--surface)] p-5 shadow-2xl sm:rounded-3xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="delete-costume-modal-title"
                className="text-base font-bold text-[var(--ink)]"
              >
                确认删除服装套组？
              </h2>
              <p className="mt-0.5 text-xs text-[var(--muted)]">
                删除后不可恢复，前台与后台列表将立即移除该套服装。
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={deleting}
            onClick={onClose}
            aria-label="关闭删除确认框"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border)] text-[var(--muted)] transition hover:bg-[var(--canvas)] hover:text-[var(--ink)] disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 min-w-0 rounded-2xl border border-rose-100 bg-rose-50/60 px-4 py-3">
          <p className="text-xs text-rose-700">即将删除以下服装：</p>
          <p
            data-testid="delete-costume-modal-name"
            className="mt-1 break-all text-sm font-bold text-[var(--ink)] sm:break-words"
          >
            {costume.title}
          </p>
          <p className="mt-0.5 break-all text-xs text-[var(--muted)] sm:break-words">
            角色：{costume.characterName} · slug：{costume.slug}
          </p>
        </div>

        {error ? (
          <div
            role="alert"
            data-testid="delete-costume-modal-error"
            className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
          >
            {error}
          </div>
        ) : null}

        <div className="mt-5 grid grid-cols-2 gap-3">
          <button
            type="button"
            disabled={deleting}
            onClick={onClose}
            data-testid="delete-costume-cancel"
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-4 text-sm font-semibold text-[var(--ink)] transition hover:bg-stone-100 disabled:opacity-50"
          >
            取消
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={handleConfirmDelete}
            data-testid="delete-costume-confirm"
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 text-sm font-semibold text-white transition hover:bg-rose-700 disabled:opacity-60"
          >
            {deleting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>删除中...</span>
              </>
            ) : (
              <>
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>确认删除</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
