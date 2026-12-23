"use client";

import { useEffect, useState } from "react";
import { Check, Copy, MessageCircleHeart, Sparkles, X } from "lucide-react";
import type { PublicOwnerProfile } from "@/domain/profile";
import { useContactContext } from "@/components/public/ContactContext";

interface ContactDrawerProps {
  profile: PublicOwnerProfile;
}

type ContactChannel = "wechat" | "qq" | "costume";

type CopyState = {
  target: ContactChannel;
  mode: "copied" | "fallback";
} | null;

function ContactCopyRow(props: {
  channel: "wechat" | "qq";
  label: string;
  buttonLabel: string;
  appLabel: string;
  value: string;
  copyState: CopyState;
  onCopy: (channel: ContactChannel, value: string) => void;
}) {
  const isCopied = props.copyState?.target === props.channel && props.copyState.mode === "copied";
  const showFeedback = props.copyState?.target === props.channel;

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--canvas)] p-3.5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <span className="text-xs font-medium text-[var(--muted)]">{props.label}</span>
          <input
            readOnly
            value={props.value}
            aria-label={props.label}
            onFocus={(e) => e.currentTarget.select()}
            className="mt-0.5 block w-full bg-transparent text-sm font-semibold text-[var(--ink)] outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => props.onCopy(props.channel, props.value)}
          data-testid={`copy-${props.channel}-button`}
          className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] shadow-xs ring-1 ring-[var(--border)] transition hover:bg-[var(--accent-soft)] hover:text-[var(--accent-strong)]"
        >
          {isCopied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-600" />
              <span>已复制</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>{props.buttonLabel}</span>
            </>
          )}
        </button>
      </div>
      {showFeedback ? (
        <p
          role="status"
          data-testid={`copy-feedback-${props.channel}`}
          className="mt-2 text-xs font-medium text-emerald-700"
        >
          {isCopied
            ? `已复制${props.label}，打开 ${props.appLabel} 粘贴搜索即可添加`
            : `当前浏览器不支持自动复制，请长按上方${props.label}手动复制`}
        </p>
      ) : null}
    </div>
  );
}

function ContactQrCard(props: { url: string; alt: string; caption: string; testId: string }) {
  return (
    <figure className="rounded-2xl border border-[var(--border)] bg-[var(--canvas)] p-3 text-center">
      <img
        src={props.url}
        alt={props.alt}
        data-testid={props.testId}
        className="mx-auto aspect-square w-44 max-w-full rounded-xl bg-white object-contain p-1.5"
      />
      <figcaption className="mt-2 text-xs text-[var(--muted)]">{props.caption}</figcaption>
    </figure>
  );
}

export function ContactDrawer({ profile }: ContactDrawerProps) {
  const { activeCostume } = useContactContext();
  const [open, setOpen] = useState(false);
  const [copyState, setCopyState] = useState<CopyState>(null);

  useEffect(() => {
    setCopyState(null);
  }, [activeCostume?.slug, open]);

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

  async function handleCopy(target: ContactChannel, value: string) {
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

  const costumeInquiryText = activeCostume
    ? `你好，想咨询「${activeCostume.title}」（${activeCostume.characterName} · ${activeCostume.sizeLabel}）的档期`
    : "";
  const isCostumeCopied = copyState?.target === "costume" && copyState.mode === "copied";
  const showCostumeFeedback = copyState?.target === "costume";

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

            <div className="space-y-4">
              {activeCostume ? (
                <div
                  data-testid="contact-costume-quick-copy"
                  className="rounded-2xl border border-[#f5d2df] bg-[var(--accent-soft)]/70 p-3.5"
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-strong)]">
                    <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>当前浏览服装（可选快捷复制）</span>
                  </div>
                  <input
                    readOnly
                    value={costumeInquiryText}
                    aria-label="当前咨询服装名称"
                    onFocus={(e) => e.currentTarget.select()}
                    className="mt-1.5 block w-full truncate bg-transparent text-xs font-medium text-[var(--ink)] outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleCopy("costume", costumeInquiryText)}
                    data-testid="copy-costume-button"
                    className="mt-2.5 inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[var(--accent-strong)]"
                  >
                    {isCostumeCopied ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        <span>已复制当前服装名</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>一键复制当前服装名去咨询</span>
                      </>
                    )}
                  </button>
                  {showCostumeFeedback ? (
                    <p
                      role="status"
                      data-testid="copy-feedback-costume"
                      className="mt-2 break-all text-xs font-medium text-emerald-700 sm:break-words"
                    >
                      {isCostumeCopied
                        ? `已复制「${activeCostume.title}」咨询话术，私聊直接粘贴即可`
                        : "当前浏览器不支持自动复制，请长按上方服装话术手动复制"}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {!hasAnyContact ? (
                <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--canvas)] px-4 py-6 text-center text-sm text-[var(--muted)]">
                  博主暂未配置 QQ / 微信联系方式，请通过抖音私信联系。
                </div>
              ) : (
                <>
                  {profile.wechatId ? (
                    <ContactCopyRow
                      channel="wechat"
                      label="微信号"
                      buttonLabel="复制微信"
                      appLabel="微信"
                      value={profile.wechatId}
                      copyState={copyState}
                      onCopy={handleCopy}
                    />
                  ) : null}

                  {profile.qqNumber ? (
                    <ContactCopyRow
                      channel="qq"
                      label="QQ 号"
                      buttonLabel="复制 QQ"
                      appLabel="QQ"
                      value={profile.qqNumber}
                      copyState={copyState}
                      onCopy={handleCopy}
                    />
                  ) : null}

                  {profile.wechatQrUrl || profile.qqQrUrl ? (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {profile.wechatQrUrl ? (
                        <ContactQrCard
                          url={profile.wechatQrUrl}
                          alt="博主微信二维码"
                          caption="微信二维码 · 长按识别添加"
                          testId="contact-wechat-qr"
                        />
                      ) : null}
                      {profile.qqQrUrl ? (
                        <ContactQrCard
                          url={profile.qqQrUrl}
                          alt="博主 QQ 二维码"
                          caption="QQ 二维码 · 长按识别添加"
                          testId="contact-qq-qr"
                        />
                      ) : null}
                    </div>
                  ) : null}
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
