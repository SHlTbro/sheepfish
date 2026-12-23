import Link from "next/link";
import {
  ArrowLeft,
  BookOpenCheck,
  PackageCheck,
  ShieldCheck,
  Video,
} from "lucide-react";
import {
  listPublicRuleSections,
  RULE_CATEGORY_LABELS,
  type PublicRuleSection,
} from "@/domain/rules";
import { getRuntime } from "@/lib/runtime";

export const dynamic = "force-dynamic";

function RuleCard({
  rule,
  emphasized = false,
}: {
  rule: PublicRuleSection;
  emphasized?: boolean;
}) {
  return (
    <article
      data-testid="public-rule-card"
      data-rule-category={rule.category}
      className={`rounded-3xl border p-5 shadow-[0_8px_24px_rgba(30,25,36,0.04)] sm:p-6 ${
        emphasized
          ? "border-[#f2c6d7] bg-gradient-to-br from-[#fff5f8] via-[#ffffff] to-[#fffaf5]"
          : "border-[var(--border)] bg-[var(--surface)]"
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
            emphasized
              ? "bg-[var(--accent)] text-white"
              : "bg-[var(--accent-soft)] text-[var(--accent-strong)]"
          }`}
        >
          {rule.category === "hygiene" ? (
            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
          ) : null}
          {rule.category === "unboxing" ? (
            <Video className="h-3 w-3" aria-hidden="true" />
          ) : null}
          <span>{RULE_CATEGORY_LABELS[rule.category]}</span>
        </span>
      </div>

      <h2 className="mt-2.5 text-base font-bold text-[var(--ink)] break-words sm:text-lg">
        {rule.title}
      </h2>

      <ol className="mt-3 space-y-2.5 text-sm leading-relaxed text-[var(--ink)]/90">
        {rule.items.map((item, idx) => (
          <li key={idx} className="flex items-start gap-2.5">
            <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[11px] font-bold text-[var(--accent-strong)]">
              {idx + 1}
            </span>
            <p className="min-w-0 flex-1 whitespace-pre-wrap break-words">{item}</p>
          </li>
        ))}
      </ol>
    </article>
  );
}

export default async function PublicRulesPage() {
  const runtime = await getRuntime();
  const rules = await listPublicRuleSections(runtime.db);
  const priorityRules = rules.filter(
    (rule) => rule.category === "hygiene" || rule.category === "unboxing"
  );
  const standardRules = rules.filter(
    (rule) => rule.category !== "hygiene" && rule.category !== "unboxing"
  );

  return (
    <main className="mx-auto w-full max-w-3xl px-4 pt-5 sm:px-6 sm:pt-8">
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-[var(--muted)] hover:text-[var(--ink)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>返回次元衣橱</span>
        </Link>
        <Link
          href="/packing"
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)] hover:text-[var(--accent-strong)]"
        >
          <PackageCheck className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
          <span>返还打包规范</span>
        </Link>
      </div>

      <header className="mt-4 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[0_10px_30px_rgba(30,25,36,0.04)] sm:p-7">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-strong)]">
          <BookOpenCheck className="h-3.5 w-3.5" aria-hidden="true" />
          <span>租前必读 · 透明公开</span>
        </div>
        <h1 className="mt-2.5 text-xl font-bold tracking-tight text-[var(--ink)] sm:text-2xl">
          租衣与赔偿规则
        </h1>
        <p className="mt-1.5 text-xs leading-relaxed text-[var(--muted)] sm:text-sm">
          定金锁档前请仔细阅读以下卫生保障、开箱视频、清洗抵扣与赔偿标准，减少双方扯皮。有特殊需求可直接点击右下角「联系租衣」提前沟通。
        </p>
      </header>

      {rules.length === 0 ? (
        <section
          data-testid="rules-empty-state"
          className="mt-5 rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-6 py-12 text-center"
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <BookOpenCheck className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-base font-bold text-[var(--ink)]">
            租衣规则正在整理更新中
          </h2>
          <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-[var(--muted)] sm:text-sm">
            博主暂未发布公开规则卡片。定金、押金、清洗抵扣及赔偿细则，请点击右下角「联系租衣」私聊确认后再锁档。
          </p>
        </section>
      ) : (
        <div className="mt-5 space-y-6">
          {priorityRules.length > 0 ? (
            <section aria-label="核心卫生与防扯皮须知" data-testid="rules-priority-section" className="space-y-3.5">
              <div className="flex items-center justify-between gap-2 px-1">
                <h2 className="text-sm font-bold text-[var(--accent-strong)] sm:text-base">
                  租前重点 · 卫生承诺与开箱视频规范
                </h2>
                <span className="text-[11px] text-[var(--muted)]">请务必逐条确认</span>
              </div>
              {priorityRules.map((rule) => (
                <RuleCard key={rule.id} rule={rule} emphasized />
              ))}
            </section>
          ) : null}

          {standardRules.length > 0 ? (
            <section aria-label="定金押金与赔偿细则" data-testid="rules-standard-section" className="space-y-3.5">
              {priorityRules.length > 0 ? (
                <div className="flex items-center justify-between gap-2 px-1">
                  <h2 className="text-sm font-bold text-[var(--ink)] sm:text-base">
                    档期、清洗与赔偿条款明细
                  </h2>
                </div>
              ) : null}
              {standardRules.map((rule) => (
                <RuleCard key={rule.id} rule={rule} />
              ))}
            </section>
          ) : null}
        </div>
      )}

      <div className="mt-6 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:flex sm:items-center sm:justify-between sm:p-5">
        <div className="min-w-0">
          <p className="text-sm font-bold text-[var(--ink)]">寄回前请对照打包规范与自检清单</p>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            避免遗漏小配饰或假发挤压变形，快速验收原路退押金。
          </p>
        </div>
        <Link
          href="/packing"
          className="mt-3 inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-soft)] px-4 text-xs font-semibold text-[var(--accent-strong)] transition hover:bg-[var(--accent)] hover:text-white sm:mt-0 sm:w-auto"
        >
          <PackageCheck className="h-4 w-4" aria-hidden="true" />
          <span>查看返还打包规范</span>
        </Link>
      </div>
    </main>
  );
}
