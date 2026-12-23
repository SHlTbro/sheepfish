import Link from "next/link";
import { ArrowLeft, BookOpenCheck, PackageCheck } from "lucide-react";
import { listPublicPackingSteps } from "@/domain/rules";
import { getRuntime } from "@/lib/runtime";
import { PackingGuideView } from "@/components/public/PackingGuideView";

export const dynamic = "force-dynamic";

export default async function PublicPackingPage() {
  const runtime = await getRuntime();
  const steps = await listPublicPackingSteps(runtime.db);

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
          href="/rules"
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)] hover:text-[var(--accent-strong)]"
        >
          <BookOpenCheck className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
          <span>租衣与赔偿规则</span>
        </Link>
      </div>

      <header className="mt-4 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[0_10px_30px_rgba(30,25,36,0.04)] sm:p-7">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-strong)]">
          <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
          <span>寄回指南 · 防压防漏装</span>
        </div>
        <h1 className="mt-2.5 text-xl font-bold tracking-tight text-[var(--ink)] sm:text-2xl">
          返还打包规范
        </h1>
        <p className="mt-1.5 text-xs leading-relaxed text-[var(--muted)] sm:text-sm">
          请按以下分步图文指引与站外视频教程打包寄回，封箱前逐条勾选自检清单，帮助快速完成验收并全额退还押金。
        </p>
      </header>

      <PackingGuideView steps={steps} />
    </main>
  );
}
