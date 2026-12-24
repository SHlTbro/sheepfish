"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  Film,
  RotateCcw,
  Search,
  Sparkles,
} from "lucide-react";
import type { PublicCostumeFilterOptions, PublicCostumeSummary } from "@/domain/costume";

interface WardrobeLookbookProps {
  items: PublicCostumeSummary[];
  total: number;
  page: number;
  totalPages: number;
  filterOptions: PublicCostumeFilterOptions;
  activeFilters: {
    query: string;
    ipSeries: string;
    sizeLabel: string;
    availableSoonOnly: boolean;
  };
}

function buildLookbookHref(params: {
  query?: string;
  ipSeries?: string;
  sizeLabel?: string;
  availableSoonOnly?: boolean;
  page?: number;
}): string {
  const search = new URLSearchParams();
  const q = params.query?.trim();
  if (q) search.set("q", q);
  if (params.ipSeries) search.set("ip", params.ipSeries);
  if (params.sizeLabel) search.set("size", params.sizeLabel);
  if (params.availableSoonOnly) search.set("available", "soon");
  if (params.page && params.page > 1) search.set("page", String(params.page));
  const qs = search.toString();
  return qs ? `/?${qs}` : "/";
}

export function WardrobeLookbook({
  items,
  total,
  page,
  totalPages,
  filterOptions,
  activeFilters,
}: WardrobeLookbookProps) {
  const router = useRouter();
  const [searchInput, setSearchInput] = useState(activeFilters.query);

  useEffect(() => {
    setSearchInput(activeFilters.query);
  }, [activeFilters.query]);

  const hasActiveFilters = Boolean(
    activeFilters.query ||
      activeFilters.ipSeries ||
      activeFilters.sizeLabel ||
      activeFilters.availableSoonOnly
  );
  const hasStaleIpFilter = Boolean(
    activeFilters.ipSeries && !filterOptions.ipSeriesList.includes(activeFilters.ipSeries)
  );
  const hasStaleSizeFilter = Boolean(
    activeFilters.sizeLabel && !filterOptions.sizeLabels.includes(activeFilters.sizeLabel)
  );

  function navigateWithFilters(next: {
    query?: string;
    ipSeries?: string;
    sizeLabel?: string;
    availableSoonOnly?: boolean;
    page?: number;
  }) {
    const href = buildLookbookHref(next);
    router.push(href, { scroll: false });
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    navigateWithFilters({
      query: searchInput,
      ipSeries: activeFilters.ipSeries,
      sizeLabel: activeFilters.sizeLabel,
      availableSoonOnly: activeFilters.availableSoonOnly,
      page: 1,
    });
  }

  function handleResetFilters() {
    setSearchInput("");
    router.push("/", { scroll: false });
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleSearchSubmit}
        aria-label="衣橱搜索与筛选"
        className="space-y-3 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-xs sm:p-5"
      >
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="搜角色名、作品/IP 或套组标题..."
              aria-label="搜索服装"
              data-testid="lookbook-search-input"
              className="block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] pr-3 pl-10 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
            />
          </div>
          <button
            type="submit"
            data-testid="lookbook-search-submit"
            className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white transition hover:bg-[var(--accent-strong)]"
          >
            搜索
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center">
          <div className="min-w-0 sm:w-48">
            <label htmlFor="lookbook-ip-select" className="sr-only">
              按作品 / IP 筛选
            </label>
            <select
              id="lookbook-ip-select"
              aria-label="按作品筛选"
              data-testid="lookbook-ip-filter"
              value={activeFilters.ipSeries}
              onChange={(event) =>
                navigateWithFilters({
                  query: searchInput,
                  ipSeries: event.target.value,
                  sizeLabel: activeFilters.sizeLabel,
                  availableSoonOnly: activeFilters.availableSoonOnly,
                  page: 1,
                })
              }
              className="block min-h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3 text-xs font-medium text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white sm:text-sm"
            >
              <option value="">全部作品 / IP</option>
              {hasStaleIpFilter ? (
                <option value={activeFilters.ipSeries}>
                  当前筛选：{activeFilters.ipSeries}（暂无上架）
                </option>
              ) : null}
              {filterOptions.ipSeriesList.map((ip) => (
                <option key={ip} value={ip}>
                  {ip}
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-0 sm:w-40">
            <label htmlFor="lookbook-size-select" className="sr-only">
              按尺码筛选
            </label>
            <select
              id="lookbook-size-select"
              aria-label="按尺码筛选"
              data-testid="lookbook-size-filter"
              value={activeFilters.sizeLabel}
              onChange={(event) =>
                navigateWithFilters({
                  query: searchInput,
                  ipSeries: activeFilters.ipSeries,
                  sizeLabel: event.target.value,
                  availableSoonOnly: activeFilters.availableSoonOnly,
                  page: 1,
                })
              }
              className="block min-h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3 text-xs font-medium text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white sm:text-sm"
            >
              <option value="">全部尺码</option>
              {hasStaleSizeFilter ? (
                <option value={activeFilters.sizeLabel}>
                  当前筛选：{activeFilters.sizeLabel}（暂无上架）
                </option>
              ) : null}
              {filterOptions.sizeLabels.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            aria-pressed={activeFilters.availableSoonOnly}
            onClick={() =>
              navigateWithFilters({
                query: searchInput,
                ipSeries: activeFilters.ipSeries,
                sizeLabel: activeFilters.sizeLabel,
                availableSoonOnly: !activeFilters.availableSoonOnly,
                page: 1,
              })
            }
            data-testid="lookbook-available-soon-toggle"
            className={`col-span-2 inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition sm:col-span-1 sm:text-sm ${
              activeFilters.availableSoonOnly
                ? "border-emerald-500 bg-emerald-600 text-white shadow-xs hover:bg-emerald-700"
                : "border-[var(--border)] bg-[var(--canvas)] text-[var(--ink)] hover:border-emerald-400 hover:text-emerald-700"
            }`}
          >
            <CalendarCheck2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>近期可约</span>
          </button>

          {hasActiveFilters ? (
            <button
              type="button"
              onClick={handleResetFilters}
              data-testid="lookbook-reset-filters"
              className="col-span-2 inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 text-xs font-semibold text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent-strong)] sm:col-span-1"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>重置筛选</span>
            </button>
          ) : null}

          <p
            data-testid="lookbook-result-count"
            className="col-span-2 text-xs text-[var(--muted)] sm:ml-auto sm:col-span-1"
          >
            共找到 <strong className="text-[var(--ink)]">{total}</strong> 套服装
          </p>
        </div>
      </form>

      {items.length === 0 ? (
        <div
          data-testid="wardrobe-empty-search"
          className="rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-6 py-12 text-center"
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <Search className="h-5 w-5" aria-hidden="true" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-[var(--ink)]">
            {total > 0 ? "当前页码超出范围" : "没有找到符合条件的服装"}
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[var(--muted)] sm:text-sm">
            {total > 0
              ? "点击下方按钮回到全部服装列表第一页。"
              : "试试更换角色关键词、放宽作品或尺码筛选，或直接联系博主询问是否有档期未上架款式。"}
          </p>
          <button
            type="button"
            onClick={handleResetFilters}
            data-testid="lookbook-empty-reset"
            className="mt-4 inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-5 text-sm font-semibold text-white transition hover:bg-[var(--accent-strong)]"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>重置筛选</span>
          </button>
        </div>
      ) : (
        <>
          <div
            data-testid="lookbook-grid"
            className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4"
          >
            {items.map((item) => {
              const initialChar = item.characterName.slice(0, 1) || "衣";
              return (
                <Link
                  key={item.slug}
                  href={`/costumes/${item.slug}`}
                  data-testid={`costume-card-${item.slug}`}
                  className="group flex min-w-0 flex-col overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--accent)]/60 hover:shadow-md"
                >
                  <div className="relative flex aspect-[3/4] w-full flex-col justify-between overflow-hidden bg-gradient-to-br from-[#fff3f7] via-[#fdf9f5] to-[#f7ecf1] p-3">
                    {item.coverImageUrl ? (
                      <>
                        <img
                          src={item.coverImageUrl}
                          alt={`${item.characterName} - ${item.title} 实拍封面`}
                          loading="lazy"
                          data-testid={`costume-cover-${item.slug}`}
                          className="absolute inset-0 h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                        />
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/35 to-transparent"
                        />
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/45 to-transparent"
                        />
                      </>
                    ) : null}

                    <div className="relative z-10 flex min-w-0 items-start justify-between gap-1.5">
                      <span className="min-w-0 flex-1 truncate rounded-full bg-white/90 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--ink)] shadow-xs">
                        {item.ipSeries}
                      </span>
                      <span className="max-w-[44%] shrink-0 truncate rounded-full bg-[var(--accent)] px-2 py-0.5 text-[11px] font-semibold text-white">
                        {item.sizeLabel}
                      </span>
                    </div>

                    {!item.coverImageUrl ? (
                      <div className="relative z-10 my-auto flex flex-col items-center justify-center text-center">
                        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/85 text-lg font-bold text-[var(--accent-strong)] shadow-xs">
                          {initialChar}
                        </div>
                        <span className="mt-2 inline-flex items-center gap-1 text-[11px] text-[var(--muted)]">
                          <Sparkles className="h-3 w-3 text-[var(--accent)]" aria-hidden="true" />
                          <span>实拍图待上传</span>
                        </span>
                      </div>
                    ) : null}

                    <div className="relative z-10 mt-auto space-y-1.5">
                      {item.hasShortClip ? (
                        <div className="flex justify-start">
                          <span
                            data-testid={`costume-short-clip-badge-${item.slug}`}
                            className="inline-flex items-center gap-1 rounded-full bg-[#1e1924]/85 px-2.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs"
                          >
                            <Film className="h-3 w-3 text-[#ff8ab4]" aria-hidden="true" />
                            <span>短展示</span>
                          </span>
                        </div>
                      ) : null}

                      <div className="flex items-baseline justify-between gap-1 rounded-2xl bg-white/90 px-2.5 py-1.5 backdrop-blur-xs">
                        <span className="text-[11px] text-[var(--muted)]">租金</span>
                        <span className="text-sm font-bold text-[var(--accent-strong)]">
                          ¥{item.baseRentPrice}
                        </span>
                      </div>
                    </div>
                  </div>

                    <div className="flex min-w-0 flex-1 flex-col justify-between p-3 sm:p-3.5">
                    <div className="min-w-0">
                      <div className="flex items-center justify-between gap-1.5">
                        <p className="min-w-0 truncate text-xs font-semibold text-[var(--accent-strong)]">
                          {item.characterName}
                        </p>
                        <span
                          data-testid={`costume-availability-badge-${item.slug}`}
                          className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold ${
                            item.availableSoon
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-amber-200 bg-amber-50 text-amber-700"
                          }`}
                        >
                          {item.availableSoon ? "近期可约" : "近期有档期"}
                        </span>
                      </div>
                      <h3 className="mt-1 line-clamp-2 break-words text-sm font-bold leading-snug text-[var(--ink)] group-hover:text-[var(--accent-strong)]">
                        {item.title}
                      </h3>
                    </div>
                    <p className="mt-2 truncate text-[11px] text-[var(--muted)]">
                      定金 ¥{item.depositAmount} · 押金 ¥{item.securityDepositAmount}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>

          {totalPages > 1 ? (
            <nav
              aria-label="衣橱分页导航"
              data-testid="lookbook-pagination"
              className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3"
            >
              {page > 1 ? (
                <Link
                  href={buildLookbookHref({
                    query: activeFilters.query,
                    ipSeries: activeFilters.ipSeries,
                    sizeLabel: activeFilters.sizeLabel,
                    availableSoonOnly: activeFilters.availableSoonOnly,
                    page: page - 1,
                  })}
                  data-testid="lookbook-prev-page"
                  className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3 text-xs font-semibold text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent-strong)]"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  <span>上一页</span>
                </Link>
              ) : (
                <span className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-[var(--border)]/60 bg-[var(--canvas)]/60 px-3 text-xs font-medium text-[var(--muted)]/60">
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  <span>上一页</span>
                </span>
              )}

              <span
                data-testid="lookbook-page-indicator"
                className="text-xs font-semibold text-[var(--muted)]"
              >
                第 <strong className="text-[var(--ink)]">{page}</strong> / {totalPages} 页
              </span>

              {page < totalPages ? (
                <Link
                  href={buildLookbookHref({
                    query: activeFilters.query,
                    ipSeries: activeFilters.ipSeries,
                    sizeLabel: activeFilters.sizeLabel,
                    availableSoonOnly: activeFilters.availableSoonOnly,
                    page: page + 1,
                  })}
                  data-testid="lookbook-next-page"
                  className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3 text-xs font-semibold text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent-strong)]"
                >
                  <span>下一页</span>
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              ) : (
                <span className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-[var(--border)]/60 bg-[var(--canvas)]/60 px-3 text-xs font-medium text-[var(--muted)]/60">
                  <span>下一页</span>
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </span>
              )}
            </nav>
          ) : null}
        </>
      )}
    </div>
  );
}
