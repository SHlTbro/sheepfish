"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RotateCcw,
} from "lucide-react";
import {
  publicCostumeScheduleResponseSchema,
  type PublicOccupiedSpan,
} from "@/domain/schedule-shared";
import {
  formatChineseMonthLabel,
  getMonthBounds,
  getMonthCalendarDates,
  isDateOccupied,
  parseCalendarMonth,
  shiftCalendarMonth,
  type CalendarMonth,
} from "@/lib/calendar-date";

interface PublicAvailabilityCalendarProps {
  slug: string;
  initialMonth: CalendarMonth;
  initialSpans: PublicOccupiedSpan[];
  today: string;
}

const WEEKDAY_HEADERS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"] as const;

type CalendarFetchState =
  | { kind: "ready" }
  | { kind: "loading" }
  | { kind: "error"; message: string };

export function PublicAvailabilityCalendar({
  slug,
  initialMonth,
  initialSpans,
  today,
}: PublicAvailabilityCalendarProps) {
  const [month, setMonth] = useState<CalendarMonth>(initialMonth);
  const [spans, setSpans] = useState<PublicOccupiedSpan[]>(initialSpans);
  const [fetchState, setFetchState] = useState<CalendarFetchState>({ kind: "ready" });
  const [reloadNonce, setReloadNonce] = useState(0);
  const isInitialRenderRef = useRef(true);

  useEffect(() => {
    setSpans(initialSpans);
  }, [initialSpans]);

  useEffect(() => {
    if (isInitialRenderRef.current && month === initialMonth && reloadNonce === 0) {
      isInitialRenderRef.current = false;
      return;
    }
    isInitialRenderRef.current = false;

    const controller = new AbortController();
    setFetchState({ kind: "loading" });

    async function loadMonthSpans() {
      try {
        const search = new URLSearchParams({ month });
        const response = await fetch(
          `/api/public/costumes/${encodeURIComponent(slug)}/schedule?${search.toString()}`,
          {
            cache: "no-store",
            signal: controller.signal,
          }
        );
        if (!response.ok) {
          throw new Error("档期加载失败，请稍后重试");
        }
        const parsed = publicCostumeScheduleResponseSchema.safeParse(
          await response.json().catch(() => null)
        );
        if (!parsed.success) {
          throw new Error("档期数据格式异常，请稍后重试");
        }
        if (controller.signal.aborted) {
          return;
        }
        setSpans(parsed.data.spans);
        setFetchState({ kind: "ready" });
      } catch (err: unknown) {
        if (controller.signal.aborted) {
          return;
        }
        setSpans([]);
        const message =
          err instanceof Error && err.message
            ? err.message
            : "网络异常，档期加载失败，请重试";
        setFetchState({ kind: "error", message });
      }
    }

    void loadMonthSpans();

    return () => {
      controller.abort();
    };
  }, [slug, month, initialMonth, reloadNonce]);

  const bounds = getMonthBounds(month);
  const monthDates = getMonthCalendarDates(month);
  const leadingEmptyCells = Array.from({ length: bounds.firstWeekdayMon0 }, (_, i) => i);

  function handleSelectMonth(rawValue: string) {
    const parsed = parseCalendarMonth(rawValue);
    if (parsed) {
      setMonth(parsed);
    }
  }

  return (
    <section
      aria-label="公开脱敏排期月历"
      data-testid="public-availability-calendar"
      className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalendarClock className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          <h2 className="text-sm font-bold text-[var(--ink)] sm:text-base">公开档期月历</h2>
        </div>
        <span className="rounded-full bg-[var(--canvas)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--muted)]">
          仅展示可约 / 已占状态
        </span>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMonth((current) => shiftCalendarMonth(current, -1))}
            aria-label="上一月"
            data-testid="calendar-prev-month"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--canvas)] text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent-strong)]"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>

          <span
            data-testid="calendar-month-label"
            className="min-w-[6.5rem] text-center text-sm font-bold text-[var(--ink)] sm:text-base"
          >
            {formatChineseMonthLabel(month)}
          </span>

          <button
            type="button"
            onClick={() => setMonth((current) => shiftCalendarMonth(current, 1))}
            aria-label="下一月"
            data-testid="calendar-next-month"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--canvas)] text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent-strong)]"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="public-calendar-month-input" className="sr-only">
            快速选择月份
          </label>
          <input
            id="public-calendar-month-input"
            type="month"
            value={month}
            onChange={(event) => handleSelectMonth(event.target.value)}
            aria-label="选择查看月份"
            data-testid="calendar-month-input"
            className="min-h-10 rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-2.5 text-xs font-medium text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
          />
          {month !== initialMonth ? (
            <button
              type="button"
              onClick={() => setMonth(initialMonth)}
              data-testid="calendar-reset-month"
              className="inline-flex min-h-10 items-center rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3 text-xs font-semibold text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent-strong)]"
            >
              本月
            </button>
          ) : null}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-[var(--muted)]">
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="h-2.5 w-2.5 rounded-full border border-emerald-300 bg-emerald-100"
          />
          <span>可约</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="h-2.5 w-2.5 rounded-full border border-rose-300 bg-rose-200"
          />
          <span>已占</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="h-2.5 w-2.5 rounded-full ring-2 ring-[var(--accent)]"
          />
          <span>今天</span>
        </span>
        {fetchState.kind === "loading" ? (
          <span className="ml-auto inline-flex items-center gap-1 text-[var(--accent-strong)]">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            <span>更新中...</span>
          </span>
        ) : null}
      </div>

      {fetchState.kind === "error" ? (
        <div
          role="alert"
          data-testid="calendar-error"
          className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs font-medium text-rose-700"
        >
          <span className="inline-flex items-center gap-1.5">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{fetchState.message}</span>
          </span>
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>重试</span>
          </button>
        </div>
      ) : (
      <div className="mt-3 grid grid-cols-7 gap-1 text-center sm:gap-1.5">
        {WEEKDAY_HEADERS.map((weekday) => (
          <div
            key={weekday}
            className="py-1 text-[11px] font-semibold text-[var(--muted)]"
          >
            {weekday}
          </div>
        ))}

        {leadingEmptyCells.map((index) => (
          <div key={`empty-${index}`} aria-hidden="true" className="min-h-12 sm:min-h-14" />
        ))}

        {monthDates.map((dateStr) => {
          const dayNum = Number(dateStr.slice(8, 10));
          const occupied = isDateOccupied(dateStr, spans);
          const isToday = dateStr === today;
          return (
            <div
              key={dateStr}
              data-testid={`calendar-day-${dateStr}`}
              data-status={occupied ? "occupied" : "available"}
              aria-label={`${dateStr} ${occupied ? "已占" : "可约"}`}
              className={`flex min-h-12 flex-col items-center justify-center rounded-xl border px-0.5 py-1.5 transition sm:min-h-14 ${
                occupied
                  ? "border-rose-200 bg-rose-50/90 text-rose-800"
                  : "border-emerald-200/80 bg-emerald-50/60 text-emerald-900"
              } ${isToday ? "ring-2 ring-[var(--accent)] ring-offset-1" : ""}`}
            >
              <span className="text-xs font-bold leading-none sm:text-sm">{dayNum}</span>
              <span
                className={`mt-1 text-[10px] font-semibold leading-none ${
                  occupied ? "text-rose-700" : "text-emerald-700"
                }`}
              >
                {occupied ? "已占" : "可约"}
              </span>
            </div>
          );
        })}
      </div>
      )}

      <p className="mt-4 rounded-2xl bg-[var(--canvas)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--muted)]">
        排期实时同步且严格脱敏。看中「可约」日期后，直接点击右下角「联系租衣」即可一键复制本套服装名并加 QQ / 微信沟通档期，无需任何前置门槛。
      </p>
    </section>
  );
}
