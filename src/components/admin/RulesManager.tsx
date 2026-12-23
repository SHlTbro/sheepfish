"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Pencil,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { z } from "zod";
import {
  RULE_CATEGORIES,
  RULE_CATEGORY_LABELS,
  ruleCategorySchema,
  type RuleCategory,
} from "@/domain/rules-shared";
import {
  computeNextSortOrder,
  computeSwapSortOrders,
  parseSortOrderInput,
  sortByOrderAndId,
} from "@/lib/admin-order";
import { ConfirmModal } from "@/components/admin/ConfirmModal";

const adminRuleWireSchema = z.object({
  id: z.number(),
  category: ruleCategorySchema,
  title: z.string(),
  items: z.array(z.string()),
  isPublished: z.boolean(),
  sortOrder: z.number(),
});

export type SerializableAdminRule = z.infer<typeof adminRuleWireSchema>;

interface RulesManagerProps {
  initialRules: SerializableAdminRule[];
}

const ruleSaveResponseSchema = z.object({
  error: z.string().optional(),
  rule: adminRuleWireSchema.optional(),
});

const deleteResponseSchema = z.object({
  ok: z.boolean().optional(),
  error: z.string().optional(),
});

type RuleDraft = ({ mode: "create" } | { mode: "edit"; id: number }) & {
  category: RuleCategory;
  title: string;
  items: string[];
  isPublished: boolean;
  sortOrder: number;
};

