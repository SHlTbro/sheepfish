import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  BookOpenCheck,
  CalendarClock,
  ClipboardList,
  Image as ImageIcon,
  PackageCheck,
  Sparkles,
} from "lucide-react";
import { getPublicCostumeBySlug } from "@/domain/costume";
import { getRuntime } from "@/lib/runtime";
import { ContactCostumeBinder } from "@/components/public/ContactContext";

export const dynamic = "force-dynamic";

export default async function PublicCostumeDetailPage(props: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await props.params;
  const runtime = await getRuntime();
  const costume = await getPublicCostumeBySlug({ db: runtime.db, slug });

  if (!costume) {
    notFound();
  }

  const initialChar = costume.characterName.slice(0, 1) || "衣";

  return (
    <main className="mx-auto w-full max-w-5xl px-4 pt-5 sm:px-6 sm:pt-8">
      <ContactCostumeBinder
        costume={{
          slug: costume.slug,
          title: costume.title,
          characterName: costume.characterName,
          sizeLabel: costume.sizeLabel,
        }}
      />

      <div className="mb-4 flex items-center justify-between gap-3">
        <Link
          href="/"
          data-testid="back-to-wardrobe"
          className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-[var(--muted)] transition hover:text-[var(--ink)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>返回次元衣橱</span>
        </Link>
      </div>

      <article className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section
          aria-label="实拍展示媒体区"
          data-testid="costume-media-slot"
          className="lg:col-span-5"
        >
          <div className="flex aspect-[3/4] flex-col items-center justify-center rounded-3xl border border-[var(--border)] bg-gradient-to-br from-[#fff3f7] via-[#fdf9f5] to-[#f7ecf1] p-6 text-center shadow-xs">
            <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-white/90 text-2xl font-bold text-[var(--accent-strong)] shadow-xs">
              {initialChar}
            </div>
            <div className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-[var(--ink)] shadow-xs">
              <ImageIcon className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
              <span>实拍图集与上身短展示预留区</span>
            </div>
            <p className="mt-2 max-w-xs text-xs leading-relaxed text-[var(--muted)]">
              高清实拍细节图、5–10s 上身短展示与抖音/小红书试穿外链将在此展示。
            </p>
          </div>
        </section>

        <div className="min-w-0 space-y-5 lg:col-span-7">
          <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs sm:p-6">
            <div className="flex flex-wrap items-center gap-2">
              <span
                data-testid="costume-detail-ip"
                className="inline-flex max-w-full min-w-0 items-center gap-1 rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--accent-strong)]"
              >
                <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="min-w-0 break-all sm:break-words">{costume.ipSeries}</span>
              </span>
              <span
                data-testid="costume-detail-size"
                className="max-w-full break-all rounded-full bg-[var(--ink)] px-3 py-1 text-xs font-semibold text-white sm:break-words"
              >
                {costume.sizeLabel}
              </span>
            </div>

            <h1
              data-testid="costume-detail-title"
              className="mt-3 break-all text-xl font-bold tracking-tight text-[var(--ink)] sm:break-words sm:text-2xl"
            >
              {costume.title}
            </h1>
            <p
              data-testid="costume-detail-character"
              className="mt-1 break-all text-sm font-medium text-[var(--muted)] sm:break-words"
            >
              角色：{costume.characterName}
            </p>

            <div className="mt-5 grid grid-cols-3 gap-2 sm:gap-3">
              <div
                data-testid="costume-price-rent"
                className="min-w-0 rounded-2xl border border-[#f5d2df] bg-[var(--accent-soft)]/70 p-2.5 text-center sm:p-3"
              >
                <p className="text-[11px] font-medium text-[#7c2648]">基础租金</p>
                <p className="mt-1 break-all text-base font-bold text-[var(--accent-strong)] sm:text-xl">
                  ¥{costume.baseRentPrice}
                </p>
              </div>
              <div
                data-testid="costume-price-deposit"
                className="min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--canvas)] p-2.5 text-center sm:p-3"
              >
                <p className="text-[11px] font-medium text-[var(--muted)]">定金锁档</p>
                <p className="mt-1 break-all text-base font-bold text-[var(--ink)] sm:text-xl">
                  ¥{costume.depositAmount}
                </p>
              </div>
              <div
                data-testid="costume-price-security"
                className="min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--canvas)] p-2.5 text-center sm:p-3"
              >
                <p className="text-[11px] font-medium text-[var(--muted)]">押金（验收退）</p>
                <p className="mt-1 break-all text-base font-bold text-[var(--ink)] sm:text-xl">
                  ¥{costume.securityDepositAmount}
                </p>
              </div>
            </div>

            <div className="mt-5 border-t border-[var(--border)] pt-4">
              <h2 className="text-sm font-bold text-[var(--ink)]">尺码参考与套组说明</h2>
              {costume.descriptionNotes.trim() ? (
                <div
                  data-testid="costume-detail-notes"
                  className="mt-2 whitespace-pre-wrap break-words rounded-2xl bg-[var(--canvas)] px-4 py-3.5 text-sm leading-relaxed text-[var(--ink)]"
                >
                  {costume.descriptionNotes}
                </div>
              ) : (
                <p
                  data-testid="costume-detail-notes"
                  className="mt-2 rounded-2xl bg-[var(--canvas)] px-4 py-3.5 text-xs leading-relaxed text-[var(--muted)]"
                >
                  暂无额外说明，具体三围参考或加租配件请点击右下角「联系租衣」私聊确认。
                </p>
              )}
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <Link
                href="/rules"
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border border-[var(--border)] bg-[var(--canvas)] px-3 text-xs font-semibold text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent-strong)] sm:text-sm"
              >
                <BookOpenCheck className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                <span>查看租衣规则</span>
              </Link>
              <Link
                href="/packing"
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border border-[var(--border)] bg-[var(--canvas)] px-3 text-xs font-semibold text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent-strong)] sm:text-sm"
              >
                <PackageCheck className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                <span>返还打包规范</span>
              </Link>
            </div>
          </section>

          <section
            aria-label="图文配件清点预留区"
            data-testid="costume-checklist-slot"
            className="rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-5"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-[var(--ink)]">
              <ClipboardList className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              <span>图文配件清点表</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--muted)]">
              发件与返还清点配件明细即将上线，当前可通过右下角「联系租衣」确认全部包含配件。
            </p>
          </section>

          <section
            aria-label="档期排期月历预留区"
            data-testid="costume-schedule-slot"
            className="rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-5"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-[var(--ink)]">
              <CalendarClock className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              <span>公开档期月历</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--muted)]">
              脱敏公开排期月历即将上线，点击右下角「联系租衣」可一键复制本套服装名直接咨询心仪日期。
            </p>
          </section>
        </div>
      </article>
    </main>
  );
}
