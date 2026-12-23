"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  Eye,
  EyeOff,
  ImageUp,
  Loader2,
  Pencil,
  PlaySquare,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { z } from "zod";
import {
  VIDEO_PLATFORMS,
  VIDEO_PLATFORM_LABELS,
  videoPlatformSchema,
  type PackingPhotoRecord,
  type PackingVideoLinkRecord,
} from "@/domain/rules-shared";
import {
  computeNextSortOrder,
  computeSwapSortOrders,
  parseSortOrderInput,
  sortByOrderAndId,
} from "@/lib/admin-order";
import { ConfirmModal } from "@/components/admin/ConfirmModal";

const photoWireSchema = z.object({
  url: z.string(),
  objectKey: z.string(),
});

const videoLinkWireSchema = z.object({
  platform: videoPlatformSchema,
  title: z.string(),
  url: z.string(),
  shareToken: z.string(),
  coverImageUrl: z.string().nullable(),
  coverObjectKey: z.string().nullable(),
});

const adminStepWireSchema = z.object({
  id: z.number(),
  title: z.string(),
  description: z.string(),
  checklistTip: z.string().nullable(),
  photos: z.array(photoWireSchema),
  videoLinks: z.array(videoLinkWireSchema),
  isPublished: z.boolean(),
  sortOrder: z.number(),
});

export type SerializableAdminPackingStep = z.infer<typeof adminStepWireSchema>;

interface PackingManagerProps {
  initialSteps: SerializableAdminPackingStep[];
}

const stepSaveResponseSchema = z.object({
  error: z.string().optional(),
  step: adminStepWireSchema.optional(),
});

const imageUploadResponseSchema = z.object({
  error: z.string().optional(),
  url: z.string().optional(),
  objectKey: z.string().optional(),
});

const deleteResponseSchema = z.object({
  ok: z.boolean().optional(),
  error: z.string().optional(),
});

interface DraftVideoLink extends PackingVideoLinkRecord {
  clientId: string;
}

type StepDraft = ({ mode: "create" } | { mode: "edit"; id: number }) & {
  title: string;
  description: string;
  checklistTip: string;
  photos: PackingPhotoRecord[];
  videoLinks: DraftVideoLink[];
  isPublished: boolean;
  sortOrder: number;
};

function createClientLinkId(counterRef: { current: number }): string {
  counterRef.current += 1;
  return `vlink-${counterRef.current}`;
}

