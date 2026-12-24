"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CalendarClock,
  CalendarRange,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import {
  adminScheduleListResponseSchema,
  adminScheduleMutationResponseSchema,
  formatScheduleDateRange,
  OCCUPANCY_TYPE_LABELS,
  OCCUPANCY_TYPES,
  occupancyTypeSchema,
  RENTAL_STATUS_BADGE_CLASSES,
  RENTAL_STATUS_LABELS,
  RENTAL_STATUSES,
  rentalStatusSchema,
  scheduleBlockInputSchema,
  type AdminCostumeOption,
  type AdminScheduleBlock,
  type AdminScheduleCounts,
  type OccupancyType,
  type RentalStatus,
} from "@/domain/schedule-shared";
import {
  addCalendarDays,
  parseCalendarMonth,
  shiftCalendarMonth,
  type CalendarDate,
  type CalendarMonth,
} from "@/lib/calendar-date";
import { COSTUME_PUBLISH_STATUS_META } from "@/lib/costume-shared";
import { ConfirmModal } from "@/components/admin/ConfirmModal";

interface ScheduleFilters {
  costumeId: string;
  month: string;
  status: "all" | RentalStatus;
  occupancyType: "all" | OccupancyType;
}

interface ScheduleManagerProps {
  costumes: AdminCostumeOption[];
  initialBlocks: AdminScheduleBlock[];
  initialCounts: AdminScheduleCounts;
  initialFilters: ScheduleFilters;
  today: CalendarDate;
  currentMonth: CalendarMonth;
}

interface ScheduleFormState {
  costumeId: string;
  startDate: string;
  endDate: string;
  occupancyType: OccupancyType;
  renterLabel: string;
  rentalStatus: RentalStatus;
  notes: string;
}

type ModalMode =
  | { kind: "closed" }
  | { kind: "create" }
  | { kind: "edit"; block: AdminScheduleBlock };

type FormStatus =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "error"; message: string; issues: Record<string, string> };

const STATUS_TABS: ReadonlyArray<{ value: "all" | RentalStatus; label: string }> = [
  { value: "all", label: "全部" },
  ...RENTAL_STATUSES.map((status) => ({
    value: status,
    label: RENTAL_STATUS_LABELS[status],
  })),
];

function buildScheduleQueryParams(filters: ScheduleFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.costumeId) params.set("costumeId", filters.costumeId);
  if (filters.month) params.set("month", filters.month);
  if (filters.status !== "all") params.set("status", filters.status);
  if (filters.occupancyType !== "all") params.set("occupancyType", filters.occupancyType);
  return params;
}

function validateClientScheduleForm(form: ScheduleFormState):
  | {
      ok: true;
      payload: {
        costumeId: number;
        startDate: string;
        endDate: string;
        occupancyType: OccupancyType;
        renterLabel: string;
        rentalStatus: RentalStatus;
        notes: string | null;
      };
    }
  | { ok: false; issues: Record<string, string>; message: string } {
  const parsed = scheduleBlockInputSchema.safeParse({
    costumeId: Number(form.costumeId),
    startDate: form.startDate,
    endDate: form.endDate,
    occupancyType: form.occupancyType,
    renterLabel: form.renterLabel,
    rentalStatus: form.rentalStatus,
    notes: form.notes,
  });

  if (!parsed.success) {
    const issues: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path.join(".") || "form";
      if (!issues[field]) {
        issues[field] = issue.message;
      }
    }
    const firstIssue = Object.values(issues)[0] ?? "表单填写有误，请检查";
    return { ok: false, issues, message: firstIssue };
  }

  return { ok: true, payload: parsed.data };
}

