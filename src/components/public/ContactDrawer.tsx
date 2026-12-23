"use client";

import { useEffect, useState } from "react";
import { Check, Copy, MessageCircleHeart, X } from "lucide-react";
import type { PublicOwnerProfile } from "@/domain/profile";

interface ContactDrawerProps {
  profile: PublicOwnerProfile;
}

type CopyState = {
  target: "qq" | "wechat";
  mode: "copied" | "fallback";
} | null;

export function ContactDrawer({ profile }: ContactDrawerProps) {
  const [open, setOpen] = useState(false);
  const [copyState, setCopyState] = useState<CopyState>(null);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  async function handleCopy(target: "qq" | "wechat", value: string) {
    if (!value) return;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(value);
        setCopyState({ target, mode: "copied" });
      } else {
        setCopyState({ target, mode: "fallback" });
      }
    } catch {
      setCopyState({ target, mode: "fallback" });
    }
  }

  const hasAnyContact = Boolean(
    profile.qqNumber || profile.wechatId || profile.qqQrUrl || profile.wechatQrUrl
  );

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-testid="floating-contact-button"
        className="fixed right-4 bottom-5 z-40 inline-flex min-h-12 items-center gap-2 rounded-full bg-[var(--accent)] px-5 py-3 text-sm font-semibold text-white shadow-[0_12px_28px_rgba(200,75,120,0.34)] transition hover:bg-[var(--accent-strong)] active:scale-[0.98]"
      >
        <MessageCircleHeart className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>联系租衣</span>
      </button>

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-[2px] sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="联系博主租衣"
          data-testid="contact-drawer"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setOpen(false);
            }
          }}
        >
          <div className="max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-[var(--surface)] p-5 shadow-2xl sm:rounded-3xl sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
              <div>
                <h2 className="text-base font-bold text-[var(--ink)]">联系博主咨询档期与租衣</h2>
                <p className="mt-0.5 text-xs text-[var(--muted)]">
                  直接加 QQ 或微信私聊核对档期与细节，无需站内下单
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="关闭联系窗口"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--border)] text-[var(--muted)] transition hover:bg-[var(--canvas)] hover:text-[var(--ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!hasAnyContact ? (
              <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--canvas)] px-4 py-6 text-center text-sm text-[var(--muted)]">
                博主暂未配置 QQ / 微信联系方式，请通过抖音私信联系。
              </div>
            ) : (
              <div className="space-y-4">
                {profile.wechatId ? (
                  <div className="rounded-2xl border border-[var(--border)] bg-[var(--canvas)] p-3.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <span className="text-xs font-medium text-[var(--muted)]">微信号</span>
                        <input
                          readOnly
                          value={profile.wechatId}
                          aria-label="微信号"
                          onFocus={(e) => e.currentTarget.select()}
                          className="mt-0.5 block w-full bg-transparent text-sm font-semibold text-[var(--ink)] outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy("wechat", profile.wechatId)}
                        data-testid="copy-wechat-button"
                        className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] shadow-xs ring-1 ring-[var(--border)] transition hover:bg-[var(--accent-soft)] hover:text-[var(--accent-strong)]"
                      >
                        {copyState?.target === "wechat" && copyState.mode === "copied" ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                            <span>已复制</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>复制微信</span>
                          </>
                        )}
                      </button>
                    </div>
                    {copyState?.target === "wechat" ? (
                      <p
                        role="status"
                        data-testid="copy-feedback-wechat"
                        className="mt-2 text-xs font-medium text-emerald-700"
                      >
                        {copyState.mode === "copied"
                          ? "已复制微信号，打开微信粘贴搜索即可添加"
                          : "当前浏览器不支持自动复制，请长按上方微信号手动复制"}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {profile.qqNumber ? (
                  <div className="rounded-2xl border border-[var(--border)] bg-[var(--canvas)] p-3.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <span className="text-xs font-medium text-[var(--muted)]">QQ 号</span>
                        <input
                          readOnly
                          value={profile.qqNumber}
                          aria-label="QQ 号"
                          onFocus={(e) => e.currentTarget.select()}
                          className="mt-0.5 block w-full bg-transparent text-sm font-semibold text-[var(--ink)] outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy("qq", profile.qqNumber)}
                        data-testid="copy-qq-button"
                        className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] shadow-xs ring-1 ring-[var(--border)] transition hover:bg-[var(--accent-soft)] hover:text-[var(--accent-strong)]"
                      >
                        {copyState?.target === "qq" && copyState.mode === "copied" ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                            <span>已复制</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>复制 QQ</span>
                          </>
                        )}
                      </button>
                    </div>
                    {copyState?.target === "qq" ? (
                      <p
                        role="status"
                        data-testid="copy-feedback-qq"
                        className="mt-2 text-xs font-medium text-emerald-700"
                      >
                        {copyState.mode === "copied"
                          ? "已复制 QQ 号，打开 QQ 粘贴搜索即可添加"
                          : "当前浏览器不支持自动复制，请长按上方 QQ 号手动复制"}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {profile.wechatQrUrl || profile.qqQrUrl ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {profile.wechatQrUrl ? (
                      <figure className="rounded-2xl border border-[var(--border)] bg-[var(--canvas)] p-3 text-center">
                        <img
                          src={profile.wechatQrUrl}
                          alt="博主微信二维码"
                          data-testid="contact-wechat-qr"
                          className="mx-auto aspect-square w-44 max-w-full rounded-xl bg-white object-contain p-1.5"
                        />
                        <figcaption className="mt-2 text-xs text-[var(--muted)]">
                          微信二维码 · 长按识别添加
                        </figcaption>
                      </figure>
                    ) : null}
                    {profile.qqQrUrl ? (
                      <figure className="rounded-2xl border border-[var(--border)] bg-[var(--canvas)] p-3 text-center">
                        <img
                          src={profile.qqQrUrl}
                          alt="博主 QQ 二维码"
                          data-testid="contact-qq-qr"
                          className="mx-auto aspect-square w-44 max-w-full rounded-xl bg-white object-contain p-1.5"
                        />
                        <figcaption className="mt-2 text-xs text-[var(--muted)]">
                          QQ 二维码 · 长按识别添加
                        </figcaption>
                      </figure>
                    ) : null}
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