export function PackingManager({ initialSteps }: PackingManagerProps) {
  const router = useRouter();
  const [steps, setSteps] = useState<SerializableAdminPackingStep[]>(() =>
    sortByOrderAndId(initialSteps)
  );
  const [draft, setDraft] = useState<StepDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingCoverId, setUploadingCoverId] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SerializableAdminPackingStep | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const linkIdCounterRef = useRef(0);
  const unsavedUploadKeysRef = useRef<Set<string>>(new Set());
  const draftRef = useRef<StepDraft | null>(draft);
  draftRef.current = draft;

  useEffect(() => {
    setSteps(sortByOrderAndId(initialSteps));
  }, [initialSteps]);

  function cleanupUnsavedImageBestEffort(objectKey: string) {
    if (!unsavedUploadKeysRef.current.has(objectKey)) {
      return;
    }
    unsavedUploadKeysRef.current.delete(objectKey);
    void fetch("/api/admin/packing/image", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ objectKey }),
    }).catch(() => undefined);
  }

  function discardAllUnsavedUploads() {
    const keys = [...unsavedUploadKeysRef.current];
    unsavedUploadKeysRef.current.clear();
    for (const objectKey of keys) {
      void fetch("/api/admin/packing/image", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ objectKey }),
      }).catch(() => undefined);
    }
  }

  function closeDraftForm() {
    discardAllUnsavedUploads();
    setDraft(null);
    setFormError(null);
    setPhotoError(null);
  }

  function openCreateForm() {
    discardAllUnsavedUploads();
    setFormError(null);
    setPhotoError(null);
    setStatusMessage(null);
    setDraft({
      mode: "create",
      title: "",
      description: "",
      checklistTip: "",
      photos: [],
      videoLinks: [],
      isPublished: true,
      sortOrder: computeNextSortOrder(steps),
    });
  }

  function openEditForm(step: SerializableAdminPackingStep) {
    discardAllUnsavedUploads();
    setFormError(null);
    setPhotoError(null);
    setStatusMessage(null);
    setDraft({
      mode: "edit",
      id: step.id,
      title: step.title,
      description: step.description,
      checklistTip: step.checklistTip ?? "",
      photos: step.photos.map((photo) => ({ ...photo })),
      videoLinks: step.videoLinks.map((link) => ({
        ...link,
        clientId: createClientLinkId(linkIdCounterRef),
      })),
      isPublished: step.isPublished,
      sortOrder: step.sortOrder,
    });
  }

  async function uploadImageFile(params: {
    file: File;
    kind: "step" | "cover";
  }): Promise<
    | { ok: true; url: string; objectKey: string }
    | { ok: false; error: string }
  > {
    const formData = new FormData();
    formData.append("kind", params.kind);
    formData.append("file", params.file);

    try {
      const response = await fetch("/api/admin/packing/image", {
        method: "POST",
        body: formData,
      });
      const parsed = imageUploadResponseSchema.safeParse(
        await response.json().catch(() => null)
      );
      if (!response.ok || !parsed.success || !parsed.data.url || !parsed.data.objectKey) {
        return {
          ok: false,
          error:
            parsed.success && parsed.data.error
              ? parsed.data.error
              : "图片上传失败，请检查文件格式与大小",
        };
      }
      return { ok: true, url: parsed.data.url, objectKey: parsed.data.objectKey };
    } catch {
      return { ok: false, error: "网络异常，图片上传中断" };
    }
  }

  async function handleStepPhotoUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || uploadingPhoto || !draft) return;

    setUploadingPhoto(true);
    setPhotoError(null);
    const result = await uploadImageFile({ file, kind: "step" });
    setUploadingPhoto(false);

    if (!result.ok) {
      setPhotoError(result.error);
      return;
    }

    unsavedUploadKeysRef.current.add(result.objectKey);
    if (!draftRef.current) {
      cleanupUnsavedImageBestEffort(result.objectKey);
      return;
    }
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            photos: [...prev.photos, { url: result.url, objectKey: result.objectKey }],
          }
        : prev
    );
  }

  async function handleCoverUpload(params: {
    clientId: string;
    event: ChangeEvent<HTMLInputElement>;
  }) {
    const file = params.event.target.files?.[0];
    params.event.target.value = "";
    if (!file || uploadingCoverId !== null || !draft) return;

    setUploadingCoverId(params.clientId);
    setFormError(null);
    const result = await uploadImageFile({ file, kind: "cover" });
    setUploadingCoverId(null);

    if (!result.ok) {
      setFormError(result.error);
      return;
    }

    unsavedUploadKeysRef.current.add(result.objectKey);
    const activeLink = draftRef.current?.videoLinks.find(
      (item) => item.clientId === params.clientId
    );
    if (!activeLink) {
      cleanupUnsavedImageBestEffort(result.objectKey);
      return;
    }

    const replacedUnsavedKey =
      activeLink.coverObjectKey && unsavedUploadKeysRef.current.has(activeLink.coverObjectKey)
        ? activeLink.coverObjectKey
        : null;

    setDraft((prev) => {
      if (!prev) return prev;
      const idx = prev.videoLinks.findIndex((item) => item.clientId === params.clientId);
      if (idx === -1) return prev;
      const current = prev.videoLinks[idx]!;
      const nextLinks = [...prev.videoLinks];
      nextLinks[idx] = {
        ...current,
        coverImageUrl: result.url,
        coverObjectKey: result.objectKey,
      };
      return { ...prev, videoLinks: nextLinks };
    });

    if (replacedUnsavedKey) {
      cleanupUnsavedImageBestEffort(replacedUnsavedKey);
    }
  }

  async function handleSubmitDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || saving || uploadingPhoto || uploadingCoverId !== null) return;
    setSaving(true);
    setFormError(null);
    setStatusMessage(null);

    const payload = {
      title: draft.title,
      description: draft.description,
      checklistTip: draft.checklistTip.trim().length > 0 ? draft.checklistTip : null,
      photos: draft.photos,
      videoLinks: draft.videoLinks.map(
        ({ platform, title, url, shareToken, coverImageUrl, coverObjectKey }) => ({
          platform,
          title,
          url,
          shareToken,
          coverImageUrl,
          coverObjectKey,
        })
      ),
      isPublished: draft.isPublished,
      sortOrder: Number.isFinite(draft.sortOrder) ? draft.sortOrder : 0,
    };

    try {
      const endpoint =
        draft.mode === "edit" ? `/api/admin/packing/${draft.id}` : "/api/admin/packing";
      const method = draft.mode === "edit" ? "PUT" : "POST";

      const response = await fetch(endpoint, {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const parsed = stepSaveResponseSchema.safeParse(
        await response.json().catch(() => null)
      );
      if (!response.ok || !parsed.success || !parsed.data.step) {
        setFormError(
          parsed.success && parsed.data.error ? parsed.data.error : "保存失败，请检查步骤内容"
        );
        return;
      }

      const saved = parsed.data.step;
      const savedKeys = new Set<string>([
        ...saved.photos.map((photo) => photo.objectKey),
        ...saved.videoLinks
          .map((link) => link.coverObjectKey)
          .filter((key): key is string => Boolean(key)),
      ]);
      for (const key of [...unsavedUploadKeysRef.current]) {
        if (savedKeys.has(key)) {
          unsavedUploadKeysRef.current.delete(key);
        }
      }
      discardAllUnsavedUploads();

      setSteps((prev) => {
        const filtered = prev.filter((item) => item.id !== saved.id);
        return sortByOrderAndId([...filtered, saved]);
      });
      setDraft(null);
      setStatusMessage(
        draft.mode === "edit"
          ? `已更新打包步骤「${saved.title}」`
          : `已新增打包步骤「${saved.title}」`
      );
      router.refresh();
    } catch {
      setFormError("网络异常，未能保存打包步骤");
    } finally {
      setSaving(false);
    }
  }

  async function handleTogglePublish(step: SerializableAdminPackingStep) {
    if (busyId !== null) return;
    setBusyId(step.id);
    setStatusMessage(null);
    setFormError(null);
    try {
      const response = await fetch(`/api/admin/packing/${step.id}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: step.title,
          description: step.description,
          checklistTip: step.checklistTip,
          photos: step.photos,
          videoLinks: step.videoLinks,
          isPublished: !step.isPublished,
          sortOrder: step.sortOrder,
        }),
      });
      const parsed = stepSaveResponseSchema.safeParse(
        await response.json().catch(() => null)
      );
      if (!response.ok || !parsed.success || !parsed.data.step) {
        setFormError(parsed.success && parsed.data.error ? parsed.data.error : "切换状态失败");
        return;
      }
      const updated = parsed.data.step;
      setSteps((prev) =>
        sortByOrderAndId(prev.map((item) => (item.id === updated.id ? updated : item)))
      );
      setStatusMessage(
        updated.isPublished
          ? `已重新发布步骤「${updated.title}」`
          : `已停用步骤「${updated.title}」（前台已隐藏）`
      );
      router.refresh();
    } catch {
      setFormError("网络异常，切换状态失败");
    } finally {
      setBusyId(null);
    }
  }

  async function handleMove(index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    const current = steps[index];
    const neighbor = steps[targetIndex];
    if (!current || !neighbor || busyId !== null) return;

    setBusyId(current.id);
    setStatusMessage(null);
    setFormError(null);

    const { nextCurrentOrder, nextNeighborOrder } = computeSwapSortOrders({
      currentOrder: current.sortOrder,
      neighborOrder: neighbor.sortOrder,
      direction,
    });

    try {
      const [resA, resB] = await Promise.all([
        fetch(`/api/admin/packing/${current.id}`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            title: current.title,
            description: current.description,
            checklistTip: current.checklistTip,
            photos: current.photos,
            videoLinks: current.videoLinks,
            isPublished: current.isPublished,
            sortOrder: nextCurrentOrder,
          }),
        }),
        fetch(`/api/admin/packing/${neighbor.id}`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            title: neighbor.title,
            description: neighbor.description,
            checklistTip: neighbor.checklistTip,
            photos: neighbor.photos,
            videoLinks: neighbor.videoLinks,
            isPublished: neighbor.isPublished,
            sortOrder: nextNeighborOrder,
          }),
        }),
      ]);

      const parsedA = stepSaveResponseSchema.safeParse(await resA.json().catch(() => null));
      const parsedB = stepSaveResponseSchema.safeParse(await resB.json().catch(() => null));
      if (
        !resA.ok ||
        !resB.ok ||
        !parsedA.success ||
        !parsedB.success ||
        !parsedA.data.step ||
        !parsedB.data.step
      ) {
        setFormError("调整排序失败，请刷新重试");
        router.refresh();
        return;
      }

      const updatedA = parsedA.data.step;
      const updatedB = parsedB.data.step;
      setSteps((prev) =>
        sortByOrderAndId(
          prev.map((item) => {
            if (item.id === updatedA.id) return updatedA;
            if (item.id === updatedB.id) return updatedB;
            return item;
          })
        )
      );
      setStatusMessage("已更新步骤排序");
      router.refresh();
    } catch {
      setFormError("网络异常，排序更新失败");
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const response = await fetch(`/api/admin/packing/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const parsed = deleteResponseSchema.safeParse(await response.json().catch(() => null));
      if (!response.ok || !parsed.success || !parsed.data.ok) {
        setDeleteError(parsed.success && parsed.data.error ? parsed.data.error : "删除失败，请重试");
        return;
      }
      const deletedTitle = deleteTarget.title;
      const deletedId = deleteTarget.id;
      setSteps((prev) => prev.filter((item) => item.id !== deletedId));
      if (draft?.mode === "edit" && draft.id === deletedId) {
        closeDraftForm();
      }
      setDeleteTarget(null);
      setStatusMessage(`已删除打包步骤「${deletedTitle}」并清理关联图片`);
      router.refresh();
    } catch {
      setDeleteError("网络异常，删除失败");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-[var(--ink)]">返还打包规范管理</h1>
          <p className="mt-1 text-xs text-[var(--muted)] sm:text-sm">
            维护分步图文装箱指引、寄回自检提示以及抖音 / 小红书讲解视频外链卡。
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateForm}
          data-testid="add-packing-button"
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white transition hover:bg-[var(--accent-strong)]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>新增打包步骤</span>
        </button>
      </div>

      {statusMessage ? (
        <div
          role="status"
          data-testid="packing-status-banner"
          className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-700"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1 break-all sm:break-words">{statusMessage}</span>
        </div>
      ) : null}

      {formError && !draft ? (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700"
        >
          {formError}
        </div>
      ) : null}

      {draft ? (
        <form
          onSubmit={handleSubmitDraft}
          noValidate
          data-testid="packing-editor-form"
          className="space-y-5 rounded-3xl border border-[var(--accent)]/40 bg-[var(--surface)] p-5 shadow-xs sm:p-6"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
            <h2 className="text-base font-bold text-[var(--ink)]">
              {draft.mode === "edit" ? "编辑打包步骤" : "新增打包步骤"}
            </h2>
            <button
              type="button"
              onClick={closeDraftForm}
              aria-label="关闭编辑表单"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border)] text-[var(--muted)] hover:bg-[var(--canvas)] hover:text-[var(--ink)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="packing-title" className="block text-xs font-semibold text-[var(--ink)]">
                步骤标题 *
              </label>
              <input
                id="packing-title"
                type="text"
                maxLength={80}
                value={draft.title}
                onChange={(e) =>
                  setDraft((prev) => (prev ? { ...prev, title: e.target.value } : prev))
                }
                placeholder="例如：重工硬配饰与金属件气泡膜分装"
                className="mt-1.5 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
              />
            </div>
            <div>
              <label htmlFor="packing-sort-order" className="block text-xs font-semibold text-[var(--ink)]">
                排序值（越小越靠前）
              </label>
              <input
                id="packing-sort-order"
                type="number"
                min={0}
                max={9999}
                value={draft.sortOrder}
                onChange={(e) =>
                  setDraft((prev) =>
                    prev ? { ...prev, sortOrder: parseSortOrderInput(e.target.value) } : prev
                  )
                }
                className="mt-1.5 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
              />
            </div>
          </div>

          <div>
            <label htmlFor="packing-description" className="block text-xs font-semibold text-[var(--ink)]">
              步骤详细说明 *
            </label>
            <textarea
              id="packing-description"
              rows={3}
              maxLength={1000}
              value={draft.description}
              onChange={(e) =>
                setDraft((prev) => (prev ? { ...prev, description: e.target.value } : prev))
              }
              placeholder="写清楚具体打包做法与注意事项，手机上方便租客按步骤对照操作"
              className="mt-1.5 block w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 py-2.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
            />
          </div>

          <div>
            <label htmlFor="packing-checklist-tip" className="block text-xs font-semibold text-[var(--ink)]">
              寄回前自检提示（选填，将出现在前台可勾选自检清单）
            </label>
            <input
              id="packing-checklist-tip"
              type="text"
              maxLength={200}
              value={draft.checklistTip}
              onChange={(e) =>
                setDraft((prev) => (prev ? { ...prev, checklistTip: e.target.value } : prev))
              }
              placeholder="例如：确认假发已戴防压网装袋，无挤压变形"
              className="mt-1.5 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
            />
          </div>

          <div className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--canvas)]/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-[var(--ink)]">步骤实拍示范图（WebP 自动压缩）</h3>
                <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                  可上传多张实拍装箱细节图，前台支持点击放大查看。
                </p>
              </div>
              <label className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)] hover:text-[var(--accent-strong)]">
                {uploadingPhoto ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    <span>上传中...</span>
                  </>
                ) : (
                  <>
                    <ImageUp className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>上传步骤图</span>
                  </>
                )}
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploadingPhoto}
                  data-testid="packing-photo-upload"
                  onChange={handleStepPhotoUpload}
                  className="sr-only"
                />
              </label>
            </div>

            {photoError ? (
              <p
                role="alert"
                data-testid="packing-photo-error"
                className="text-xs font-medium text-rose-700"
              >
                {photoError}
              </p>
            ) : null}

            {draft.photos.length > 0 ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {draft.photos.map((photo, photoIdx) => (
                  <div
                    key={photo.objectKey}
                    className="relative overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1.5"
                  >
                    <img
                      src={photo.url}
                      alt={`步骤示范图 ${photoIdx + 1}`}
                      data-testid={`draft-packing-photo-${photoIdx}`}
                      className="aspect-square w-full rounded-xl object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        cleanupUnsavedImageBestEffort(photo.objectKey);
                        setDraft((prev) =>
                          prev
                            ? {
                                ...prev,
                                photos: prev.photos.filter((_, i) => i !== photoIdx),
                              }
                            : prev
                        );
                      }}
                      aria-label={`移除第 ${photoIdx + 1} 张步骤图`}
                      className="mt-1.5 inline-flex min-h-8 w-full items-center justify-center gap-1 rounded-lg bg-rose-50 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                      <span>移除</span>
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[var(--muted)]">暂未上传步骤实拍图。</p>
            )}
          </div>

          <div className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--canvas)]/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-[var(--ink)]">
                  站外装箱讲解视频外链卡（抖音 / 小红书）
                </h3>
                <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                  长视频仅填站外链接与口令，不托管视频文件。
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setDraft((prev) =>
                    prev
                      ? {
                          ...prev,
                          videoLinks: [
                            ...prev.videoLinks,
                            {
                              clientId: createClientLinkId(linkIdCounterRef),
                              platform: "douyin",
                              title: "",
                              url: "",
                              shareToken: "",
                              coverImageUrl: null,
                              coverObjectKey: null,
                            },
                          ],
                        }
                      : prev
                  )
                }
                data-testid="add-video-link-button"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)] hover:text-[var(--accent-strong)]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>添加视频外链</span>
              </button>
            </div>

            {draft.videoLinks.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">暂无站外视频外链卡。</p>
            ) : (
              <div className="space-y-3">
                {draft.videoLinks.map((link, linkIdx) => (
                  <div
                    key={link.clientId}
                    className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[var(--ink)]">
                        视频外链 #{linkIdx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (link.coverObjectKey) {
                            cleanupUnsavedImageBestEffort(link.coverObjectKey);
                          }
                          setDraft((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  videoLinks: prev.videoLinks.filter(
                                    (item) => item.clientId !== link.clientId
                                  ),
                                }
                              : prev
                          );
                        }}
                        data-testid={`remove-video-link-${linkIdx}`}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>移除外链</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label
                          htmlFor={`video-platform-${link.clientId}`}
                          className="block text-[11px] font-semibold text-[var(--muted)]"
                        >
                          平台 *
                        </label>
                        <select
                          id={`video-platform-${link.clientId}`}
                          data-testid={`video-platform-${linkIdx}`}
                          value={link.platform}
                          onChange={(e) => {
                            const parsed = videoPlatformSchema.safeParse(e.target.value);
                            if (!parsed.success) return;
                            setDraft((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    videoLinks: prev.videoLinks.map((item) =>
                                      item.clientId === link.clientId
                                        ? { ...item, platform: parsed.data }
                                        : item
                                    ),
                                  }
                                : prev
                            );
                          }}
                          className="mt-1 block min-h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
                        >
                          {VIDEO_PLATFORMS.map((platform) => (
                            <option key={platform} value={platform}>
                              {VIDEO_PLATFORM_LABELS[platform]}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="sm:col-span-2">
                        <label
                          htmlFor={`video-title-${link.clientId}`}
                          className="block text-[11px] font-semibold text-[var(--muted)]"
                        >
                          视频标题 *
                        </label>
                        <input
                          id={`video-title-${link.clientId}`}
                          data-testid={`video-title-${linkIdx}`}
                          type="text"
                          maxLength={80}
                          value={link.title}
                          onChange={(e) =>
                            setDraft((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    videoLinks: prev.videoLinks.map((item) =>
                                      item.clientId === link.clientId
                                        ? { ...item, title: e.target.value }
                                        : item
                                    ),
                                  }
                                : prev
                            )
                          }
                          placeholder="例如：30 秒学会 8 字叠裙撑"
                          className="mt-1 block min-h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor={`video-url-${link.clientId}`}
                        className="block text-[11px] font-semibold text-[var(--muted)]"
                      >
                        视频链接（仅支持 http:// 或 https://）*
                      </label>
                      <input
                        id={`video-url-${link.clientId}`}
                        data-testid={`video-url-${linkIdx}`}
                        type="url"
                        maxLength={500}
                        value={link.url}
                        onChange={(e) =>
                          setDraft((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  videoLinks: prev.videoLinks.map((item) =>
                                    item.clientId === link.clientId
                                      ? { ...item, url: e.target.value }
                                      : item
                                  ),
                                }
                              : prev
                          )
                        }
                        placeholder="https://v.douyin.com/..."
                        className="mt-1 block min-h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor={`video-token-${link.clientId}`}
                        className="block text-[11px] font-semibold text-[var(--muted)]"
                      >
                        分享口令（选填，前台支持一键复制）
                      </label>
                      <input
                        id={`video-token-${link.clientId}`}
                        data-testid={`video-share-token-${linkIdx}`}
                        type="text"
                        maxLength={300}
                        value={link.shareToken}
                        onChange={(e) =>
                          setDraft((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  videoLinks: prev.videoLinks.map((item) =>
                                    item.clientId === link.clientId
                                      ? { ...item, shareToken: e.target.value }
                                      : item
                                  ),
                                }
                              : prev
                          )
                        }
                        placeholder="粘贴抖音/小红书口令文本"
                        className="mt-1 block min-h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      {link.coverImageUrl ? (
                        <img
                          src={link.coverImageUrl}
                          alt="视频封面图"
                          className="h-14 w-20 rounded-xl border border-[var(--border)] object-cover"
                        />
                      ) : null}
                      <label className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3 text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)]">
                        {uploadingCoverId === link.clientId ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            <span>上传封面中...</span>
                          </>
                        ) : (
                          <>
                            <ImageUp className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{link.coverImageUrl ? "更换封面图" : "上传封面图（选填）"}</span>
                          </>
                        )}
                        <input
                          type="file"
                          accept="image/*"
                          disabled={uploadingCoverId !== null}
                          data-testid={`video-cover-upload-${linkIdx}`}
                          onChange={(event) =>
                            handleCoverUpload({ clientId: link.clientId, event })
                          }
                          className="sr-only"
                        />
                      </label>
                      {link.coverImageUrl ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (link.coverObjectKey) {
                              cleanupUnsavedImageBestEffort(link.coverObjectKey);
                            }
                            setDraft((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    videoLinks: prev.videoLinks.map((item) =>
                                      item.clientId === link.clientId
                                        ? {
                                            ...item,
                                            coverImageUrl: null,
                                            coverObjectKey: null,
                                          }
                                        : item
                                    ),
                                  }
                                : prev
                            );
                          }}
                          className="inline-flex min-h-9 items-center rounded-xl px-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                        >
                          清除封面
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-2xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 py-2.5 text-sm font-medium text-[var(--ink)]">
            <input
              id="packing-published"
              type="checkbox"
              checked={draft.isPublished}
              onChange={(e) =>
                setDraft((prev) => (prev ? { ...prev, isPublished: e.target.checked } : prev))
              }
              data-testid="packing-published-checkbox"
              className="h-4 w-4 accent-[var(--accent)]"
            />
            <span>前台公开展示（取消勾选则仅后台可见）</span>
          </label>

          {formError ? (
            <div
              role="alert"
              data-testid="packing-form-error"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
            >
              {formError}
            </div>
          ) : null}

          <div className="flex flex-col gap-2.5 sm:flex-row">
            <button
              type="submit"
              disabled={saving || uploadingPhoto || uploadingCoverId !== null}
              data-testid="save-packing-button"
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-sm font-semibold text-white transition hover:bg-[var(--accent-strong)] disabled:opacity-60 sm:flex-none"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>保存中...</span>
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" aria-hidden="true" />
                  <span>保存打包步骤</span>
                </>
              )}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={closeDraftForm}
              data-testid="cancel-packing-button"
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[var(--border)] px-5 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--canvas)]"
            >
              取消
            </button>
          </div>
        </form>
      ) : null}

      {steps.length === 0 ? (
        <div
          data-testid="admin-packing-empty"
          className="rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-6 py-12 text-center"
        >
          <p className="text-sm font-semibold text-[var(--ink)]">当前暂无返还打包步骤</p>
          <p className="mt-1 text-xs text-[var(--muted)]">
            点击右上角「新增打包步骤」即可添加图文步骤与站外视频讲解卡。
          </p>
        </div>
      ) : (
        <div className="space-y-3" data-testid="admin-packing-list">
          {steps.map((step, index) => (
            <article
              key={step.id}
              data-testid={`admin-packing-card-${step.id}`}
              className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-xs sm:p-5"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--accent-strong)]">
                  步骤 {String(index + 1).padStart(2, "0")}
                </span>
                <span
                  className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    step.isPublished
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-zinc-100 text-zinc-600"
                  }`}
                >
                  {step.isPublished ? "已发布" : "已停用"}
                </span>
                <span className="text-[11px] text-[var(--muted)]">排序 {step.sortOrder}</span>
              </div>

              <h2 className="mt-2 text-base font-bold text-[var(--ink)] break-words">
                {step.title}
              </h2>
              <p className="mt-1.5 whitespace-pre-wrap break-words text-xs leading-relaxed text-[var(--muted)] sm:text-sm">
                {step.description}
              </p>

              {step.checklistTip ? (
                <div className="mt-3 flex items-start gap-2 rounded-2xl bg-[var(--canvas)] px-3 py-2 text-xs text-[var(--ink)]">
                  <ClipboardCheck
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 break-words">自检：{step.checklistTip}</span>
                </div>
              ) : null}

              {step.photos.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {step.photos.map((photo, photoIdx) => (
                    <img
                      key={photo.objectKey}
                      src={photo.url}
                      alt={`${step.title} 步骤图 ${photoIdx + 1}`}
                      data-testid={`admin-step-photo-${step.id}-${photoIdx}`}
                      className="h-16 w-16 rounded-xl border border-[var(--border)] object-cover"
                    />
                  ))}
                </div>
              ) : null}

              {step.videoLinks.length > 0 ? (
                <div className="mt-3 space-y-1.5">
                  {step.videoLinks.map((link, linkIdx) => (
                    <div
                      key={linkIdx}
                      className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3 py-2 text-xs"
                    >
                      <PlaySquare className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
                      <span className="rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-strong)]">
                        {VIDEO_PLATFORM_LABELS[link.platform]}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-medium text-[var(--ink)]">
                        {link.title}
                      </span>
                      <a
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent-strong)] hover:underline"
                      >
                        <span>打开外链</span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    </div>
                  ))}
                </div>
              ) : null}

              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3">
                <button
                  type="button"
                  onClick={() => openEditForm(step)}
                  data-testid={`edit-packing-${step.id}`}
                  className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3 text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)] hover:text-[var(--accent-strong)]"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>编辑</span>
                </button>
                <button
                  type="button"
                  disabled={busyId === step.id}
                  onClick={() => handleTogglePublish(step)}
                  data-testid={`toggle-packing-${step.id}`}
                  className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3 text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)] disabled:opacity-50"
                >
                  {step.isPublished ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>停用</span>
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>发布</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={index === 0 || busyId !== null}
                  onClick={() => handleMove(index, -1)}
                  aria-label={`上移步骤 ${step.title}`}
                  className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-2.5 text-xs font-semibold text-[var(--ink)] disabled:opacity-40"
                >
                  <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={index === steps.length - 1 || busyId !== null}
                  onClick={() => handleMove(index, 1)}
                  aria-label={`下移步骤 ${step.title}`}
                  className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-2.5 text-xs font-semibold text-[var(--ink)] disabled:opacity-40"
                >
                  <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteError(null);
                    setDeleteTarget(step);
                  }}
                  data-testid={`delete-packing-${step.id}`}
                  className="ml-auto inline-flex min-h-9 items-center gap-1 rounded-xl px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>删除</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <ConfirmModal
        open={deleteTarget !== null}
        title="确认删除打包步骤"
        itemTitle={deleteTarget?.title ?? ""}
        description="删除后该步骤及其上传的步骤图/视频封面图会一并清理且无法恢复。如需临时隐藏可点击「停用」。"
        pending={deleting}
        error={deleteError}
        onCancel={() => {
          if (!deleting) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