export function ScheduleManager({
  costumes,
  initialBlocks,
  initialCounts,
  initialFilters,
  today,
  currentMonth,
}: ScheduleManagerProps) {
  const router = useRouter();
  const [blocks, setBlocks] = useState<AdminScheduleBlock[]>(initialBlocks);
  const [counts, setCounts] = useState<AdminScheduleCounts>(initialCounts);
  const [filters, setFilters] = useState<ScheduleFilters>(initialFilters);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const listAbortRef = useRef<AbortController | null>(null);

  const [modalMode, setModalMode] = useState<ModalMode>({ kind: "closed" });
  const [form, setForm] = useState<ScheduleFormState>({
    costumeId: initialFilters.costumeId || (costumes[0] ? String(costumes[0].id) : ""),
    startDate: today,
    endDate: addCalendarDays(today, 2),
    occupancyType: "rental",
    renterLabel: "",
    rentalStatus: "deposit_paid",
    notes: "",
  });
  const [formStatus, setFormStatus] = useState<FormStatus>({ kind: "idle" });

  const [deleteTarget, setDeleteTarget] = useState<AdminScheduleBlock | null>(null);
  const [deletePending, setDeletePending] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      listAbortRef.current?.abort();
    };
  }, []);

  const fetchFilteredBlocks = useCallback(async (nextFilters: ScheduleFilters) => {
    listAbortRef.current?.abort();
    const controller = new AbortController();
    listAbortRef.current = controller;

    setLoadingList(true);
    setListError(null);
    try {
      const params = buildScheduleQueryParams(nextFilters);
      const queryStr = params.toString();
      const response = await fetch(
        queryStr ? `/api/admin/schedule?${queryStr}` : "/api/admin/schedule",
        { cache: "no-store", signal: controller.signal }
      );
      if (!response.ok) {
        throw new Error("加载排期列表失败，请刷新重试");
      }
      const parsed = adminScheduleListResponseSchema.safeParse(
        await response.json().catch(() => null)
      );
      if (!parsed.success) {
        throw new Error("排期数据格式异常，请刷新重试");
      }
      if (controller.signal.aborted) {
        return;
      }
      setBlocks(parsed.data.items);
      setCounts(parsed.data.counts);
    } catch (err: unknown) {
      if (controller.signal.aborted) {
        return;
      }
      setListError(
        err instanceof Error && err.message ? err.message : "网络异常，排期列表加载失败"
      );
    } finally {
      if (listAbortRef.current === controller) {
        setLoadingList(false);
      }
    }
  }, []);

  function applyFilters(nextFilters: {
    costumeId: string;
    month: string;
    status: "all" | RentalStatus;
    occupancyType: "all" | OccupancyType;
  }) {
    setFilters(nextFilters);
    const params = buildScheduleQueryParams(nextFilters);
    const qs = params.toString();
    router.replace(qs ? `/admin/schedule?${qs}` : "/admin/schedule", { scroll: false });
    void fetchFilteredBlocks(nextFilters);
  }

  useEffect(() => {
    if (modalMode.kind === "closed") return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && formStatus.kind !== "saving") {
        setModalMode({ kind: "closed" });
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modalMode.kind, formStatus.kind]);

  function openCreateModal() {
    setForm({
      costumeId: filters.costumeId || (costumes[0] ? String(costumes[0].id) : ""),
      startDate: today,
      endDate: addCalendarDays(today, 2),
      occupancyType: "rental",
      renterLabel: "",
      rentalStatus: "deposit_paid",
      notes: "",
    });
    setFormStatus({ kind: "idle" });
    setModalMode({ kind: "create" });
  }

  function openEditModal(block: AdminScheduleBlock) {
    setForm({
      costumeId: String(block.costumeId),
      startDate: block.startDate,
      endDate: block.endDate,
      occupancyType: block.occupancyType,
      renterLabel: block.renterLabel,
      rentalStatus: block.rentalStatus,
      notes: block.notes ?? "",
    });
    setFormStatus({ kind: "idle" });
    setModalMode({ kind: "edit", block });
  }

  async function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (formStatus.kind === "saving" || modalMode.kind === "closed") {
      return;
    }

    const validated = validateClientScheduleForm(form);
    if (!validated.ok) {
      setFormStatus({
        kind: "error",
        message: validated.message,
        issues: validated.issues,
      });
      return;
    }

    setFormStatus({ kind: "saving" });
    setFeedback(null);

    try {
      const url =
        modalMode.kind === "create"
          ? "/api/admin/schedule"
          : `/api/admin/schedule/${modalMode.block.id}`;
      const method = modalMode.kind === "create" ? "POST" : "PUT";

      const response = await fetch(url, {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(validated.payload),
      });
      const parsed = adminScheduleMutationResponseSchema.safeParse(
        await response.json().catch(() => null)
      );

      if (!response.ok || !parsed.success || !parsed.data.block) {
        const message =
          parsed.success && parsed.data.error
            ? parsed.data.error
            : response.status === 409
              ? "排期冲突：该日期区间与已有档期重叠，请调整起止日期"
              : "保存排期失败，请检查表单内容";
        const issues = parsed.success && parsed.data.issues ? parsed.data.issues : {};
        setFormStatus({ kind: "error", message, issues });
        return;
      }

      const savedBlock = parsed.data.block;
      setModalMode({ kind: "closed" });
      setFormStatus({ kind: "idle" });
      setFeedback(
        modalMode.kind === "create"
          ? `已锁档：${savedBlock.characterName}（${formatScheduleDateRange(savedBlock.startDate, savedBlock.endDate)}）`
          : `已更新排期：${savedBlock.characterName}（${formatScheduleDateRange(savedBlock.startDate, savedBlock.endDate)}）`
      );
      await fetchFilteredBlocks(filters);
      router.refresh();
    } catch {
      setFormStatus({
        kind: "error",
        message: "网络异常，保存排期失败，请稍后重试",
        issues: {},
      });
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || deletePending) {
      return;
    }
    setDeletePending(true);
    setDeleteError(null);
    try {
      const response = await fetch(`/api/admin/schedule/${deleteTarget.id}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        setDeleteError("释放排期失败，请稍后重试");
        return;
      }
      const deletedRange = formatScheduleDateRange(
        deleteTarget.startDate,
        deleteTarget.endDate
      );
      const deletedName = deleteTarget.characterName;
      setDeleteTarget(null);
      setFeedback(`已释放排期：${deletedName}（${deletedRange}）`);
      await fetchFilteredBlocks(filters);
      router.refresh();
    } catch {
      setDeleteError("网络异常，释放排期失败");
    } finally {
      setDeletePending(false);
    }
  }

  const hasActiveFilters = Boolean(
    filters.costumeId ||
      filters.month ||
      filters.status !== "all" ||
      filters.occupancyType !== "all"
  );

  const parsedSelectedMonth = filters.month ? parseCalendarMonth(filters.month) : null;
  const fieldIssues = formStatus.kind === "error" ? formStatus.issues : {};

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-[var(--ink)]">排期日历与锁档工作台</h1>
          <p className="mt-1 text-xs text-[var(--muted)] sm:text-sm">
            管理全部服装的手动闭区间锁档、6 档出租状态与自用维护；数据库级防撞档拦截重叠，前台月历严格脱敏。
          </p>
        </div>
        <button
          type="button"
          disabled={costumes.length === 0}
          onClick={openCreateModal}
          data-testid="schedule-new-button"
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white shadow-xs transition hover:bg-[var(--accent-strong)] disabled:opacity-50"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>新增排期块</span>
        </button>
      </div>

      {costumes.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-6 py-10 text-center">
          <CalendarClock className="mx-auto h-8 w-8 text-[var(--accent)]" aria-hidden="true" />
          <h2 className="mt-3 text-base font-bold text-[var(--ink)]">请先创建服装套组</h2>
          <p className="mt-1 text-xs text-[var(--muted)]">
            衣橱里还没有服装记录，添加服装套组后即可为其锁档排期。
          </p>
          <Link
            href="/admin/costumes/new"
            className="mt-4 inline-flex min-h-10 items-center justify-center rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--accent-strong)]"
          >
            前往新增服装套组
          </Link>
        </div>
      ) : null}

      {feedback ? (
        <div
          role="status"
          data-testid="schedule-feedback"
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{feedback}</span>
        </div>
      ) : null}

      {listError ? (
        <div
          role="alert"
          data-testid="schedule-list-error"
          className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{listError}</span>
        </div>
      ) : null}

      <section
        aria-label="排期筛选区"
        className="space-y-3 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-xs sm:p-5"
      >
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div className="min-w-0">
            <label
              htmlFor="schedule-filter-costume"
              className="block text-[11px] font-semibold text-[var(--muted)]"
            >
              按服装筛选
            </label>
            <select
              id="schedule-filter-costume"
              data-testid="schedule-filter-costume"
              value={filters.costumeId}
              onChange={(event) =>
                applyFilters({ ...filters, costumeId: event.target.value })
              }
              className="mt-1 block min-h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3 text-xs font-medium text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white sm:text-sm"
            >
              <option value="">全部服装（{costumes.length} 套）</option>
              {costumes.map((costume) => (
                <option key={costume.id} value={String(costume.id)}>
                  {costume.characterName} · {costume.title}（{costume.sizeLabel}）
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-0">
            <label
              htmlFor="schedule-filter-month"
              className="block text-[11px] font-semibold text-[var(--muted)]"
            >
              按月份筛选
            </label>
            <div className="mt-1 flex items-center gap-1">
              <button
                type="button"
                aria-label="上一月筛选"
                data-testid="schedule-filter-prev-month"
                onClick={() => {
                  const base = parsedSelectedMonth ?? currentMonth;
                  applyFilters({ ...filters, month: shiftCalendarMonth(base, -1) });
                }}
                className="inline-flex h-10 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--canvas)] text-[var(--ink)] hover:border-[var(--accent)]"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <input
                id="schedule-filter-month"
                type="month"
                data-testid="schedule-filter-month"
                value={filters.month}
                onChange={(event) =>
                  applyFilters({ ...filters, month: event.target.value })
                }
                className="min-h-10 min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-2.5 text-xs font-medium text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white sm:text-sm"
              />
              <button
                type="button"
                aria-label="下一月筛选"
                data-testid="schedule-filter-next-month"
                onClick={() => {
                  const base = parsedSelectedMonth ?? currentMonth;
                  applyFilters({ ...filters, month: shiftCalendarMonth(base, 1) });
                }}
                className="inline-flex h-10 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--canvas)] text-[var(--ink)] hover:border-[var(--accent)]"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="min-w-0">
            <label
              htmlFor="schedule-filter-occupancy"
              className="block text-[11px] font-semibold text-[var(--muted)]"
            >
              按占用类型筛选
            </label>
            <select
              id="schedule-filter-occupancy"
              data-testid="schedule-filter-occupancy"
              value={filters.occupancyType}
              onChange={(event) => {
                const parsed = occupancyTypeSchema.safeParse(event.target.value);
                applyFilters({
                  ...filters,
                  occupancyType: parsed.success ? parsed.data : "all",
                });
              }}
              className="mt-1 block min-h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3 text-xs font-medium text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white sm:text-sm"
            >
              <option value="all">全部占用类型</option>
              {OCCUPANCY_TYPES.map((type) => (
                <option key={type} value={type}>
                  {OCCUPANCY_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="按出租状态筛选排期"
          className="flex flex-wrap gap-1.5 pt-1"
        >
          {STATUS_TABS.map((tab) => {
            const active = filters.status === tab.value;
            const count = counts[tab.value];
            return (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`schedule-status-tab-${tab.value}`}
                onClick={() => applyFilters({ ...filters, status: tab.value })}
                className={`inline-flex min-h-9 items-center gap-1 rounded-xl border px-2.5 text-xs font-semibold transition ${
                  active
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-strong)]"
                    : "border-[var(--border)] bg-[var(--canvas)] text-[var(--muted)] hover:border-[var(--accent)]/50 hover:text-[var(--ink)]"
                }`}
              >
                <span>{tab.label}</span>
                <span className="rounded-full bg-white/80 px-1.5 py-0.5 text-[10px] font-bold">
                  {count}
                </span>
              </button>
            );
          })}

          {filters.month ? (
            <button
              type="button"
              onClick={() => applyFilters({ ...filters, month: "" })}
              data-testid="schedule-clear-month"
              className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-[var(--border)] bg-white px-2.5 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent)]"
            >
              <span>查看全部月份</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => applyFilters({ ...filters, month: currentMonth })}
              data-testid="schedule-this-month"
              className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-[var(--border)] bg-white px-2.5 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent)]"
            >
              <span>仅看本月</span>
            </button>
          )}

          {hasActiveFilters ? (
            <button
              type="button"
              onClick={() =>
                applyFilters({
                  costumeId: "",
                  month: "",
                  status: "all",
                  occupancyType: "all",
                })
              }
              data-testid="schedule-reset-filters"
              className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-2.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>重置筛选</span>
            </button>
          ) : null}
        </div>
      </section>

      {loadingList ? (
        <div className="flex items-center justify-center gap-2 rounded-3xl border border-[var(--border)] bg-[var(--surface)] py-10 text-xs font-medium text-[var(--muted)]">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" aria-hidden="true" />
          <span>正在加载排期数据...</span>
        </div>
      ) : blocks.length === 0 ? (
        <div
          data-testid="schedule-empty"
          className="rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-6 py-12 text-center"
        >
          <CalendarRange className="mx-auto h-7 w-7 text-[var(--accent)]" aria-hidden="true" />
          <h2 className="mt-3 text-base font-semibold text-[var(--ink)]">
            {hasActiveFilters ? "当前筛选条件下没有排期记录" : "还没有排期锁档记录"}
          </h2>
          <p className="mt-1 text-xs text-[var(--muted)]">
            {hasActiveFilters
              ? "可重置筛选条件查看全部排期，或直接新增排期块。"
              : "点击上方「新增排期块」即可为任意服装锁定租期或自用维护档期。"}
          </p>
        </div>
      ) : (
        <div data-testid="schedule-list" className="space-y-3">
          {blocks.map((block) => {
            const publishMeta = COSTUME_PUBLISH_STATUS_META[block.publishStatus];
            return (
              <article
                key={block.id}
                data-testid={`schedule-card-${block.id}`}
                className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-xs sm:p-5"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        data-testid={`schedule-dates-${block.id}`}
                        className="inline-flex items-center gap-1 rounded-full bg-[var(--ink)] px-2.5 py-0.5 text-xs font-bold text-white"
                      >
                        <CalendarClock className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>{formatScheduleDateRange(block.startDate, block.endDate)}</span>
                      </span>
                      <span
                        data-testid={`schedule-status-badge-${block.id}`}
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                          RENTAL_STATUS_BADGE_CLASSES[block.rentalStatus]
                        }`}
                      >
                        {RENTAL_STATUS_LABELS[block.rentalStatus]}
                      </span>
                      <span className="rounded-full border border-[var(--border)] bg-[var(--canvas)] px-2.5 py-0.5 text-xs font-semibold text-[var(--ink)]">
                        {OCCUPANCY_TYPE_LABELS[block.occupancyType]}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${publishMeta.badgeClass}`}
                      >
                        {publishMeta.label}
                      </span>
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <h2 className="break-words text-sm font-bold text-[var(--ink)] sm:text-base">
                          {block.characterName} · {block.costumeTitle}
                        </h2>
                        <span className="text-xs font-medium text-[var(--muted)]">
                          {block.sizeLabel}
                        </span>
                      </div>
                      <p
                        data-testid={`schedule-renter-${block.id}`}
                        className="mt-1 break-words text-xs font-medium text-[var(--ink)] sm:text-sm"
                      >
                        {block.occupancyType === "rental" ? "租客标识：" : "自用事由："}
                        <span className="font-semibold text-[var(--accent-strong)]">
                          {block.renterLabel || "（未填）"}
                        </span>
                      </p>
                      {block.notes ? (
                        <p
                          data-testid={`schedule-notes-${block.id}`}
                          className="mt-1.5 whitespace-pre-wrap break-words rounded-2xl bg-[var(--canvas)] px-3 py-2 text-xs leading-relaxed text-[var(--muted)]"
                        >
                          {block.notes}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-end">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditModal(block)}
                        data-testid={`schedule-edit-${block.id}`}
                        className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3 text-xs font-semibold text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent-strong)]"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>编辑</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteError(null);
                          setDeleteTarget(block);
                        }}
                        data-testid={`schedule-delete-${block.id}`}
                        className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>释放</span>
                      </button>
                    </div>
                    {block.publishStatus === "published" ? (
                      <Link
                        href={`/costumes/${block.costumeSlug}`}
                        target="_blank"
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--muted)] hover:text-[var(--accent-strong)]"
                      >
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        <span>查看前台月历</span>
                      </Link>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {modalMode.kind !== "closed" ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={modalMode.kind === "create" ? "新增排期块" : "编辑排期块"}
          data-testid="schedule-form-modal"
          onClick={(event) => {
            if (event.target === event.currentTarget && formStatus.kind !== "saving") {
              setModalMode({ kind: "closed" });
            }
          }}
        >
          <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[var(--surface)] p-5 shadow-2xl sm:rounded-3xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[var(--ink)]">
                  {modalMode.kind === "create" ? "新增排期锁档" : "编辑排期块"}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--muted)]">
                  起止日期均为闭区间（含首尾两天），系统自动拦截同套服装的日期重叠。
                </p>
              </div>
              <button
                type="button"
                disabled={formStatus.kind === "saving"}
                onClick={() => setModalMode({ kind: "closed" })}
                aria-label="关闭排期弹窗"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border)] text-[var(--muted)] hover:bg-[var(--canvas)] hover:text-[var(--ink)] disabled:opacity-50"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="mt-4 space-y-3.5" noValidate>
              <div>
                <label
                  htmlFor="schedule-input-costume"
                  className="block text-xs font-semibold text-[var(--ink)]"
                >
                  选择服装套组 *
                </label>
                <select
                  id="schedule-input-costume"
                  data-testid="schedule-input-costume"
                  value={form.costumeId}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, costumeId: event.target.value }))
                  }
                  className="mt-1 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
                >
                  <option value="">请选择服装</option>
                  {costumes.map((costume) => (
                    <option key={costume.id} value={String(costume.id)}>
                      {costume.characterName} · {costume.title}（{costume.sizeLabel}）
                    </option>
                  ))}
                </select>
                {fieldIssues.costumeId ? (
                  <p className="mt-1 text-xs font-medium text-rose-700">
                    {fieldIssues.costumeId}
                  </p>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label
                    htmlFor="schedule-input-start-date"
                    className="block text-xs font-semibold text-[var(--ink)]"
                  >
                    开始日期（含）*
                  </label>
                  <input
                    id="schedule-input-start-date"
                    type="date"
                    data-testid="schedule-input-start-date"
                    value={form.startDate}
                    onChange={(event) =>
                      setForm((prev) => ({ ...prev, startDate: event.target.value }))
                    }
                    className="mt-1 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
                  />
                </div>
                <div className="min-w-0">
                  <label
                    htmlFor="schedule-input-end-date"
                    className="block text-xs font-semibold text-[var(--ink)]"
                  >
                    结束日期（含）*
                  </label>
                  <input
                    id="schedule-input-end-date"
                    type="date"
                    data-testid="schedule-input-end-date"
                    value={form.endDate}
                    onChange={(event) =>
                      setForm((prev) => ({ ...prev, endDate: event.target.value }))
                    }
                    className="mt-1 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
                  />
                </div>
              </div>
              {fieldIssues.startDate ? (
                <p className="text-xs font-medium text-rose-700">{fieldIssues.startDate}</p>
              ) : null}
              {fieldIssues.endDate ? (
                <p className="text-xs font-medium text-rose-700">{fieldIssues.endDate}</p>
              ) : null}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="schedule-input-occupancy"
                    className="block text-xs font-semibold text-[var(--ink)]"
                  >
                    占用类型 *
                  </label>
                  <select
                    id="schedule-input-occupancy"
                    data-testid="schedule-input-occupancy"
                    value={form.occupancyType}
                    onChange={(event) => {
                      const parsed = occupancyTypeSchema.safeParse(event.target.value);
                      if (parsed.success) {
                        setForm((prev) => ({ ...prev, occupancyType: parsed.data }));
                      }
                    }}
                    className="mt-1 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
                  >
                    {OCCUPANCY_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {OCCUPANCY_TYPE_LABELS[type]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="schedule-input-status"
                    className="block text-xs font-semibold text-[var(--ink)]"
                  >
                    当前出租状态 *
                  </label>
                  <select
                    id="schedule-input-status"
                    data-testid="schedule-input-status"
                    value={form.rentalStatus}
                    onChange={(event) => {
                      const parsed = rentalStatusSchema.safeParse(event.target.value);
                      if (parsed.success) {
                        setForm((prev) => ({ ...prev, rentalStatus: parsed.data }));
                      }
                    }}
                    className="mt-1 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
                  >
                    {RENTAL_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {RENTAL_STATUS_LABELS[status]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="schedule-input-renter"
                  className="block text-xs font-semibold text-[var(--ink)]"
                >
                  {form.occupancyType === "rental"
                    ? "租客标识（昵称 / QQ / 微信）*"
                    : "自用 / 维护事由（选填）"}
                </label>
                <input
                  id="schedule-input-renter"
                  type="text"
                  data-testid="schedule-input-renter"
                  value={form.renterLabel}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, renterLabel: event.target.value }))
                  }
                  placeholder={
                    form.occupancyType === "rental"
                      ? "例如：小鱼 QQ123456（仅管理员可见）"
                      : "例如：漫展自用 / 精洗修补"
                  }
                  className="mt-1 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
                />
                {fieldIssues.renterLabel ? (
                  <p className="mt-1 text-xs font-medium text-rose-700">
                    {fieldIssues.renterLabel}
                  </p>
                ) : null}
              </div>

              <div>
                <label
                  htmlFor="schedule-input-notes"
                  className="block text-xs font-semibold text-[var(--ink)]"
                >
                  管理备注（运单号 / 押金 / 配件清点备注，仅管理员可见）
                </label>
                <textarea
                  id="schedule-input-notes"
                  rows={3}
                  data-testid="schedule-input-notes"
                  value={form.notes}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, notes: event.target.value }))
                  }
                  placeholder="例如：顺丰单号 SF123456，含假发与头饰"
                  className="mt-1 block w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 py-2.5 text-sm leading-relaxed text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
                />
                {fieldIssues.notes ? (
                  <p className="mt-1 text-xs font-medium text-rose-700">{fieldIssues.notes}</p>
                ) : null}
              </div>

              {formStatus.kind === "error" ? (
                <div
                  role="alert"
                  data-testid="schedule-form-error"
                  className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 flex-1 break-words">{formStatus.message}</span>
                </div>
              ) : null}

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={formStatus.kind === "saving"}
                  onClick={() => setModalMode({ kind: "closed" })}
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 text-sm font-semibold text-[var(--ink)] transition hover:bg-[var(--canvas)] disabled:opacity-50"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={formStatus.kind === "saving"}
                  data-testid="schedule-form-submit"
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white transition hover:bg-[var(--accent-strong)] disabled:opacity-60"
                >
                  {formStatus.kind === "saving" ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>保存中...</span>
                    </>
                  ) : (
                    <span>{modalMode.kind === "create" ? "确认锁档" : "保存修改"}</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      <ConfirmModal
        open={deleteTarget !== null}
        title="确认释放该排期块？"
        itemTitle={
          deleteTarget
            ? `${deleteTarget.characterName} · ${formatScheduleDateRange(
                deleteTarget.startDate,
                deleteTarget.endDate
              )}${deleteTarget.renterLabel ? `（${deleteTarget.renterLabel}）` : ""}`
            : ""
        }
        description="释放后该日期区间将立即在前台月历恢复为「可约」，此操作不可撤销。"
        confirmLabel="确认释放"
        pending={deletePending}
        error={deleteError}
        onCancel={() => {
          if (!deletePending) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
