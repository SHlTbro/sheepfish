"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ExternalLink,
  Film,
  Image as ImageIcon,
  Loader2,
  Pencil,
  PlaySquare,
  Plus,
  ShieldCheck,
  Star,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  adminCoverUploadResponseSchema,
  adminLinkMutationResponseSchema,
  adminMediaMutationResponseSchema,
  MAX_SHORT_CLIP_MB,
  VIDEO_PLATFORM_LABELS,
  VIDEO_PLATFORMS,
  videoPlatformSchema,
  type SerializableAdminCostumeMedia,
  type SerializableAdminExternalVideoLink,
  type VideoPlatform,
} from "@/domain/costume-media-shared";
import { ConfirmModal } from "@/components/admin/ConfirmModal";
import {
  computeNextSortOrder,
  computeSwapSortOrders,
  sortByOrderAndId,
} from "@/lib/admin-order";

interface CostumeMediaManagerProps {
  costumeId: number;
  initialGalleryPhotos: SerializableAdminCostumeMedia[];
  initialShortClip: SerializableAdminCostumeMedia | null;
  initialLinks: SerializableAdminExternalVideoLink[];
  defaultWatermarkText: string;
}

interface LinkDraftState {
  editingId: number | null;
  platform: VideoPlatform;
  title: string;
  url: string;
  shareToken: string;
  coverImageUrl: string | null;
  coverObjectKey: string | null;
  sortOrder: number;
}

type PendingDelete =
  | { kind: "photo"; item: SerializableAdminCostumeMedia }
  | { kind: "clip"; item: SerializableAdminCostumeMedia }
  | { kind: "link"; item: SerializableAdminExternalVideoLink }
  | null;

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function createEmptyLinkDraft(links: readonly SerializableAdminExternalVideoLink[]): LinkDraftState {
  return {
    editingId: null,
    platform: "douyin",
    title: "",
    url: "",
    shareToken: "",
    coverImageUrl: null,
    coverObjectKey: null,
    sortOrder: computeNextSortOrder(links),
  };
}

