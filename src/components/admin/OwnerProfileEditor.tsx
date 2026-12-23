"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, ImageUp, Loader2, Save } from "lucide-react";
import type { AdminOwnerProfile, ProfileImageSlot } from "@/domain/profile";

interface OwnerProfileEditorProps {
  initialProfile: Omit<AdminOwnerProfile, "updatedAt">;
}

interface ImageSlotConfig {
  slot: ProfileImageSlot;
  title: string;
  hint: string;
  urlField: "avatarUrl" | "qqQrUrl" | "wechatQrUrl";
}

const IMAGE_SLOTS: readonly ImageSlotConfig[] = [
  {
    slot: "avatar",
    title: "博主头像",
    hint: "自动压缩为 WebP，展示在前台衣橱头部名片",
    urlField: "avatarUrl",
  },
  {
    slot: "wechatQr",
    title: "微信二维码",
    hint: "悬浮联系抽屉高清展示，支持微信/QQ 内长按识别",
    urlField: "wechatQrUrl",
  },
  {
    slot: "qqQr",
    title: "QQ 二维码",
    hint: "悬浮联系抽屉高清展示，方便粉丝直接扫码加好友",
    urlField: "qqQrUrl",
  },
];

export function OwnerProfileEditor({ initialProfile }: OwnerProfileEditorProps) {
  const router = useRouter();
  const [profile, setProfile] = useState(initialProfile);
  const [displayName, setDisplayName] = useState(initialProfile.displayName);
  const [douyinHandle, setDouyinHandle] = useState(initialProfile.douyinHandle);
  const [announcement, setAnnouncement] = useState(initialProfile.announcement ?? "");
  const [qqNumber, setQqNumber] = useState(initialProfile.qqNumber);
  const [wechatId, setWechatId] = useState(initialProfile.wechatId);
  const [defaultWatermarkText, setDefaultWatermarkText] = useState(
    initialProfile.defaultWatermarkText
  );

  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [uploadingSlot, setUploadingSlot] = useState<ProfileImageSlot | null>(null);
  const [slotErrors, setSlotErrors] = useState<Partial<Record<ProfileImageSlot, string>>>({});
  const [slotSuccess, setSlotSuccess] = useState<Partial<Record<ProfileImageSlot, string>>>({});

  async function handleSaveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setSaveMessage(null);
    setSaveError(null);

    try {
      const response = await fetch("/api/admin/profile", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          displayName,
          douyinHandle,
          announcement,
          qqNumber,
          wechatId,
          defaultWatermarkText,
        }),
      });

      const payload = (await response.json().catch(() => null)) as {
        error?: string;
        profile?: Omit<AdminOwnerProfile, "updatedAt">;
      } | null;

      if (!response.ok || !payload?.profile) {
        setSaveError(payload?.error ?? "保存失败，请检查填写内容");
        return;
      }

      setProfile(payload.profile);
      setDisplayName(payload.profile.displayName);
      setDouyinHandle(payload.profile.douyinHandle);
      setAnnouncement(payload.profile.announcement ?? "");
      setQqNumber(payload.profile.qqNumber);
      setWechatId(payload.profile.wechatId);
      setDefaultWatermarkText(payload.profile.defaultWatermarkText);
      setSaveMessage("名片与联系方式已保存并同步到前台");
      router.refresh();
    } catch {
      setSaveError("网络异常，未能保存更改");
    } finally {
      setSaving(false);
    }
  }

  async function handleImageUpload(slot: ProfileImageSlot, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || uploadingSlot !== null) return;

    setUploadingSlot(slot);
    setSlotErrors((prev) => ({ ...prev, [slot]: undefined }));
    setSlotSuccess((prev) => ({ ...prev, [slot]: undefined }));

    try {
      const formData = new FormData();
      formData.append("slot", slot);
      formData.append("file", file);

      const response = await fetch("/api/admin/profile/image", {
        method: "POST",
        body: formData,
      });

      const payload = (await response.json().catch(() => null)) as {
        error?: string;
        profile?: Omit<AdminOwnerProfile, "updatedAt">;
      } | null;

      if (!response.ok || !payload?.profile) {
        setSlotErrors((prev) => ({
          ...prev,
          [slot]: payload?.error ?? "上传失败，请更换真实图片文件重试",
        }));
        return;
      }

      setProfile(payload.profile);
      setSlotSuccess((prev) => ({ ...prev, [slot]: "已压缩为 WebP 并保存" }));
      router.refresh();
    } catch {
      setSlotErrors((prev) => ({ ...prev, [slot]: "网络异常，上传中断" }));
    } finally {
      setUploadingSlot(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[var(--ink)]">博主名片与私域联系设置</h1>
        <p className="mt-1 text-xs text-[var(--muted)] sm:text-sm">
          保存后立即同步到前台次元衣橱头部与常驻悬浮联系抽屉。
        </p>
      </div>

      <form
        onSubmit={handleSaveProfile}
        className="space-y-5 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs sm:p-6"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="profile-display-name" className="block text-xs font-semibold text-[var(--ink)]">
              博主展示昵称 *
            </label>
            <input
              id="profile-display-name"
              name="displayName"
              type="text"
              required
              maxLength={60}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="mt-1.5 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
            />
          </div>

          <div>
            <label htmlFor="profile-douyin" className="block text-xs font-semibold text-[var(--ink)]">
              抖音账号 / 昵称
            </label>
            <input
              id="profile-douyin"
              name="douyinHandle"
              type="text"
              maxLength={60}
              value={douyinHandle}
              onChange={(e) => setDouyinHandle(e.target.value)}
              placeholder="例如：@sheepfish_cos"
              className="mt-1.5 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
            />
          </div>
        </div>

        <div>
          <label htmlFor="profile-announcement" className="block text-xs font-semibold text-[var(--ink)]">
            首页置顶公告（留空则前台自动隐藏）
          </label>
          <textarea
            id="profile-announcement"
            name="announcement"
            rows={3}
            maxLength={300}
            value={announcement}
            onChange={(e) => setAnnouncement(e.target.value)}
            placeholder="例如：五一漫展档期开放预约中，租前请先看租衣与打包规则～"
            className="mt-1.5 block w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 py-2.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="profile-wechat" className="block text-xs font-semibold text-[var(--ink)]">
              微信号（支持一键复制）
            </label>
            <input
              id="profile-wechat"
              name="wechatId"
              type="text"
              maxLength={60}
              value={wechatId}
              onChange={(e) => setWechatId(e.target.value)}
              placeholder="输入个人微信号"
              className="mt-1.5 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
            />
          </div>

          <div>
            <label htmlFor="profile-qq" className="block text-xs font-semibold text-[var(--ink)]">
              QQ 号（支持一键复制）
            </label>
            <input
              id="profile-qq"
              name="qqNumber"
              type="text"
              maxLength={40}
              value={qqNumber}
              onChange={(e) => setQqNumber(e.target.value)}
              placeholder="输入个人 QQ 号"
              className="mt-1.5 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
            />
          </div>
        </div>

        <div>
          <label htmlFor="profile-watermark" className="block text-xs font-semibold text-[var(--ink)]">
            默认防盗水印文案（仅后台可见，用于后续服装图一键加水印）
          </label>
          <input
            id="profile-watermark"
            name="defaultWatermarkText"
            type="text"
            maxLength={80}
            value={defaultWatermarkText}
            onChange={(e) => setDefaultWatermarkText(e.target.value)}
            placeholder="例如：抖音 @sheepfish_cos 实拍"
            className="mt-1.5 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
          />
        </div>

        {saveError ? (
          <div
            role="alert"
            data-testid="profile-save-error"
            className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
          >
            {saveError}
          </div>
        ) : null}

        {saveMessage ? (
          <div
            role="status"
            data-testid="profile-save-success"
            className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{saveMessage}</span>
          </div>
        ) : null}

        <button
          type="submit"
          disabled={saving}
          data-testid="profile-save-button"
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-sm font-semibold text-white transition hover:bg-[var(--accent-strong)] disabled:opacity-60 sm:w-auto"
        >
          {saving ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>保存中...</span>
            </>
          ) : (
            <>
              <Save className="h-4 w-4" aria-hidden="true" />
              <span>保存名片与联系方式</span>
            </>
          )}
        </button>
      </form>

      <section className="space-y-3">
        <h2 className="text-base font-bold text-[var(--ink)]">头像与联系二维码图片</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {IMAGE_SLOTS.map((item) => {
            const currentUrl = profile[item.urlField];
            const isUploading = uploadingSlot === item.slot;
            const errMsg = slotErrors[item.slot];
            const okMsg = slotSuccess[item.slot];
            return (
              <div
                key={item.slot}
                className="flex flex-col justify-between rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-xs"
              >
                <div>
                  <h3 className="text-sm font-bold text-[var(--ink)]">{item.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">{item.hint}</p>

                  <div className="mt-3 flex aspect-square items-center justify-center overflow-hidden rounded-2xl border border-dashed border-[var(--border)] bg-[var(--canvas)]">
                    {currentUrl ? (
                      <img
                        src={currentUrl}
                        alt={item.title}
                        data-testid={`preview-${item.slot}`}
                        className="h-full w-full object-contain p-1.5"
                      />
                    ) : (
                      <span className="text-xs text-[var(--muted)]">暂未上传</span>
                    )}
                  </div>
                </div>

                <div className="mt-3 space-y-2">
                  <label className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3 text-xs font-semibold text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent-strong)]">
                    {isUploading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        <span>上传压缩中...</span>
                      </>
                    ) : (
                      <>
                        <ImageUp className="h-4 w-4" aria-hidden="true" />
                        <span>{currentUrl ? "重新上传" : "选择图片上传"}</span>
                      </>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingSlot !== null}
                      data-testid={`upload-${item.slot}`}
                      onChange={(e) => handleImageUpload(item.slot, e)}
                      className="sr-only"
                    />
                  </label>

                  {errMsg ? (
                    <p
                      role="alert"
                      data-testid={`error-${item.slot}`}
                      className="text-xs font-medium text-rose-700"
                    >
                      {errMsg}
                    </p>
                  ) : null}

                  {okMsg ? (
                    <p
                      role="status"
                      data-testid={`success-${item.slot}`}
                      className="text-xs font-medium text-emerald-700"
                    >
                      {okMsg}
                    </p>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
