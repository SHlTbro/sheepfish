import Link from "next/link";
import { ArrowLeft, PackageCheck } from "lucide-react";

export const dynamic = "force-dynamic";

export default function PackingPlaceholderPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 pt-6 sm:px-6 sm:pt-10">
      <Link
        href="/"
        className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-[var(--muted)] hover:text-[var(--ink)]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        <span>返回次元衣橱</span>
      </Link>

      <section className="mt-4 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 text-center sm:p-10">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
          <PackageCheck className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-lg font-bold text-[var(--ink)] sm:text-xl">返还打包规范</h1>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[var(--muted)]">
          分步图文装箱指引与抖音 / 小红书讲解视频外链正在整理上线中。寄回前如有打包疑问，可直接点击右下角「联系租衣」。
        </p>
      </section>
    </main>
  );
}