export function CostumeMediaManager({
  costumeId,
  initialGalleryPhotos,
  initialShortClip,
  initialLinks,
  defaultWatermarkText,
}: CostumeMediaManagerProps) {
  const router = useRouter();

  const [galleryPhotos, setGalleryPhotos] = useState<SerializableAdminCostumeMedia[]>(
    () => sortByOrderAndId(initialGalleryPhotos)
  );
  const [shortClip, setShortClip] = useState<SerializableAdminCostumeMedia | null>(
    initialShortClip
  );
  const [links, setLinks] = useState<SerializableAdminExternalVideoLink[]>(
    () => sortByOrderAndId(initialLinks)
  );

  const [watermarkEnabled, setWatermarkEnabled] = useState(false);
  const [customWatermarkText, setCustomWatermarkText] = useState("");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [reorderingPhotos, setReorderingPhotos] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoNotice, setPhotoNotice] = useState<string | null>(null);

  const [uploadingClip, setUploadingClip] = useState(false);
  const [clipError, setClipError] = useState<string | null>(null);
  const [clipNotice, setClipNotice] = useState<string | null>(null);

  const [linkDraft, setLinkDraft] = useState<LinkDraftState>(() =>
    createEmptyLinkDraft(initialLinks)
  );
  const [uploadingCover, setUploadingCover] = useState(false);
  const [savingLink, setSavingLink] = useState(false);
  const [reorderingLinkId, setReorderingLinkId] = useState<number | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [linkNotice, setLinkNotice] = useState<string | null>(null);
  const [unsavedCoverKeys, setUnsavedCoverKeys] = useState<string[]>([]);
  const unsavedCoverKeysRef = useRef<string[]>([]);

  useEffect(() => {
    unsavedCoverKeysRef.current = unsavedCoverKeys;
  }, [unsavedCoverKeys]);

  useEffect(() => {
    return () => {
      const stale = unsavedCoverKeysRef.current;
      if (stale.length === 0) return;
      for (const key of stale) {
        void fetch(`/api/admin/costumes/${costumeId}/links/cover`, {
          method: "DELETE",
          keepalive: true,
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ objectKey: key }),
        }).catch(() => undefined);
      }
    };
  }, [costumeId]);

  const [pendingDelete, setPendingDelete] = useState<PendingDelete>(null);
  const [deletePending, setDeletePending] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function cleanupUnsavedCoverKeys(keys: readonly string[]) {
    for (const key of keys) {
      await fetch(`/api/admin/costumes/${costumeId}/links/cover`, {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ objectKey: key }),
      }).catch(() => undefined);
    }
  }

  async function handleGalleryPhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0 || uploadingPhoto) return;

    setUploadingPhoto(true);
    setPhotoError(null);
    setPhotoNotice(null);

    let uploadedCount = 0;
    try {
      for (const file of files) {
        const formData = new FormData();
        formData.set("kind", "gallery_photo");
        formData.set("watermarkEnabled", watermarkEnabled ? "true" : "false");
        if (customWatermarkText.trim()) {
          formData.set("watermarkText", customWatermarkText.trim());
        }
        formData.set("file", file);

        const response = await fetch(`/api/admin/costumes/${costumeId}/media`, {
          method: "POST",
          body: formData,
        });
        const parsed = adminMediaMutationResponseSchema.safeParse(
          await response.json().catch(() => null)
        );
        if (!response.ok || !parsed.success || !parsed.data.media) {
          const message =
            parsed.success && parsed.data.error
              ? parsed.data.error
              : "实拍图上传失败，请检查文件格式与大小后重试";
          setPhotoError(message);
          return;
        }

        const created = parsed.data.media;
        setGalleryPhotos((prev) => sortByOrderAndId([...prev, created]));
        uploadedCount += 1;
      }

      if (uploadedCount > 0) {
        setPhotoNotice(`已上传 ${uploadedCount} 张实拍图并转为 WebP`);
        router.refresh();
      }
    } catch {
      setPhotoError("网络异常，实拍图未能上传成功");
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function commitPhotoOrder(nextOrdered: SerializableAdminCostumeMedia[]) {
    setReorderingPhotos(true);
    setPhotoError(null);
    setPhotoNotice(null);
    try {
      const response = await fetch(`/api/admin/costumes/${costumeId}/media`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ orderedIds: nextOrdered.map((item) => item.id) }),
      });
      const parsed = adminMediaMutationResponseSchema.safeParse(
        await response.json().catch(() => null)
      );
      if (!response.ok || !parsed.success || !parsed.data.galleryPhotos) {
        setPhotoError(
          parsed.success && parsed.data.error ? parsed.data.error : "更新排序失败，请重试"
        );
        return;
      }
      setGalleryPhotos(sortByOrderAndId(parsed.data.galleryPhotos));
      setPhotoNotice("实拍图排序已更新");
      router.refresh();
    } catch {
      setPhotoError("网络异常，未能保存实拍图排序");
    } finally {
      setReorderingPhotos(false);
    }
  }

  async function handleMovePhoto(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= galleryPhotos.length || reorderingPhotos) return;
    const next = [...galleryPhotos];
    const current = next[index];
    const neighbor = next[target];
    if (!current || !neighbor) return;
    next[index] = neighbor;
    next[target] = current;
    await commitPhotoOrder(next);
  }

  async function handleMakeCover(index: number) {
    if (index <= 0 || index >= galleryPhotos.length || reorderingPhotos) return;
    const picked = galleryPhotos[index];
    if (!picked) return;
    const next = [picked, ...galleryPhotos.filter((_, idx) => idx !== index)];
    await commitPhotoOrder(next);
  }

  async function handleShortClipChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || uploadingClip) return;

    setUploadingClip(true);
    setClipError(null);
    setClipNotice(null);

    try {
      const formData = new FormData();
      formData.set("kind", "short_clip");
      formData.set("file", file);

      const response = await fetch(`/api/admin/costumes/${costumeId}/media`, {
        method: "POST",
        body: formData,
      });
      const parsed = adminMediaMutationResponseSchema.safeParse(
        await response.json().catch(() => null)
      );
      if (!response.ok || !parsed.success || !parsed.data.media) {
        const message =
          parsed.success && parsed.data.error
            ? parsed.data.error
            : `上身短展示仅支持 ${MAX_SHORT_CLIP_MB}MB 以内的 MP4/WebP/GIF，长视频请添加抖音或小红书外链卡片`;
        setClipError(message);
        return;
      }
      setShortClip(parsed.data.media);
      setClipNotice("上身短展示已保存");
      router.refresh();
    } catch {
      setClipError("网络异常，上身短展示上传失败");
    } finally {
      setUploadingClip(false);
    }
  }

  async function handleLinkCoverUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || uploadingCover) return;

    setUploadingCover(true);
    setLinkError(null);
    try {
      const formData = new FormData();
      formData.set("file", file);

      const response = await fetch(`/api/admin/costumes/${costumeId}/links/cover`, {
        method: "POST",
        body: formData,
      });
      const parsed = adminCoverUploadResponseSchema.safeParse(
        await response.json().catch(() => null)
      );
      if (!response.ok || !parsed.success || !parsed.data.url || !parsed.data.objectKey) {
        setLinkError(
          parsed.success && parsed.data.error ? parsed.data.error : "封面图上传失败，请重试"
        );
        return;
      }

      const previousDraftKey = linkDraft.coverObjectKey;
      if (previousDraftKey && unsavedCoverKeys.includes(previousDraftKey)) {
        await cleanupUnsavedCoverKeys([previousDraftKey]);
        setUnsavedCoverKeys((prev) => prev.filter((k) => k !== previousDraftKey));
      }

      const newKey = parsed.data.objectKey;
      setUnsavedCoverKeys((prev) => [...prev, newKey]);
      setLinkDraft((prev) => ({
        ...prev,
        coverImageUrl: parsed.data.url ?? null,
        coverObjectKey: newKey,
      }));
    } catch {
      setLinkError("网络异常，封面图未能上传");
    } finally {
      setUploadingCover(false);
    }
  }

  async function handleRemoveDraftCover() {
    const currentKey = linkDraft.coverObjectKey;
    setLinkDraft((prev) => ({
      ...prev,
      coverImageUrl: null,
      coverObjectKey: null,
    }));
    if (currentKey && unsavedCoverKeys.includes(currentKey)) {
      await cleanupUnsavedCoverKeys([currentKey]);
      setUnsavedCoverKeys((prev) => prev.filter((k) => k !== currentKey));
    }
  }

  async function handleCancelLinkEdit() {
    const keysToClean = [...unsavedCoverKeys];
    setUnsavedCoverKeys([]);
    setLinkDraft(createEmptyLinkDraft(links));
    setLinkError(null);
    if (keysToClean.length > 0) {
      await cleanupUnsavedCoverKeys(keysToClean);
    }
  }

  function handleStartEditLink(link: SerializableAdminExternalVideoLink) {
    const staleKeys = unsavedCoverKeys.filter((k) => k !== link.coverObjectKey);
    setUnsavedCoverKeys([]);
    if (staleKeys.length > 0) {
      void cleanupUnsavedCoverKeys(staleKeys);
    }
    setLinkError(null);
    setLinkNotice(null);
    setLinkDraft({
      editingId: link.id,
      platform: link.platform,
      title: link.title,
      url: link.url,
      shareToken: link.shareToken,
      coverImageUrl: link.coverImageUrl,
      coverObjectKey: link.coverObjectKey,
      sortOrder: link.sortOrder,
    });
  }

  async function handleSubmitLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingLink) return;

    const trimmedTitle = linkDraft.title.trim();
    const trimmedUrl = linkDraft.url.trim();
    if (!trimmedTitle) {
      setLinkError("请填写外链视频标题");
      return;
    }
    if (!trimmedUrl) {
      setLinkError("请填写站外视频链接");
      return;
    }

    setSavingLink(true);
    setLinkError(null);
    setLinkNotice(null);

    try {
      const isEdit = linkDraft.editingId !== null;
      const endpoint = isEdit
        ? `/api/admin/costumes/${costumeId}/links/${linkDraft.editingId}`
        : `/api/admin/costumes/${costumeId}/links`;
      const method = isEdit ? "PUT" : "POST";

      const response = await fetch(endpoint, {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          platform: linkDraft.platform,
          title: trimmedTitle,
          url: trimmedUrl,
          shareToken: linkDraft.shareToken.trim(),
          coverImageUrl: linkDraft.coverImageUrl,
          coverObjectKey: linkDraft.coverObjectKey,
          sortOrder: linkDraft.sortOrder,
        }),
      });

      const parsed = adminLinkMutationResponseSchema.safeParse(
        await response.json().catch(() => null)
      );
      if (!response.ok || !parsed.success || !parsed.data.link) {
        setLinkError(
          parsed.success && parsed.data.error ? parsed.data.error : "保存外链失败，请检查输入"
        );
        return;
      }

      const savedLink = parsed.data.link;
      const savedCoverKey = savedLink.coverObjectKey;
      const staleKeys = unsavedCoverKeys.filter((k) => k !== savedCoverKey);
      setUnsavedCoverKeys([]);
      if (staleKeys.length > 0) {
        await cleanupUnsavedCoverKeys(staleKeys);
      }

      const nextLinks = isEdit
        ? sortByOrderAndId(links.map((item) => (item.id === savedLink.id ? savedLink : item)))
        : sortByOrderAndId([...links, savedLink]);

      setLinks(nextLinks);
      setLinkDraft(createEmptyLinkDraft(nextLinks));
      setLinkNotice(isEdit ? "外链卡片已更新" : "外链卡片已添加");
      router.refresh();
    } catch {
      setLinkError("网络异常，外链保存失败");
    } finally {
      setSavingLink(false);
    }
  }

  async function handleMoveLink(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= links.length || reorderingLinkId !== null) return;
    const current = links[index];
    const neighbor = links[target];
    if (!current || !neighbor) return;

    const { nextCurrentOrder, nextNeighborOrder } = computeSwapSortOrders({
      currentOrder: current.sortOrder,
      neighborOrder: neighbor.sortOrder,
      direction,
    });

    setReorderingLinkId(current.id);
    setLinkError(null);
    setLinkNotice(null);

    try {
      const [resCurrent, resNeighbor] = await Promise.all([
        fetch(`/api/admin/costumes/${costumeId}/links/${current.id}`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            platform: current.platform,
            title: current.title,
            url: current.url,
            shareToken: current.shareToken,
            coverImageUrl: current.coverImageUrl,
            coverObjectKey: current.coverObjectKey,
            sortOrder: nextCurrentOrder,
          }),
        }),
        fetch(`/api/admin/costumes/${costumeId}/links/${neighbor.id}`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            platform: neighbor.platform,
            title: neighbor.title,
            url: neighbor.url,
            shareToken: neighbor.shareToken,
            coverImageUrl: neighbor.coverImageUrl,
            coverObjectKey: neighbor.coverObjectKey,
            sortOrder: nextNeighborOrder,
          }),
        }),
      ]);

      const parsedCurrent = adminLinkMutationResponseSchema.safeParse(
        await resCurrent.json().catch(() => null)
      );
      const parsedNeighbor = adminLinkMutationResponseSchema.safeParse(
        await resNeighbor.json().catch(() => null)
      );
      if (
        !resCurrent.ok ||
        !resNeighbor.ok ||
        !parsedCurrent.success ||
        !parsedNeighbor.success ||
        !parsedCurrent.data.link ||
        !parsedNeighbor.data.link
      ) {
        setLinkError("调整外链顺序失败，请刷新重试");
        return;
      }

      const updatedCurrent = parsedCurrent.data.link;
      const updatedNeighbor = parsedNeighbor.data.link;
      setLinks((prev) =>
        sortByOrderAndId(
          prev.map((item) => {
            if (item.id === updatedCurrent.id) return updatedCurrent;
            if (item.id === updatedNeighbor.id) return updatedNeighbor;
            return item;
          })
        )
      );
      setLinkNotice("外链顺序已更新");
      router.refresh();
    } catch {
      setLinkError("网络异常，未能调整外链顺序");
    } finally {
      setReorderingLinkId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!pendingDelete || deletePending) return;
    setDeletePending(true);
    setDeleteError(null);

    try {
      let endpoint: string;
      switch (pendingDelete.kind) {
        case "photo":
        case "clip":
          endpoint = `/api/admin/costumes/${costumeId}/media/${pendingDelete.item.id}`;
          break;
        case "link":
          endpoint = `/api/admin/costumes/${costumeId}/links/${pendingDelete.item.id}`;
          break;
        default: {
          const _exhaustive: never = pendingDelete;
          void _exhaustive;
          return;
        }
      }

      const response = await fetch(endpoint, { method: "DELETE" });
      if (!response.ok) {
        const parsed = adminMediaMutationResponseSchema.safeParse(
          await response.json().catch(() => null)
        );
        setDeleteError(
          parsed.success && parsed.data.error ? parsed.data.error : "删除失败，请重试"
        );
        return;
      }

      if (pendingDelete.kind === "photo") {
        setGalleryPhotos((prev) => prev.filter((item) => item.id !== pendingDelete.item.id));
        setPhotoNotice("已删除实拍图并清理存储文件");
      } else if (pendingDelete.kind === "clip") {
        setShortClip(null);
        setClipNotice("已删除上身短展示并清理存储文件");
      } else {
        const removedId = pendingDelete.item.id;
        const removedSavedCoverKey = pendingDelete.item.coverObjectKey;
        setLinks((prev) => prev.filter((item) => item.id !== removedId));
        if (linkDraft.editingId === removedId) {
          const staleKeys = unsavedCoverKeys.filter((k) => k !== removedSavedCoverKey);
          setUnsavedCoverKeys([]);
          setLinkDraft(createEmptyLinkDraft(links.filter((item) => item.id !== removedId)));
          if (staleKeys.length > 0) {
            void cleanupUnsavedCoverKeys(staleKeys);
          }
        }
        setLinkNotice("已删除外链卡片");
      }

      setPendingDelete(null);
      router.refresh();
    } catch {
      setDeleteError("网络异常，未能完成删除");
    } finally {
      setDeletePending(false);
    }
  }

  const deleteModalProps = pendingDelete
    ? pendingDelete.kind === "photo"
      ? {
          title: "确认删除这张实拍图？",
          itemTitle: `实拍图 #${pendingDelete.item.id}（${pendingDelete.item.watermarked ? "已加水印" : "原图"}）`,
          description: "删除后会立即从对象存储中清理文件，无法撤销。",
        }
      : pendingDelete.kind === "clip"
        ? {
            title: "确认删除上身短展示？",
            itemTitle: `${pendingDelete.item.mimeType}（${formatBytes(pendingDelete.item.sizeBytes)}）`,
            description: "删除后首页短展示徽标与详情页短片预览将同步移除，并清理存储文件。",
          }
        : {
            title: "确认删除这条外链视频卡？",
            itemTitle: `${VIDEO_PLATFORM_LABELS[pendingDelete.item.platform]} · ${pendingDelete.item.title}`,
            description: "删除后详情页将不再展示该站外视频入口，已上传的封面图会同步清理。",
          }
    : null;

  return (
    <div className="space-y-6" data-testid="costume-media-manager">
      <section
        aria-label="实拍与细节图管理"
        className="space-y-4 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs sm:p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-base font-bold text-[var(--ink)]">
              <ImageIcon className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              <h2>实拍与细节图（WebP 压缩 + 防盗水印）</h2>
            </div>
            <p className="mt-1 text-xs text-[var(--muted)]">
              首张实拍图自动作为首页衣橱封面；支持多选上传、服务端自动转 WebP 与可选抖音号像素水印。
            </p>
          </div>
          <span className="rounded-full bg-[var(--canvas)] px-3 py-1 text-xs font-semibold text-[var(--muted)]">
            共 {galleryPhotos.length} 张
          </span>
        </div>

        <div className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--canvas)] p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <label className="inline-flex min-h-10 cursor-pointer items-center gap-2.5 text-sm font-semibold text-[var(--ink)]">
              <input
                type="checkbox"
                checked={watermarkEnabled}
                onChange={(event) => setWatermarkEnabled(event.target.checked)}
                data-testid="watermark-toggle-checkbox"
                className="h-4 w-4 rounded border-[var(--border)] accent-[var(--accent)]"
              />
              <ShieldCheck className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              <span>上传时叠加防盗水印</span>
            </label>

            <label
              htmlFor="gallery-photo-upload-input"
              className={`inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-white transition hover:bg-[var(--accent-strong)] sm:text-sm ${
                uploadingPhoto ? "pointer-events-none opacity-60" : ""
              }`}
            >
              {uploadingPhoto ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>正在处理并上传...</span>
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  <span>上传实拍图（可多选）</span>
                </>
              )}
              <input
                id="gallery-photo-upload-input"
                type="file"
                multiple
                disabled={uploadingPhoto}
                onChange={handleGalleryPhotoChange}
                data-testid="gallery-photo-upload-input"
                className="sr-only"
              />
            </label>
          </div>

          {watermarkEnabled ? (
            <div>
              <label
                htmlFor="watermark-text-input"
                className="block text-xs font-semibold text-[var(--ink)]"
              >
                本次水印文案（留空则使用博主默认水印）
              </label>
              <input
                id="watermark-text-input"
                type="text"
                maxLength={80}
                value={customWatermarkText}
                onChange={(event) => setCustomWatermarkText(event.target.value)}
                placeholder={`默认：${defaultWatermarkText}`}
                data-testid="watermark-text-input"
                className="mt-1.5 block min-h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)] sm:text-sm"
              />
            </div>
          ) : null}
        </div>

        {photoError ? (
          <div
            role="alert"
            data-testid="gallery-upload-error"
            className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
          >
            {photoError}
          </div>
        ) : null}

        {photoNotice ? (
          <div
            role="status"
            data-testid="gallery-upload-notice"
            className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{photoNotice}</span>
          </div>
        ) : null}

        {galleryPhotos.length === 0 ? (
          <div
            data-testid="admin-gallery-empty"
            className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--canvas)] px-4 py-8 text-center text-xs text-[var(--muted)]"
          >
            尚未上传实拍图，点击上方「上传实拍图」添加封面与细节实拍。
          </div>
        ) : (
          <div
            data-testid="admin-gallery-list"
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
          >
            {galleryPhotos.map((photo, index) => (
              <div
                key={photo.id}
                data-testid={`admin-gallery-item-${photo.id}`}
                data-photo-index={index}
                className="flex flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--canvas)]"
              >
                <div className="relative aspect-[4/3] w-full bg-stone-100">
                  <img
                    src={photo.publicUrl}
                    alt={`实拍图 ${index + 1}`}
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute top-2 left-2 rounded-full bg-black/70 px-2.5 py-0.5 text-[10px] font-bold text-white">
                    {index === 0 ? "封面 #1" : `#${index + 1}`}
                  </span>
                  <span
                    data-testid={`photo-watermark-badge-${photo.id}`}
                    className={`absolute top-2 right-2 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      photo.watermarked
                        ? "bg-emerald-600 text-white"
                        : "bg-white/90 text-[var(--ink)]"
                    }`}
                  >
                    {photo.watermarked ? "已加水印" : "原图"}
                  </span>
                </div>

                <div className="flex flex-1 flex-col justify-between gap-2.5 p-3">
                  <p className="text-[11px] text-[var(--muted)]">
                    {photo.width && photo.height ? `${photo.width}×${photo.height} · ` : ""}
                    {formatBytes(photo.sizeBytes)} · WebP
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {index > 0 ? (
                      <button
                        type="button"
                        disabled={reorderingPhotos}
                        onClick={() => handleMakeCover(index)}
                        data-testid={`gallery-make-cover-${photo.id}`}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-[11px] font-semibold text-[var(--ink)] hover:border-[var(--accent)] hover:text-[var(--accent-strong)] disabled:opacity-50"
                      >
                        <Star className="h-3 w-3" aria-hidden="true" />
                        <span>设封面</span>
                      </button>
                    ) : null}
                    <button
                      type="button"
                      disabled={reorderingPhotos || index === 0}
                      onClick={() => handleMovePhoto(index, -1)}
                      data-testid={`gallery-move-up-${photo.id}`}
                      aria-label={`将第 ${index + 1} 张实拍图前移`}
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-[11px] font-semibold text-[var(--ink)] hover:border-[var(--accent)] disabled:opacity-40"
                    >
                      <ArrowUp className="h-3 w-3" aria-hidden="true" />
                      <span>上移</span>
                    </button>
                    <button
                      type="button"
                      disabled={reorderingPhotos || index === galleryPhotos.length - 1}
                      onClick={() => handleMovePhoto(index, 1)}
                      data-testid={`gallery-move-down-${photo.id}`}
                      aria-label={`将第 ${index + 1} 张实拍图后移`}
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-[11px] font-semibold text-[var(--ink)] hover:border-[var(--accent)] disabled:opacity-40"
                    >
                      <ArrowDown className="h-3 w-3" aria-hidden="true" />
                      <span>下移</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteError(null);
                        setPendingDelete({ kind: "photo", item: photo });
                      }}
                      data-testid={`gallery-delete-${photo.id}`}
                      className="ml-auto inline-flex min-h-8 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                      <span>删除</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section
        aria-label="上身短展示管理"
        className="space-y-4 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs sm:p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-base font-bold text-[var(--ink)]">
              <Film className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              <h2>5–10 秒上身短展示（≤ {MAX_SHORT_CLIP_MB}MB）</h2>
            </div>
            <p className="mt-1 text-xs text-[var(--muted)]">
              仅支持 {MAX_SHORT_CLIP_MB}MB 以内的 MP4 / 动图 WebP / GIF；长视频请添加到下方抖音/小红书外链卡片。
            </p>
          </div>
          <label
            htmlFor="short-clip-upload-input"
            className={`inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-white transition hover:bg-[var(--accent-strong)] ${
              uploadingClip ? "pointer-events-none opacity-60" : ""
            }`}
          >
            {uploadingClip ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>上传校验中...</span>
              </>
            ) : (
              <>
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>{shortClip ? "替换短展示" : "上传短展示"}</span>
              </>
            )}
            <input
              id="short-clip-upload-input"
              type="file"
              disabled={uploadingClip}
              onChange={handleShortClipChange}
              data-testid="short-clip-upload-input"
              className="sr-only"
            />
          </label>
        </div>

        {clipError ? (
          <div
            role="alert"
            data-testid="short-clip-upload-error"
            className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
          >
            {clipError}
          </div>
        ) : null}

        {clipNotice ? (
          <div
            role="status"
            data-testid="short-clip-upload-notice"
            className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{clipNotice}</span>
          </div>
        ) : null}

        {shortClip ? (
          <div
            data-testid="admin-short-clip-preview"
            className="flex flex-col gap-4 rounded-2xl border border-[var(--border)] bg-[var(--canvas)] p-4 sm:flex-row sm:items-center"
          >
            <div className="w-full max-w-[220px] overflow-hidden rounded-xl border border-[var(--border)] bg-[#19151f]">
              {shortClip.mimeType === "video/mp4" ? (
                <video
                  src={shortClip.publicUrl}
                  muted
                  loop
                  playsInline
                  controls
                  preload="metadata"
                  data-testid="admin-short-clip-video"
                  className="aspect-[3/4] w-full object-contain"
                />
              ) : (
                <img
                  src={shortClip.publicUrl}
                  alt="上身短展示预览"
                  className="aspect-[3/4] w-full object-contain"
                />
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              <p className="text-sm font-bold text-[var(--ink)]">已绑定上身短展示</p>
              <p className="text-xs text-[var(--muted)]">
                格式：{shortClip.mimeType} · 大小：{formatBytes(shortClip.sizeBytes)}
              </p>
              <button
                type="button"
                onClick={() => {
                  setDeleteError(null);
                  setPendingDelete({ kind: "clip", item: shortClip });
                }}
                data-testid="short-clip-delete-button"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>删除短展示</span>
              </button>
            </div>
          </div>
        ) : (
          <div
            data-testid="admin-short-clip-empty"
            className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--canvas)] px-4 py-6 text-center text-xs text-[var(--muted)]"
          >
            暂未上传上身短展示；上传后首页服装卡片会自动显示「短展示」徽标。
          </div>
        )}
      </section>

      <section
        aria-label="同款抖音与小红书外链卡管理"
        className="space-y-4 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs sm:p-6"
      >
        <div>
          <div className="flex items-center gap-2 text-base font-bold text-[var(--ink)]">
            <PlaySquare className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            <h2>同款抖音 / 小红书外链视频卡</h2>
          </div>
          <p className="mt-1 text-xs text-[var(--muted)]">
            长视频仅配置站外链接与分享口令，不占用服务器带宽；仅允许 http:// 或 https:// 协议。
          </p>
        </div>

        {links.length > 0 ? (
          <div data-testid="admin-external-links-list" className="space-y-2.5">
            {links.map((link, index) => (
              <div
                key={link.id}
                data-testid={`admin-external-link-item-${link.id}`}
                className="flex flex-col gap-3 rounded-2xl border border-[var(--border)] bg-[var(--canvas)] p-3.5 sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  {link.coverImageUrl ? (
                    <img
                      src={link.coverImageUrl}
                      alt={`${link.title} 封面`}
                      className="h-14 w-18 shrink-0 rounded-xl border border-[var(--border)] object-cover"
                    />
                  ) : (
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                      <PlaySquare className="h-5 w-5" aria-hidden="true" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-strong)]">
                        {VIDEO_PLATFORM_LABELS[link.platform]}
                      </span>
                      <span className="text-[11px] text-[var(--muted)]">排序 {link.sortOrder}</span>
                    </div>
                    <p className="mt-1 break-words text-sm font-bold text-[var(--ink)]">
                      {link.title}
                    </p>
                    <a
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-0.5 inline-flex max-w-full items-center gap-1 truncate text-xs text-[var(--muted)] hover:text-[var(--accent-strong)]"
                    >
                      <span className="truncate">{link.url}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                    </a>
                    {link.shareToken ? (
                      <p className="mt-0.5 truncate text-[11px] text-[var(--muted)]">
                        口令：{link.shareToken}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0">
                  <button
                    type="button"
                    disabled={reorderingLinkId !== null || index === 0}
                    onClick={() => handleMoveLink(index, -1)}
                    aria-label={`上移外链 ${link.title}`}
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-[11px] font-semibold text-[var(--ink)] disabled:opacity-40"
                  >
                    <ArrowUp className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={reorderingLinkId !== null || index === links.length - 1}
                    onClick={() => handleMoveLink(index, 1)}
                    aria-label={`下移外链 ${link.title}`}
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-[11px] font-semibold text-[var(--ink)] disabled:opacity-40"
                  >
                    <ArrowDown className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStartEditLink(link)}
                    data-testid={`edit-link-${link.id}`}
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-semibold text-[var(--ink)] hover:border-[var(--accent)]"
                  >
                    <Pencil className="h-3 w-3" aria-hidden="true" />
                    <span>编辑</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteError(null);
                      setPendingDelete({ kind: "link", item: link });
                    }}
                    data-testid={`delete-link-${link.id}`}
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    <span>删除</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div
            data-testid="admin-external-links-empty"
            className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--canvas)] px-4 py-6 text-center text-xs text-[var(--muted)]"
          >
            暂无站外视频外链卡，可在下方表单添加同款抖音或小红书作品。
          </div>
        )}

        <form
          onSubmit={handleSubmitLink}
          noValidate
          data-testid="external-link-form"
          className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--canvas)] p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[var(--ink)]">
              {linkDraft.editingId !== null ? "编辑外链视频卡" : "新增外链视频卡"}
            </h3>
            {linkDraft.editingId !== null ||
            linkDraft.coverObjectKey !== null ||
            linkDraft.title.trim().length > 0 ||
            linkDraft.url.trim().length > 0 ? (
              <button
                type="button"
                onClick={handleCancelLinkEdit}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{linkDraft.editingId !== null ? "取消编辑" : "清空草稿"}</span>
              </button>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="link-platform-select"
                className="block text-xs font-semibold text-[var(--ink)]"
              >
                视频平台 *
              </label>
              <select
                id="link-platform-select"
                value={linkDraft.platform}
                onChange={(event) => {
                  const parsed = videoPlatformSchema.safeParse(event.target.value);
                  if (parsed.success) {
                    setLinkDraft((prev) => ({ ...prev, platform: parsed.data }));
                  }
                }}
                data-testid="link-platform-select"
                className="mt-1.5 block min-h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)]"
              >
                {VIDEO_PLATFORMS.map((platform) => (
                  <option key={platform} value={platform}>
                    {VIDEO_PLATFORM_LABELS[platform]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="link-title-input"
                className="block text-xs font-semibold text-[var(--ink)]"
              >
                视频标题 *
              </label>
              <input
                id="link-title-input"
                type="text"
                maxLength={100}
                value={linkDraft.title}
                onChange={(event) =>
                  setLinkDraft((prev) => ({ ...prev, title: event.target.value }))
                }
                placeholder="例如：芙宁娜漫展全身动态试穿"
                data-testid="link-title-input"
                className="mt-1.5 block min-h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="link-url-input"
                className="block text-xs font-semibold text-[var(--ink)]"
              >
                跳转链接（https:// 开头）*
              </label>
              <input
                id="link-url-input"
                type="url"
                maxLength={500}
                value={linkDraft.url}
                onChange={(event) =>
                  setLinkDraft((prev) => ({ ...prev, url: event.target.value }))
                }
                placeholder="https://www.douyin.com/video/..."
                data-testid="link-url-input"
                className="mt-1.5 block min-h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="link-token-input"
                className="block text-xs font-semibold text-[var(--ink)]"
              >
                可选分享口令（方便抖音 / 小红书 App 内粘贴打开）
              </label>
              <input
                id="link-token-input"
                type="text"
                maxLength={300}
                value={linkDraft.shareToken}
                onChange={(event) =>
                  setLinkDraft((prev) => ({ ...prev, shareToken: event.target.value }))
                }
                placeholder="例如：8.90 复制打开抖音，看看【羊鱼】的作品..."
                data-testid="link-token-input"
                className="mt-1.5 block min-h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div className="sm:col-span-2">
              <span className="block text-xs font-semibold text-[var(--ink)]">
                可选封面图（自动压缩为 WebP）
              </span>
              <div className="mt-1.5 flex flex-wrap items-center gap-3">
                {linkDraft.coverImageUrl ? (
                  <div className="relative">
                    <img
                      src={linkDraft.coverImageUrl}
                      alt="外链封面预览"
                      data-testid="link-cover-preview"
                      className="h-16 w-24 rounded-xl border border-[var(--border)] object-cover"
                    />
                    <button
                      type="button"
                      onClick={handleRemoveDraftCover}
                      aria-label="移除外链封面图"
                      className="absolute -top-2 -right-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-rose-600 text-white shadow-xs"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ) : null}

                <label
                  htmlFor="link-cover-upload-input"
                  className={`inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)] ${
                    uploadingCover ? "pointer-events-none opacity-60" : ""
                  }`}
                >
                  {uploadingCover ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      <span>上传封面中...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{linkDraft.coverImageUrl ? "更换封面图" : "上传封面图"}</span>
                    </>
                  )}
                  <input
                    id="link-cover-upload-input"
                    type="file"
                    disabled={uploadingCover}
                    onChange={handleLinkCoverUpload}
                    data-testid="link-cover-upload-input"
                    className="sr-only"
                  />
                </label>
              </div>
            </div>
          </div>

          {linkError ? (
            <div
              role="alert"
              data-testid="external-link-error"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
            >
              {linkError}
            </div>
          ) : null}

          {linkNotice ? (
            <div
              role="status"
              data-testid="external-link-notice"
              className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{linkNotice}</span>
            </div>
          ) : null}

          <button
            type="submit"
            disabled={savingLink || uploadingCover}
            data-testid="link-submit-button"
            className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-[var(--ink)] px-4 text-xs font-semibold text-white transition hover:bg-black disabled:opacity-60 sm:text-sm"
          >
            {savingLink ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>保存中...</span>
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{linkDraft.editingId !== null ? "保存外链修改" : "添加外链卡片"}</span>
              </>
            )}
          </button>
        </form>
      </section>

      <ConfirmModal
        open={deleteModalProps !== null}
        title={deleteModalProps?.title ?? ""}
        itemTitle={deleteModalProps?.itemTitle ?? ""}
        description={deleteModalProps?.description ?? ""}
        pending={deletePending}
        error={deleteError}
        onCancel={() => {
          if (!deletePending) {
            setPendingDelete(null);
            setDeleteError(null);
          }
        }}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