export function RulesManager({ initialRules }: RulesManagerProps) {
  const router = useRouter();
  const [rules, setRules] = useState<SerializableAdminRule[]>(() =>
    sortByOrderAndId(initialRules)
  );
  const [draft, setDraft] = useState<RuleDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SerializableAdminRule | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    setRules(sortByOrderAndId(initialRules));
  }, [initialRules]);

  function openCreateForm() {
    setFormError(null);
    setStatusMessage(null);
    setDraft({
      mode: "create",
      category: "other",
      title: "",
      items: [""],
      isPublished: true,
      sortOrder: computeNextSortOrder(rules),
    });
  }

  function openEditForm(rule: SerializableAdminRule) {
    setFormError(null);
    setStatusMessage(null);
    setDraft({
      mode: "edit",
      id: rule.id,
      category: rule.category,
      title: rule.title,
      items: rule.items.length > 0 ? [...rule.items] : [""],
      isPublished: rule.isPublished,
      sortOrder: rule.sortOrder,
    });
  }

  async function handleSubmitDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || saving) return;
    setSaving(true);
    setFormError(null);
    setStatusMessage(null);

    const payload = {
      category: draft.category,
      title: draft.title,
      items: draft.items.map((item) => item.trim()).filter((item) => item.length > 0),
      isPublished: draft.isPublished,
      sortOrder: Number.isFinite(draft.sortOrder) ? draft.sortOrder : 0,
    };

    try {
      const endpoint =
        draft.mode === "edit" ? `/api/admin/rules/${draft.id}` : "/api/admin/rules";
      const method = draft.mode === "edit" ? "PUT" : "POST";

      const response = await fetch(endpoint, {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const parsed = ruleSaveResponseSchema.safeParse(await response.json().catch(() => null));
      if (!response.ok || !parsed.success || !parsed.data.rule) {
        setFormError(
          parsed.success && parsed.data.error ? parsed.data.error : "保存失败，请检查规则内容"
        );
        return;
      }

      const saved = parsed.data.rule;
      setRules((prev) => {
        const filtered = prev.filter((item) => item.id !== saved.id);
        return sortByOrderAndId([...filtered, saved]);
      });
      setDraft(null);
      setStatusMessage(
        draft.mode === "edit" ? `已更新规则「${saved.title}」` : `已新增规则「${saved.title}」`
      );
      router.refresh();
    } catch {
      setFormError("网络异常，未能保存规则");
    } finally {
      setSaving(false);
    }
  }

  async function handleTogglePublish(rule: SerializableAdminRule) {
    if (busyId !== null) return;
    setBusyId(rule.id);
    setStatusMessage(null);
    setFormError(null);
    try {
      const response = await fetch(`/api/admin/rules/${rule.id}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          category: rule.category,
          title: rule.title,
          items: rule.items,
          isPublished: !rule.isPublished,
          sortOrder: rule.sortOrder,
        }),
      });
      const parsed = ruleSaveResponseSchema.safeParse(await response.json().catch(() => null));
      if (!response.ok || !parsed.success || !parsed.data.rule) {
        setFormError(parsed.success && parsed.data.error ? parsed.data.error : "切换状态失败");
        return;
      }
      const updated = parsed.data.rule;
      setRules((prev) =>
        sortByOrderAndId(prev.map((item) => (item.id === updated.id ? updated : item)))
      );
      setStatusMessage(
        updated.isPublished
          ? `已重新发布规则「${updated.title}」`
          : `已停用规则「${updated.title}」（前台已隐藏）`
      );
      router.refresh();
    } catch {
      setFormError("网络异常，切换展示状态失败");
    } finally {
      setBusyId(null);
    }
  }

  async function handleMove(index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    const current = rules[index];
    const neighbor = rules[targetIndex];
    if (!current || !neighbor || busyId !== null) return;

    setBusyId(current.id);
    setStatusMessage(null);
    setFormError(null);

    const { nextCurrentOrder, nextNeighborOrder } = computeSwapSortOrders({
      currentOrder: current.sortOrder,
      neighborOrder: neighbor.sortOrder,
      direction,
    });

    try {
      const [resA, resB] = await Promise.all([
        fetch(`/api/admin/rules/${current.id}`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            category: current.category,
            title: current.title,
            items: current.items,
            isPublished: current.isPublished,
            sortOrder: nextCurrentOrder,
          }),
        }),
        fetch(`/api/admin/rules/${neighbor.id}`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            category: neighbor.category,
            title: neighbor.title,
            items: neighbor.items,
            isPublished: neighbor.isPublished,
            sortOrder: nextNeighborOrder,
          }),
        }),
      ]);

      const parsedA = ruleSaveResponseSchema.safeParse(await resA.json().catch(() => null));
      const parsedB = ruleSaveResponseSchema.safeParse(await resB.json().catch(() => null));
      if (!resA.ok || !resB.ok || !parsedA.success || !parsedB.success || !parsedA.data.rule || !parsedB.data.rule) {
        setFormError("调整排序失败，请刷新重试");
        router.refresh();
        return;
      }

      const updatedA = parsedA.data.rule;
      const updatedB = parsedB.data.rule;
      setRules((prev) =>
        sortByOrderAndId(
          prev.map((item) => {
            if (item.id === updatedA.id) return updatedA;
            if (item.id === updatedB.id) return updatedB;
            return item;
          })
        )
      );
      setStatusMessage("已更新规则排序");
      router.refresh();
    } catch {
      setFormError("网络异常，排序更新失败");
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const response = await fetch(`/api/admin/rules/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const parsed = deleteResponseSchema.safeParse(await response.json().catch(() => null));
      if (!response.ok || !parsed.success || !parsed.data.ok) {
        setDeleteError(parsed.success && parsed.data.error ? parsed.data.error : "删除失败，请重试");
        return;
      }
      const deletedTitle = deleteTarget.title;
      const deletedId = deleteTarget.id;
      setRules((prev) => prev.filter((item) => item.id !== deletedId));
      if (draft?.mode === "edit" && draft.id === deletedId) {
        setDraft(null);
      }
      setDeleteTarget(null);
      setStatusMessage(`已删除规则「${deletedTitle}」`);
      router.refresh();
    } catch {
      setDeleteError("网络异常，删除失败");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-[var(--ink)]">租衣规则卡片管理</h1>
          <p className="mt-1 text-xs text-[var(--muted)] sm:text-sm">
            结构化维护定金、押金、卫生声明、开箱视频与赔偿条款，停用的卡片不会在前台展示。
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateForm}
          data-testid="add-rule-button"
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white transition hover:bg-[var(--accent-strong)]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>新增规则卡片</span>
        </button>
      </div>

      {statusMessage ? (
        <div
          role="status"
          data-testid="rules-status-banner"
          className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-700"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1 break-all sm:break-words">{statusMessage}</span>
        </div>
      ) : null}

      {formError && !draft ? (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700"
        >
          {formError}
        </div>
      ) : null}

      {draft ? (
        <form
          onSubmit={handleSubmitDraft}
          noValidate
          data-testid="rule-editor-form"
          className="space-y-4 rounded-3xl border border-[var(--accent)]/40 bg-[var(--surface)] p-5 shadow-xs sm:p-6"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
            <h2 className="text-base font-bold text-[var(--ink)]">
              {draft.mode === "edit" ? "编辑规则卡片" : "新增规则卡片"}
            </h2>
            <button
              type="button"
              onClick={() => {
                setDraft(null);
                setFormError(null);
              }}
              aria-label="关闭编辑表单"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border)] text-[var(--muted)] hover:bg-[var(--canvas)] hover:text-[var(--ink)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="rule-category" className="block text-xs font-semibold text-[var(--ink)]">
                规则分类 *
              </label>
              <select
                id="rule-category"
                value={draft.category}
                onChange={(e) => {
                  const parsed = ruleCategorySchema.safeParse(e.target.value);
                  if (parsed.success) {
                    setDraft((prev) => (prev ? { ...prev, category: parsed.data } : prev));
                  }
                }}
                className="mt-1.5 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
              >
                {RULE_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {RULE_CATEGORY_LABELS[category]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="rule-sort-order" className="block text-xs font-semibold text-[var(--ink)]">
                排序值（越小越靠前）
              </label>
              <input
                id="rule-sort-order"
                type="number"
                min={0}
                max={9999}
                value={draft.sortOrder}
                onChange={(e) =>
                  setDraft((prev) =>
                    prev ? { ...prev, sortOrder: parseSortOrderInput(e.target.value) } : prev
                  )
                }
                className="mt-1.5 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
              />
            </div>
          </div>

          <div>
            <label htmlFor="rule-title" className="block text-xs font-semibold text-[var(--ink)]">
              规则卡片标题 *
            </label>
            <input
              id="rule-title"
              type="text"
              maxLength={80}
              value={draft.title}
              onChange={(e) =>
                setDraft((prev) => (prev ? { ...prev, title: e.target.value } : prev))
              }
              placeholder="例如：定金锁档与改期跑单规则"
              className="mt-1.5 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
            />
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--ink)]">条款要点列表 *</span>
              <button
                type="button"
                onClick={() =>
                  setDraft((prev) => (prev ? { ...prev, items: [...prev.items, ""] } : prev))
                }
                data-testid="add-rule-item-button"
                className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--canvas)] px-2.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)] hover:text-[var(--accent-strong)]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>添加要点</span>
              </button>
            </div>

            {draft.items.map((itemText, idx) => (
              <div key={idx} className="flex items-start gap-2">
                <textarea
                  rows={2}
                  maxLength={300}
                  aria-label={`规则要点 ${idx + 1}`}
                  data-testid={`rule-item-input-${idx}`}
                  value={itemText}
                  onChange={(e) =>
                    setDraft((prev) => {
                      if (!prev) return prev;
                      const nextItems = [...prev.items];
                      nextItems[idx] = e.target.value;
                      return { ...prev, items: nextItems };
                    })
                  }
                  placeholder={`输入第 ${idx + 1} 条规则说明`}
                  className="block min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3 py-2 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
                />
                {draft.items.length > 1 ? (
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) =>
                        prev
                          ? { ...prev, items: prev.items.filter((_, itemIdx) => itemIdx !== idx) }
                          : prev
                      )
                    }
                    aria-label={`删除第 ${idx + 1} 条要点`}
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            ))}
          </div>

          <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-2xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 py-2.5 text-sm font-medium text-[var(--ink)]">
            <input
              id="rule-published"
              type="checkbox"
              checked={draft.isPublished}
              onChange={(e) =>
                setDraft((prev) => (prev ? { ...prev, isPublished: e.target.checked } : prev))
              }
              data-testid="rule-published-checkbox"
              className="h-4 w-4 accent-[var(--accent)]"
            />
            <span>前台公开展示（取消勾选则仅后台可见）</span>
          </label>

          {formError ? (
            <div
              role="alert"
              data-testid="rule-form-error"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
            >
              {formError}
            </div>
          ) : null}

          <div className="flex flex-col gap-2.5 sm:flex-row">
            <button
              type="submit"
              disabled={saving}
              data-testid="save-rule-button"
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-sm font-semibold text-white transition hover:bg-[var(--accent-strong)] disabled:opacity-60 sm:flex-none"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>保存中...</span>
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" aria-hidden="true" />
                  <span>保存规则卡片</span>
                </>
              )}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setDraft(null);
                setFormError(null);
              }}
              data-testid="cancel-rule-button"
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[var(--border)] px-5 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--canvas)]"
            >
              取消
            </button>
          </div>
        </form>
      ) : null}

      {rules.length === 0 ? (
        <div
          data-testid="admin-rules-empty"
          className="rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-6 py-12 text-center"
        >
          <p className="text-sm font-semibold text-[var(--ink)]">当前暂无租衣规则卡片</p>
          <p className="mt-1 text-xs text-[var(--muted)]">
            点击右上角「新增规则卡片」即可重新添加公开或草稿条款。
          </p>
        </div>
      ) : (
        <div className="space-y-3" data-testid="admin-rules-list">
          {rules.map((rule, index) => (
            <article
              key={rule.id}
              data-testid={`admin-rule-card-${rule.id}`}
              className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-xs sm:p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-strong)]">
                      {RULE_CATEGORY_LABELS[rule.category]}
                    </span>
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        rule.isPublished
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-zinc-100 text-zinc-600"
                      }`}
                    >
                      {rule.isPublished ? "已发布" : "已停用"}
                    </span>
                    <span className="text-[11px] text-[var(--muted)]">排序 {rule.sortOrder}</span>
                  </div>
                  <h2 className="text-base font-bold text-[var(--ink)] break-words">
                    {rule.title}
                  </h2>
                </div>
              </div>

              <ul className="mt-3 space-y-1.5 text-xs leading-relaxed text-[var(--muted)] sm:text-sm">
                {rule.items.map((text, itemIdx) => (
                  <li key={itemIdx} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
                    <span className="min-w-0 flex-1 break-words">{text}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3">
                <button
                  type="button"
                  onClick={() => openEditForm(rule)}
                  data-testid={`edit-rule-${rule.id}`}
                  className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3 text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)] hover:text-[var(--accent-strong)]"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>编辑</span>
                </button>
                <button
                  type="button"
                  disabled={busyId === rule.id}
                  onClick={() => handleTogglePublish(rule)}
                  data-testid={`toggle-rule-${rule.id}`}
                  className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3 text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)] disabled:opacity-50"
                >
                  {rule.isPublished ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>停用</span>
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>发布</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={index === 0 || busyId !== null}
                  onClick={() => handleMove(index, -1)}
                  aria-label={`上移规则 ${rule.title}`}
                  className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-2.5 text-xs font-semibold text-[var(--ink)] disabled:opacity-40"
                >
                  <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={index === rules.length - 1 || busyId !== null}
                  onClick={() => handleMove(index, 1)}
                  aria-label={`下移规则 ${rule.title}`}
                  className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-2.5 text-xs font-semibold text-[var(--ink)] disabled:opacity-40"
                >
                  <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteError(null);
                    setDeleteTarget(rule);
                  }}
                  data-testid={`delete-rule-${rule.id}`}
                  className="ml-auto inline-flex min-h-9 items-center gap-1 rounded-xl px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>删除</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <ConfirmModal
        open={deleteTarget !== null}
        title="确认删除规则卡片"
        itemTitle={deleteTarget?.title ?? ""}
        description="删除后不可恢复，前台将不再展示该规则卡片。如需临时隐藏，也可以选择「停用」。"
        pending={deleting}
        error={deleteError}
        onCancel={() => {
          if (!deleting) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
