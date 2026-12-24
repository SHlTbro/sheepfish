import Link from "next/link";
import { BookOpenCheck, Megaphone, PackageCheck, Sparkles } from "lucide-react";
import { DEFAULT_PUBLIC_PAGE_SIZE, listPublicCostumes } from "@/domain/costume";
import { getCachedPublicOwnerProfile } from "@/lib/public-profile-cache";
import { getRuntime } from "@/lib/runtime";
import { WardrobeLookbook } from "@/components/public/WardrobeLookbook";

export const dynamic = "force-dynamic";

type RawSearchParams = Record<string, string | string[] | undefined>;

function readParam(params: RawSearchParams, key: string): string {
  const value = params[key];
  if (typeof value === "string") return value;
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  return "";
}

function parsePageParam(raw: string): number {
  if (!/^\d+$/.test(raw.trim())) return 1;
  const parsed = Number(raw.trim());
  return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : 1;
}

export default async function WardrobeHomePage(props: {
  searchParams: Promise<RawSearchParams>;
}) {
  const [profile, runtime, rawParams] = await Promise.all([
    getCachedPublicOwnerProfile(),
    getRuntime(),
    props.searchParams,
  ]);

  const query = readParam(rawParams, "q").trim();
  const ipSeries = readParam(rawParams, "ip").trim();
  const sizeLabel = readParam(rawParams, "size").trim();
  const availableSoonOnly = readParam(rawParams, "available").trim() === "soon";
  const page = parsePageParam(readParam(rawParams, "page"));

  const lookbook = await listPublicCostumes({
    db: runtime.db,
    query,
    ipSeries,
    sizeLabel,
    availableSoonOnly,
    page,
    pageSize: DEFAULT_PUBLIC_PAGE_SIZE,
  });

  const hasAnyPublished =
    lookbook.filterOptions.ipSeriesList.length > 0 ||
    lookbook.filterOptions.sizeLabels.length > 0 ||
    lookbook.total > 0;

  const avatarInitial = profile.displayName.slice(0, 1) || "羊";

  return (
    <main className="mx-auto w-full max-w-5xl px-4 pt-5 sm:px-6 sm:pt-8">
      <section
        aria-label="博主名片"
        className="overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] shadow-[0_12px_36px_rgba(30,25,36,0.05)]"
      >
        <div className="bg-gradient-to-br from-[#fff5f8] via-[#ffffff] to-[#fbf6ef] p-5 sm:p-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-4">
              {profile.avatarUrl ? (
                <img
                  src={profile.avatarUrl}
                  alt={`${profile.displayName} 头像`}
                  data-testid="owner-avatar"
                  className="h-16 w-16 shrink-0 rounded-2xl border border-[var(--border)] object-cover shadow-xs sm:h-20 sm:w-20"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-2xl font-bold text-[var(--accent-strong)] sm:h-20 sm:w-20"
                >
                  {avatarInitial}
                </div>
              )}

              <div className="min-w-0 flex-1">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-[var(--accent-strong)]">
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  <span>个人次元衣橱 · LOOKBOOK</span>
                </div>
                <h1
                  data-testid="owner-display-name"
                  className="mt-1.5 truncate text-xl font-bold tracking-tight text-[var(--ink)] sm:text-2xl"
                >
                  {profile.displayName}
                </h1>
                {profile.douyinHandle ? (
                  <p
                    data-testid="owner-douyin-handle"
                    className="mt-0.5 truncate text-xs font-medium text-[var(--muted)] sm:text-sm"
                  >
                    抖音：{profile.douyinHandle}
                  </p>
                ) : null}
              </div>
            </div>

            <nav aria-label="规则与打包快捷入口" className="grid shrink-0 grid-cols-2 gap-2.5 sm:flex sm:gap-3">
              <Link
                href="/rules"
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-xs font-semibold text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent-strong)] sm:px-4 sm:text-sm"
              >
                <BookOpenCheck className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                <span>租衣规则</span>
              </Link>
              <Link
                href="/packing"
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-xs font-semibold text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent-strong)] sm:px-4 sm:text-sm"
              >
                <PackageCheck className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                <span>返还打包</span>
              </Link>
            </nav>
          </div>

          {profile.announcement ? (
            <div
              data-testid="owner-announcement"
              className="mt-4 flex items-start gap-2.5 rounded-2xl border border-[#f5d2df] bg-[var(--accent-soft)]/80 px-4 py-3 text-xs leading-relaxed text-[#7c2648] sm:text-sm"
            >
              <Megaphone className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
              <p className="min-w-0 flex-1 whitespace-pre-wrap break-all sm:break-words">
                {profile.announcement}
              </p>
            </div>
          ) : null}
        </div>
      </section>

      <section aria-label="精选 Cos 服衣橱" className="mt-6 sm:mt-8">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-bold text-[var(--ink)] sm:text-lg">可租 Cos 服衣橱</h2>
          <span className="text-xs text-[var(--muted)]">一客一洗 · 实拍细节 · 透明档期</span>
        </div>

        {!hasAnyPublished ? (
          <div
            data-testid="wardrobe-empty-state"
            className="rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-6 py-14 text-center"
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
              <Sparkles className="h-6 w-6" aria-hidden="true" />
            </div>
            <h3 className="mt-4 text-base font-semibold text-[var(--ink)]">
              衣橱整理中，第一批精选 Cos 服即将上架
            </h3>
            <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-[var(--muted)] sm:text-sm">
              你可以先点击上方查看租衣与返还打包规范，或直接点击右下角「联系租衣」加 QQ / 微信提前问档期。
            </p>
          </div>
        ) : (
          <WardrobeLookbook
            items={lookbook.items}
            total={lookbook.total}
            page={lookbook.page}
            totalPages={lookbook.totalPages}
            filterOptions={lookbook.filterOptions}
            activeFilters={{ query, ipSeries, sizeLabel, availableSoonOnly }}
          />
        )}
      </section>

      <footer className="mt-10 flex items-center justify-between gap-4 border-t border-[var(--border)] pt-5 text-xs text-[var(--muted)]">
        <span className="min-w-0 truncate">{profile.displayName}</span>
        <Link
          href="/admin"
          prefetch={false}
          data-testid="footer-admin-link"
          className="shrink-0 underline-offset-4 hover:text-[var(--ink)] hover:underline"
        >
          博主登录
        </Link>
      </footer>
    </main>
  );
}
