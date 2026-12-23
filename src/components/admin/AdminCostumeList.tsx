"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpDown,
  ExternalLink,
  Pencil,
  Plus,
  Search,
  Shirt,
  Trash2,
} from "lucide-react";
import type { CostumePublishStatus } from "@/db/schema";
import {
  COSTUME_PUBLISH_STATUS_META,
  type SerializableAdminCostume,
} from "@/lib/costume-shared";
import { DeleteCostumeModal } from "@/components/admin/DeleteCostumeModal";

interface AdminCostumeListProps {
  initialCostumes: SerializableAdminCostume[];
}

type StatusFilter = "all" | CostumePublishStatus;

const STATUS_TABS: ReadonlyArray<{ value: StatusFilter; label: string }> = [
  { value: "all", label: "全部" },
  { value: "published", label: "已上架" },
  { value: "draft", label: "草稿" },
  { value: "archived", label: "已下架" },
];

export function AdminCostumeList({ initialCostumes }: AdminCostumeListProps) {
  const router = useRouter();
  const [costumes, setCostumes] = useState<SerializableAdminCostume[]>(initialCostumes);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<SerializableAdminCostume | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    setCostumes(initialCostumes);
  }, [initialCostumes]);

  const counts = useMemo(() => {
    const result = { all: costumes.length, draft: 0, published: 0, archived: 0 };
    for (const item of costumes) {
      result[item.publishStatus] += 1;
    }
    return result;
  }, [costumes]);

  const filteredCostumes = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    return costumes.filter((item) => {
      if (statusFilter !== "all" && item.publishStatus !== statusFilter) {
        return false;
      }
      if (!normalizedQuery) return true;
      return (
        item.title.toLowerCase().includes(normalizedQuery) ||
        item.characterName.toLowerCase().includes(normalizedQuery) ||
        item.ipSeries.toLowerCase().includes(normalizedQuery) ||
        item.slug.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [costumes, searchQuery, statusFilter]);

  function handleDeleted(deletedId: number) {
    const removed = costumes.find((item) => item.id === deletedId);
    setCostumes((prev) => prev.filter((item) => item.id !== deletedId));
    setDeleteTarget(null);
    setFeedback(removed ? `已删除服装「${removed.title}」` : "已删除服装套组");
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-[var(--ink)]">服装衣橱管理</h1>
          <p className="mt-1 text-xs text-[var(--muted)] sm:text-sm">
            管理全部 Cos 服套组的上架状态、价格、尺码与排序；仅「已上架」套组对前台公开可见。
          </p>
        </div>
        <Link
          href="/admin/costumes/new"
          data-testid="admin-new-costume-link"
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white shadow-xs transition hover:bg-[var(--accent-strong)]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>新增服装套组</span>
        </Link>
      </div>

      {feedback ? (
        <div
          role="status"
          data-testid="admin-costume-feedback"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700"
        >
          {feedback}
        </div>
      ) : null}

      <div className="space-y-3 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-xs sm:p-5">
        <div
          role="tablist"
          aria-label="按状态筛选服装"
          className="grid grid-cols-4 gap-1.5 rounded-2xl bg-[var(--canvas)] p-1"
        >
          {STATUS_TABS.map((tab) => {
            const active = statusFilter === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`admin-status-filter-${tab.value}`}
                onClick={() => setStatusFilter(tab.value)}
                className={`min-h-10 rounded-xl px-2 text-xs font-semibold transition ${
                  active
                    ? "bg-[var(--surface)] text-[var(--accent-strong)] shadow-xs"
                    : "text-[var(--muted)] hover:text-[var(--ink)]"
                }`}
              >
                <span>{tab.label}</span>
                <span className="ml-1 text-[11px] opacity-75">({counts[tab.value]})</span>
              </button>
            );
          })}
        </div>

        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="搜索角色名、所属作品、标题或 slug..."
            aria-label="搜索后台服装"
            data-testid="admin-costume-search"
            className="block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] pr-3.5 pl-10 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
          />
        </div>
      </div>

      {filteredCostumes.length === 0 ? (
        <div
          data-testid="admin-costumes-empty"
          className="rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-6 py-12 text-center"
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <Shirt className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-3 text-base font-semibold text-[var(--ink)]">
            {costumes.length === 0 ? "衣橱里还没有服装套组" : "没有符合当前筛选条件的服装"}
          </h2>
          <p className="mx-auto mt-1.5 max-w-sm text-xs leading-relaxed text-[var(--muted)]">
            {costumes.length === 0
              ? "点击上方「新增服装套组」录入第一套 Cos 服，支持先保存草稿再上架。"
              : "试试切换状态标签或清空搜索关键词。"}
          </p>
        </div>
      ) : (
        <ul className="space-y-3" data-testid="admin-costume-list">
          {filteredCostumes.map((item) => {
            const statusMeta = COSTUME_PUBLISH_STATUS_META[item.publishStatus];
            return (
              <li
                key={item.id}
                data-testid={`admin-costume-item-${item.slug}`}
                className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-xs sm:p-5"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        data-testid={`admin-costume-status-${item.slug}`}
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusMeta.badgeClass}`}
                      >
                        {statusMeta.label}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--canvas)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--muted)]">
                        <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                        <span>排序 {item.sortOrder}</span>
                      </span>
                      <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-strong)]">
                        {item.sizeLabel}
                      </span>
                    </div>

                    <div className="min-w-0">
                      <h2 className="break-words text-base font-bold text-[var(--ink)]">
                        {item.title}
                      </h2>
                      <p className="mt-0.5 break-words text-xs text-[var(--muted)]">
                        角色：{item.characterName} · 作品：{item.ipSeries} · slug：{item.slug}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--ink)]">
                      <span>
                        基础租金：<strong className="text-[var(--accent-strong)]">¥{item.baseRentPrice}</strong>
                      </span>
                      <span>定金：¥{item.depositAmount}</span>
                      <span>押金：¥{item.securityDepositAmount}</span>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2 pt-1 sm:pt-0">
                    {item.publishStatus === "published" ? (
                      <Link
                        href={`/costumes/${item.slug}`}
                        className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3 text-xs font-semibold text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent-strong)]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>预览</span>
                      </Link>
                    ) : null}
                    <Link
                      href={`/admin/costumes/${item.id}`}
                      data-testid={`edit-costume-${item.slug}`}
                      className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent-strong)]"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>编辑</span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      data-testid={`delete-costume-${item.slug}`}
                      className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-rose-200 bg-rose-50/70 px-3 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>删除</span>
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {deleteTarget ? (
        <DeleteCostumeModal
          costume={deleteTarget}
          onClose={() => setDeleteTarget(null)}
          onDeleted={handleDeleted}
        />
      ) : null}
    </div>
  );
}
