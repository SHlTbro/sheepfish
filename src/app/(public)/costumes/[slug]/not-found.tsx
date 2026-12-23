import Link from "next/link";
import { ArrowLeft, SearchX } from "lucide-react";

export default function CostumeNotFoundPage() {
  return (
    <main className="mx-auto w-full max-w-xl px-4 pt-12 sm:px-6">
      <section
        data-testid="costume-not-found"
        className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center shadow-xs"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
          <SearchX className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-lg font-bold text-[var(--ink)]">未找到该服装套组</h1>
        <p className="mt-2 text-xs leading-relaxed text-[var(--muted)] sm:text-sm">
          这套服装可能尚未上架、已下架或链接已变更，可以返回衣橱看看其他可租款式。
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-5 text-sm font-semibold text-white transition hover:bg-[var(--accent-strong)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>返回次元衣橱</span>
        </Link>
      </section>
    </main>
  );
}
