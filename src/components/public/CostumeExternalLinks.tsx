"use client";

import { useState } from "react";
import { Check, Copy, ExternalLink, PlaySquare } from "lucide-react";
import {
  VIDEO_PLATFORM_LABELS,
  type PublicExternalVideoLink,
} from "@/domain/costume-media-shared";

interface CostumeExternalLinksProps {
  links: PublicExternalVideoLink[];
}

type CopyState = {
  id: number;
  mode: "copied" | "fallback";
} | null;

export function CostumeExternalLinks({ links }: CostumeExternalLinksProps) {
  const [copyState, setCopyState] = useState<CopyState>(null);

  if (links.length === 0) {
    return null;
  }

  async function handleCopyText(params: { id: number; text: string }) {
    if (!params.text) return;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(params.text);
        setCopyState({ id: params.id, mode: "copied" });
      } else {
        setCopyState({ id: params.id, mode: "fallback" });
      }
    } catch {
      setCopyState({ id: params.id, mode: "fallback" });
    }
  }

  return (
    <section
      aria-label="同款抖音与小红书正片"
      data-testid="costume-external-links"
      className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs sm:p-6"
    >
      <div className="flex items-center gap-2">
        <PlaySquare className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
        <h2 className="text-sm font-bold text-[var(--ink)] sm:text-base">
          同款抖音 / 小红书正片
        </h2>
      </div>
      <p className="mt-1 text-xs text-[var(--muted)]">
        长视频托管在抖音 / 小红书，支持安全外跳或一键复制口令在 App 内打开观看。
      </p>

      <div className="mt-4 space-y-3">
        {links.map((link) => {
          const platformLabel = VIDEO_PLATFORM_LABELS[link.platform];
          const copyableValue = link.shareToken.trim() || link.url;
          const isToken = link.shareToken.trim().length > 0;
          const isCopied = copyState?.id === link.id && copyState.mode === "copied";
          const showFeedback = copyState?.id === link.id;

          return (
            <article
              key={link.id}
              data-testid={`costume-video-card-${link.id}`}
              className="rounded-2xl border border-[var(--border)] bg-[var(--canvas)] p-3.5"
            >
              <div className="flex items-start gap-3">
                {link.coverImageUrl ? (
                  <img
                    src={link.coverImageUrl}
                    alt={`${link.title} 视频封面`}
                    loading="lazy"
                    data-testid={`costume-video-cover-${link.id}`}
                    className="h-16 w-20 shrink-0 rounded-xl border border-[var(--border)] object-cover"
                  />
                ) : (
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                    <PlaySquare className="h-5 w-5" aria-hidden="true" />
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <span
                    className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      link.platform === "douyin"
                        ? "bg-stone-900 text-white"
                        : "bg-rose-100 text-rose-700"
                    }`}
                  >
                    {platformLabel}正片
                  </span>
                  <h3 className="mt-1.5 break-words text-sm font-bold text-[var(--ink)]">
                    {link.title}
                  </h3>
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <a
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid={`costume-video-open-link-${link.id}`}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-strong)] ring-1 ring-[var(--border)] transition hover:bg-[var(--accent-soft)]"
                    >
                      <span>前往{platformLabel}观看</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                    <button
                      type="button"
                      onClick={() => handleCopyText({ id: link.id, text: copyableValue })}
                      data-testid={`copy-costume-video-token-${link.id}`}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] ring-1 ring-[var(--border)] transition hover:bg-[var(--accent-soft)] hover:text-[var(--accent-strong)]"
                    >
                      {isCopied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                          <span>已复制</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isToken ? "复制口令" : "复制链接"}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {isToken || (showFeedback && !isCopied) ? (
                <div className="mt-3 border-t border-[var(--border)] pt-2.5">
                  <input
                    readOnly
                    value={copyableValue}
                    aria-label={`${link.title} ${isToken ? "分享口令" : "视频链接"}`}
                    onFocus={(event) => event.currentTarget.select()}
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 text-xs text-[var(--ink)] outline-none"
                  />
                </div>
              ) : null}

              {showFeedback ? (
                <p
                  role="status"
                  data-testid={`copy-costume-video-feedback-${link.id}`}
                  className={`mt-2 text-xs font-medium ${
                    isCopied ? "text-emerald-700" : "text-amber-700"
                  }`}
                >
                  {isCopied
                    ? `已复制${platformLabel}${isToken ? "口令" : "链接"}，打开 ${platformLabel} App 即可观看`
                    : `当前浏览器不支持自动复制，请长按上方${isToken ? "口令框" : "链接框"}手动复制`}
                </p>
              ) : null}
            </article>
          );
        })}
      </div>
    </section>
  );
}
