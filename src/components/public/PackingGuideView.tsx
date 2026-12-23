"use client";

import { useEffect, useState } from "react";
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Copy,
  ExternalLink,
  PackageCheck,
  PlaySquare,
  RotateCcw,
  X,
  ZoomIn,
} from "lucide-react";
import {
  VIDEO_PLATFORM_LABELS,
  type PublicPackingStep,
} from "@/domain/rules-shared";

interface PackingGuideViewProps {
  steps: PublicPackingStep[];
}

interface LightboxState {
  stepTitle: string;
  photos: readonly { url: string }[];
  index: number;
}

type TokenCopyState = {
  key: string;
  mode: "copied" | "fallback";
} | null;

export function PackingGuideView({ steps }: PackingGuideViewProps) {
  const [checkedIds, setCheckedIds] = useState<number[]>([]);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const [copyState, setCopyState] = useState<TokenCopyState>(null);

  const checklistItems = steps.filter(
    (step): step is PublicPackingStep & { checklistTip: string } =>
      typeof step.checklistTip === "string" && step.checklistTip.trim().length > 0
  );

  useEffect(() => {
    if (!lightbox) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setLightbox(null);
      } else if (event.key === "ArrowLeft") {
        setLightbox((prev) =>
          prev && prev.photos.length > 1
            ? {
                ...prev,
                index: (prev.index - 1 + prev.photos.length) % prev.photos.length,
              }
            : prev
        );
      } else if (event.key === "ArrowRight") {
        setLightbox((prev) =>
          prev && prev.photos.length > 1
            ? {
                ...prev,
                index: (prev.index + 1) % prev.photos.length,
              }
            : prev
        );
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightbox]);

  function toggleCheck(stepId: number) {
    setCheckedIds((prev) =>
      prev.includes(stepId) ? prev.filter((id) => id !== stepId) : [...prev, stepId]
    );
  }

  async function handleCopyShareToken(params: { key: string; token: string }) {
    if (!params.token) return;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(params.token);
        setCopyState({ key: params.key, mode: "copied" });
      } else {
        setCopyState({ key: params.key, mode: "fallback" });
      }
    } catch {
      setCopyState({ key: params.key, mode: "fallback" });
    }
  }

  if (steps.length === 0) {
    return (
      <section
        data-testid="packing-empty-state"
        className="mt-5 rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-6 py-12 text-center"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
          <PackageCheck className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="mt-4 text-base font-bold text-[var(--ink)]">
          返还打包步骤正在整理更新中
        </h2>
        <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-[var(--muted)] sm:text-sm">
          博主暂未发布公开打包步骤。寄回前如有防压或分装疑问，请点击右下角「联系租衣」私聊确认。
        </p>
      </section>
    );
  }

  const completedCount = checklistItems.filter((item) => checkedIds.includes(item.id)).length;
  const allCompleted = checklistItems.length > 0 && completedCount === checklistItems.length;

  return (
    <div className="mt-5 space-y-6">
      {checklistItems.length > 0 ? (
        <section
          aria-label="寄回前自检清单"
          data-testid="packing-selfcheck-card"
          className="rounded-3xl border border-[#f2c6d7] bg-gradient-to-br from-[#fff5f8] via-[#ffffff] to-[#fffaf5] p-5 shadow-[0_8px_24px_rgba(30,25,36,0.04)] sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              <h2 className="text-sm font-bold text-[var(--ink)] sm:text-base">
                寄回前逐项自检清单
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <span
                data-testid="packing-selfcheck-progress"
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  allCompleted
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-[var(--accent-soft)] text-[var(--accent-strong)]"
                }`}
              >
                {allCompleted
                  ? `已全部自检完成（${completedCount}/${checklistItems.length}）`
                  : `已勾选 ${completedCount}/${checklistItems.length} 项`}
              </span>
              {completedCount > 0 ? (
                <button
                  type="button"
                  onClick={() => setCheckedIds([])}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--ink)]"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>重置</span>
                </button>
              ) : null}
            </div>
          </div>

          <p className="mt-1 text-xs text-[var(--muted)]">
            本地点选核对即可，无需登录；封箱前逐条打勾防漏装。
          </p>

          <div className="mt-3.5 space-y-2">
            {checklistItems.map((item) => {
              const checked = checkedIds.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  data-testid={`selfcheck-item-${item.id}`}
                  onClick={() => toggleCheck(item.id)}
                  className={`flex min-h-11 w-full items-start gap-3 rounded-2xl border px-3.5 py-2.5 text-left text-xs transition sm:text-sm ${
                    checked
                      ? "border-emerald-200 bg-emerald-50/70 text-emerald-900"
                      : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)]"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                      checked
                        ? "border-emerald-600 bg-emerald-600 text-white"
                        : "border-[var(--border)] bg-[var(--canvas)]"
                    }`}
                  >
                    {checked ? <Check className="h-3.5 w-3.5" /> : null}
                  </span>
                  <span
                    className={`min-w-0 flex-1 break-words leading-relaxed ${
                      checked ? "line-through opacity-80" : ""
                    }`}
                  >
                    {item.checklistTip}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      <section aria-label="分步打包说明" data-testid="packing-steps-list" className="space-y-4">
        {steps.map((step, index) => (
          <article
            key={step.id}
            data-testid="public-packing-step"
            className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[0_8px_24px_rgba(30,25,36,0.04)] sm:p-6"
          >
            <div className="flex items-center gap-2.5">
              <span className="inline-flex rounded-full bg-[var(--accent)] px-2.5 py-0.5 text-[11px] font-bold tracking-wide text-white">
                STEP {String(index + 1).padStart(2, "0")}
              </span>
            </div>

            <h2 className="mt-2.5 text-base font-bold text-[var(--ink)] break-words sm:text-lg">
              {step.title}
            </h2>
            <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-[var(--muted)]">
              {step.description}
            </p>

            {step.checklistTip ? (
              <div className="mt-3 flex items-start gap-2 rounded-2xl bg-[var(--canvas)] px-3.5 py-2.5 text-xs font-medium text-[var(--ink)]">
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]"
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 break-words">要点：{step.checklistTip}</span>
              </div>
            ) : null}

            {step.photos.length > 0 ? (
              <div className="mt-4">
                <p className="mb-2 text-xs font-semibold text-[var(--muted)]">
                  步骤实拍图（点击可放大查看）
                </p>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {step.photos.map((photo, photoIdx) => (
                    <button
                      key={`${step.id}-photo-${photoIdx}`}
                      type="button"
                      data-testid="packing-step-photo-btn"
                      onClick={() =>
                        setLightbox({
                          stepTitle: step.title,
                          photos: step.photos,
                          index: photoIdx,
                        })
                      }
                      aria-label={`放大查看 ${step.title} 第 ${photoIdx + 1} 张实拍图`}
                      className="group relative overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--canvas)]"
                    >
                      <img
                        src={photo.url}
                        alt={`${step.title} 实拍图 ${photoIdx + 1}`}
                        data-testid="packing-step-photo-img"
                        className="aspect-[4/3] w-full object-cover transition group-hover:scale-[1.03]"
                      />
                      <span className="pointer-events-none absolute right-2 bottom-2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-white">
                        <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {step.videoLinks.length > 0 ? (
              <div className="mt-4 space-y-2.5">
                <p className="text-xs font-semibold text-[var(--muted)]">
                  站外装箱讲解视频（点击跳转或在 App 内粘贴口令打开）
                </p>
                {step.videoLinks.map((link, linkIdx) => {
                  const tokenKey = `${step.id}-${linkIdx}`;
                  const isCopied =
                    copyState?.key === tokenKey && copyState.mode === "copied";
                  const showFeedback = copyState?.key === tokenKey;
                  const platformLabel = VIDEO_PLATFORM_LABELS[link.platform];

                  return (
                    <div
                      key={tokenKey}
                      data-testid="packing-video-card"
                      className="rounded-2xl border border-[var(--border)] bg-[var(--canvas)] p-3.5"
                    >
                      <div className="flex items-start gap-3">
                        {link.coverImageUrl ? (
                          <img
                            src={link.coverImageUrl}
                            alt={`${link.title} 视频封面`}
                            className="h-16 w-20 shrink-0 rounded-xl border border-[var(--border)] object-cover"
                          />
                        ) : (
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                            <PlaySquare className="h-5 w-5" aria-hidden="true" />
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-strong)]">
                              {platformLabel}视频
                            </span>
                          </div>
                          <h3 className="mt-1 text-sm font-bold text-[var(--ink)] break-words">
                            {link.title}
                          </h3>
                          <a
                            href={link.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            data-testid="packing-video-open-link"
                            className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-strong)] ring-1 ring-[var(--border)] transition hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]"
                          >
                            <span>前往{platformLabel}观看</span>
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          </a>
                        </div>
                      </div>

                      {link.shareToken ? (
                        <div className="mt-3 border-t border-[var(--border)] pt-3">
                          <div className="flex items-center justify-between gap-2">
                            <input
                              readOnly
                              value={link.shareToken}
                              aria-label={`${link.title} 分享口令`}
                              onFocus={(e) => e.currentTarget.select()}
                              className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 text-xs text-[var(--ink)] outline-none"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                handleCopyShareToken({ key: tokenKey, token: link.shareToken })
                              }
                              data-testid="copy-video-token-btn"
                              className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-xl bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--ink)] ring-1 ring-[var(--border)] transition hover:bg-[var(--accent-soft)] hover:text-[var(--accent-strong)]"
                            >
                              {isCopied ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                                  <span>已复制</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>复制口令</span>
                                </>
                              )}
                            </button>
                          </div>

                          {showFeedback ? (
                            <p
                              role="status"
                              data-testid="copy-video-token-feedback"
                              className={`mt-2 text-xs font-medium ${
                                isCopied ? "text-emerald-700" : "text-amber-700"
                              }`}
                            >
                              {isCopied
                                ? `已复制${platformLabel}口令，打开 ${platformLabel} App 即可直接观看`
                                : `当前浏览器不支持自动复制，请长按上方口令框手动复制`}
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : null}
          </article>
        ))}
      </section>

      {lightbox ? (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/85 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={`${lightbox.stepTitle} 实拍大图`}
          data-testid="packing-photo-lightbox"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setLightbox(null);
            }
          }}
        >
          <div className="mb-3 flex w-full max-w-3xl items-center justify-between gap-3 text-white">
            <p className="min-w-0 truncate text-sm font-semibold">
              {lightbox.stepTitle}（{lightbox.index + 1}/{lightbox.photos.length}）
            </p>
            <button
              type="button"
              onClick={() => setLightbox(null)}
              data-testid="lightbox-close-button"
              aria-label="关闭大图预览"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <div className="relative flex w-full max-w-3xl items-center justify-center">
            {lightbox.photos.length > 1 ? (
              <button
                type="button"
                aria-label="上一张步骤图"
                data-testid="lightbox-prev-button"
                onClick={() =>
                  setLightbox((prev) =>
                    prev
                      ? {
                          ...prev,
                          index: (prev.index - 1 + prev.photos.length) % prev.photos.length,
                        }
                      : prev
                  )
                }
                className="absolute left-2 top-1/2 z-10 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-xs transition hover:bg-black/80"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
            ) : null}

            <img
              src={lightbox.photos[lightbox.index]?.url}
              alt={`${lightbox.stepTitle} 放大预览`}
              data-testid="lightbox-active-image"
              className="max-h-[75dvh] min-w-0 max-w-full rounded-2xl object-contain"
            />

            {lightbox.photos.length > 1 ? (
              <button
                type="button"
                aria-label="下一张步骤图"
                data-testid="lightbox-next-button"
                onClick={() =>
                  setLightbox((prev) =>
                    prev
                      ? {
                          ...prev,
                          index: (prev.index + 1) % prev.photos.length,
                        }
                      : prev
                  )
                }
                className="absolute right-2 top-1/2 z-10 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-xs transition hover:bg-black/80"
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
