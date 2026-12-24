"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Loader2,
  Save,
  Trash2,
  Wand2,
} from "lucide-react";
import type { CostumePublishStatus } from "@/db/schema";
import type { UpcomingCostumeScheduleSummary } from "@/domain/schedule";
import {
  formatScheduleDateRange,
  OCCUPANCY_TYPE_LABELS,
  RENTAL_STATUS_LABELS,
} from "@/domain/schedule-shared";
import {
  adminCostumeMutationResponseSchema,
  COSTUME_PUBLISH_STATUS_META,
  COSTUME_SLUG_REGEX,
  slugCheckResponseSchema,
  suggestCostumeSlug,
  type SerializableAdminCostume,
} from "@/lib/costume-shared";
import { DeleteCostumeModal } from "@/components/admin/DeleteCostumeModal";

type AdminCostumeFormProps =
  | { mode: "create" }
  | {
      mode: "edit";
      initialCostume: SerializableAdminCostume;
      scheduleSummary?: UpcomingCostumeScheduleSummary;
    };

interface FormState {
  title: string;
  slug: string;
  characterName: string;
  ipSeries: string;
  sizeLabel: string;
  baseRentPrice: string;
  depositAmount: string;
  securityDepositAmount: string;
  descriptionNotes: string;
  publishStatus: CostumePublishStatus;
  sortOrder: string;
}

type SubmitStatus =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "error"; message: string; issues: Record<string, string> }
  | { kind: "success"; message: string };

type SlugCheckStatus =
  | { kind: "idle" }
  | { kind: "checking"; slug: string }
  | { kind: "available"; slug: string }
  | { kind: "conflict"; slug: string }
  | { kind: "invalid"; slug: string };

function parseStrictIntField(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^-?\d+$/.test(trimmed)) {
    return null;
  }
  const value = Number(trimmed);
  return Number.isSafeInteger(value) ? value : null;
}

function validateClientForm(form: FormState): {
  ok: true;
  payload: {
    title: string;
    slug: string;
    characterName: string;
    ipSeries: string;
    sizeLabel: string;
    baseRentPrice: number;
    depositAmount: number;
    securityDepositAmount: number;
    descriptionNotes: string;
    publishStatus: CostumePublishStatus;
    sortOrder: number;
  };
} | {
  ok: false;
  issues: Record<string, string>;
} {
  const issues: Record<string, string> = {};

  if (!form.title.trim()) {
    issues.title = "请填写服装标题";
  }
  const slugNormalized = form.slug.trim().toLowerCase();
  if (!slugNormalized) {
    issues.slug = "请填写唯一的 URL 标识（slug）";
  } else if (!COSTUME_SLUG_REGEX.test(slugNormalized)) {
    issues.slug = "URL 标识仅支持小写字母、数字和连字符（如 furina-fontaine）";
  }
  if (!form.characterName.trim()) {
    issues.characterName = "请填写角色名";
  }
  if (!form.ipSeries.trim()) {
    issues.ipSeries = "请填写所属作品 / IP";
  }
  if (!form.sizeLabel.trim()) {
    issues.sizeLabel = "请填写尺码标签";
  }

  const baseRentPrice = parseStrictIntField(form.baseRentPrice);
  if (baseRentPrice === null || baseRentPrice < 0) {
    issues.baseRentPrice = "基础租金需为不小于 0 的整数";
  }

  const depositAmount = parseStrictIntField(form.depositAmount);
  if (depositAmount === null || depositAmount < 0) {
    issues.depositAmount = "定金需为不小于 0 的整数";
  }

  const securityDepositAmount = parseStrictIntField(form.securityDepositAmount);
  if (securityDepositAmount === null || securityDepositAmount < 0) {
    issues.securityDepositAmount = "押金需为不小于 0 的整数";
  }

  const sortOrder = parseStrictIntField(form.sortOrder);
  if (sortOrder === null || sortOrder < -9999 || sortOrder > 9999) {
    issues.sortOrder = "排序值需为 -9999 到 9999 的整数";
  }

  if (
    Object.keys(issues).length > 0 ||
    baseRentPrice === null ||
    depositAmount === null ||
    securityDepositAmount === null ||
    sortOrder === null
  ) {
    return { ok: false, issues };
  }

  return {
    ok: true,
    payload: {
      title: form.title.trim(),
      slug: slugNormalized,
      characterName: form.characterName.trim(),
      ipSeries: form.ipSeries.trim(),
      sizeLabel: form.sizeLabel.trim(),
      baseRentPrice,
      depositAmount,
      securityDepositAmount,
      descriptionNotes: form.descriptionNotes,
      publishStatus: form.publishStatus,
      sortOrder,
    },
  };
}

export function AdminCostumeForm(props: AdminCostumeFormProps) {
  const router = useRouter();
  const initial = props.mode === "edit" ? props.initialCostume : null;
  const editCostumeId = props.mode === "edit" ? props.initialCostume.id : undefined;

  const [form, setForm] = useState<FormState>({
    title: initial?.title ?? "",
    slug: initial?.slug ?? "",
    characterName: initial?.characterName ?? "",
    ipSeries: initial?.ipSeries ?? "",
    sizeLabel: initial?.sizeLabel ?? "",
    baseRentPrice: initial ? String(initial.baseRentPrice) : "",
    depositAmount: initial ? String(initial.depositAmount) : "",
    securityDepositAmount: initial ? String(initial.securityDepositAmount) : "",
    descriptionNotes: initial?.descriptionNotes ?? "",
    publishStatus: initial?.publishStatus ?? "draft",
    sortOrder: initial ? String(initial.sortOrder) : "0",
  });
  const [slugTouched, setSlugTouched] = useState(props.mode === "edit");
  const [savedSlug, setSavedSlug] = useState(initial?.slug ?? "");
  const [slugCheck, setSlugCheck] = useState<SlugCheckStatus>({ kind: "idle" });
  const [status, setStatus] = useState<SubmitStatus>({ kind: "idle" });
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const slugCheckAbortRef = useRef<AbortController | null>(null);

  const fieldIssues = status.kind === "error" ? status.issues : {};

  const runSlugCheck = useCallback(
    async (rawSlug: string) => {
      const normalized = rawSlug.trim().toLowerCase();
      slugCheckAbortRef.current?.abort();
      slugCheckAbortRef.current = null;

      if (!normalized) {
        setSlugCheck({ kind: "idle" });
        return;
      }

      if (editCostumeId !== undefined && normalized === savedSlug) {
        setSlugCheck({ kind: "idle" });
        return;
      }

      if (normalized.length > 80 || !COSTUME_SLUG_REGEX.test(normalized)) {
        setSlugCheck({ kind: "invalid", slug: normalized });
        return;
      }

      const controller = new AbortController();
      slugCheckAbortRef.current = controller;
      setSlugCheck({ kind: "checking", slug: normalized });

      try {
        const search = new URLSearchParams({ slug: normalized });
        if (editCostumeId !== undefined) {
          search.set("excludeId", String(editCostumeId));
        }
        const response = await fetch(`/api/admin/costumes/check-slug?${search.toString()}`, {
          signal: controller.signal,
        });
        const parsed = slugCheckResponseSchema.safeParse(
          await response.json().catch(() => null)
        );
        if (controller.signal.aborted) {
          return;
        }
        if (!response.ok || !parsed.success) {
          setSlugCheck({ kind: "idle" });
          return;
        }
        if (parsed.data.available) {
          setSlugCheck({ kind: "available", slug: parsed.data.normalizedSlug });
        } else if (parsed.data.reason === "CONFLICT") {
          setSlugCheck({ kind: "conflict", slug: parsed.data.normalizedSlug });
        } else {
          setSlugCheck({ kind: "invalid", slug: parsed.data.normalizedSlug });
        }
      } catch {
        if (!controller.signal.aborted) {
          setSlugCheck({ kind: "idle" });
        }
      }
    },
    [editCostumeId, savedSlug]
  );

  useEffect(() => {
    const normalized = form.slug.trim().toLowerCase();
    if (!normalized) {
      slugCheckAbortRef.current?.abort();
      setSlugCheck({ kind: "idle" });
      return;
    }
    if (editCostumeId !== undefined && normalized === savedSlug) {
      slugCheckAbortRef.current?.abort();
      setSlugCheck({ kind: "idle" });
      return;
    }
    if (normalized.length > 80 || !COSTUME_SLUG_REGEX.test(normalized)) {
      slugCheckAbortRef.current?.abort();
      setSlugCheck({ kind: "invalid", slug: normalized });
      return;
    }

    const timer = window.setTimeout(() => {
      void runSlugCheck(normalized);
    }, 250);

    return () => {
      window.clearTimeout(timer);
    };
  }, [editCostumeId, form.slug, runSlugCheck, savedSlug]);

  useEffect(() => {
    return () => {
      slugCheckAbortRef.current?.abort();
    };
  }, []);

  function handleAutoGenerateSlug() {
    const generated = suggestCostumeSlug({
      title: form.title,
      characterName: form.characterName,
      sizeLabel: form.sizeLabel,
    });
    setForm((prev) => ({ ...prev, slug: generated }));
    setSlugTouched(true);
  }

  function handleCharacterOrTitleChange(field: "title" | "characterName", value: string) {
    setForm((prev) => {
      const next = { ...prev, [field]: value };
      if (!slugTouched) {
        const auto = suggestCostumeSlug({
          title: next.title,
          characterName: next.characterName,
          sizeLabel: next.sizeLabel,
        });
        next.slug = auto;
      }
      return next;
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status.kind === "saving") return;

    const validated = validateClientForm(form);
    if (!validated.ok) {
      const firstError = Object.values(validated.issues)[0] ?? "请检查表单必填项";
      setStatus({ kind: "error", message: firstError, issues: validated.issues });
      return;
    }

    if (
      slugCheck.kind === "conflict" &&
      slugCheck.slug === validated.payload.slug
    ) {
      const message = "该 URL 标识（slug）已被其他服装占用，请更换后再保存";
      setStatus({
        kind: "error",
        message,
        issues: { slug: "该 URL 标识（slug）已被占用，请更换" },
      });
      return;
    }

    setStatus({ kind: "saving" });

    try {
      const endpoint =
        props.mode === "create"
          ? "/api/admin/costumes"
          : `/api/admin/costumes/${props.initialCostume.id}`;
      const method = props.mode === "create" ? "POST" : "PUT";

      const response = await fetch(endpoint, {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(validated.payload),
      });

      const parsed = adminCostumeMutationResponseSchema.safeParse(
        await response.json().catch(() => null)
      );

      if (!response.ok || !parsed.success || !parsed.data.costume) {
        const issues = parsed.success && parsed.data.issues ? parsed.data.issues : {};
        const message =
          parsed.success && parsed.data.error
            ? parsed.data.error
            : "保存失败，请检查内容后重试";
        if (response.status === 409) {
          setSlugCheck({ kind: "conflict", slug: validated.payload.slug });
        }
        setStatus({ kind: "error", message, issues });
        return;
      }

      const saved = parsed.data.costume;
      if (props.mode === "create") {
        router.push("/admin/costumes");
        router.refresh();
        return;
      }

      setSavedSlug(saved.slug);
      setSlugCheck({ kind: "idle" });
      setForm({
        title: saved.title,
        slug: saved.slug,
        characterName: saved.characterName,
        ipSeries: saved.ipSeries,
        sizeLabel: saved.sizeLabel,
        baseRentPrice: String(saved.baseRentPrice),
        depositAmount: String(saved.depositAmount),
        securityDepositAmount: String(saved.securityDepositAmount),
        descriptionNotes: saved.descriptionNotes,
        publishStatus: saved.publishStatus,
        sortOrder: String(saved.sortOrder),
      });
      setStatus({ kind: "success", message: "服装套组信息已保存并更新" });
      router.refresh();
    } catch {
      setStatus({ kind: "error", message: "网络异常，未能保存服装信息", issues: {} });
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <Link
            href="/admin/costumes"
            className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>返回服装衣橱列表</span>
          </Link>
          <h1 className="mt-1 break-all text-xl font-bold text-[var(--ink)] sm:break-words">
            {props.mode === "create"
              ? "新增服装套组"
              : `编辑服装：${form.title || props.initialCostume.title}`}
          </h1>
        </div>

        {props.mode === "edit" ? (
          <button
            type="button"
            onClick={() => setShowDeleteModal(true)}
            data-testid="costume-delete-button"
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>删除该套服装</span>
          </button>
        ) : null}
      </div>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="space-y-5 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs sm:p-6"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="costume-title" className="block text-xs font-semibold text-[var(--ink)]">
              服装标题 *
            </label>
            <input
              id="costume-title"
              name="title"
              type="text"
              maxLength={120}
              value={form.title}
              onChange={(event) => handleCharacterOrTitleChange("title", event.target.value)}
              placeholder="例如：芙宁娜 枫丹礼服全套（三分妄想）"
              className="mt-1.5 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
            />
            {fieldIssues.title ? (
              <p data-testid="error-title" className="mt-1 text-xs font-medium text-rose-700">
                {fieldIssues.title}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor="costume-character" className="block text-xs font-semibold text-[var(--ink)]">
              角色名 *
            </label>
            <input
              id="costume-character"
              name="characterName"
              type="text"
              maxLength={80}
              value={form.characterName}
              onChange={(event) =>
                handleCharacterOrTitleChange("characterName", event.target.value)
              }
              placeholder="例如：芙宁娜"
              className="mt-1.5 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
            />
            {fieldIssues.characterName ? (
              <p
                data-testid="error-characterName"
                className="mt-1 text-xs font-medium text-rose-700"
              >
                {fieldIssues.characterName}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor="costume-ip" className="block text-xs font-semibold text-[var(--ink)]">
              所属作品 / IP *
            </label>
            <input
              id="costume-ip"
              name="ipSeries"
              type="text"
              maxLength={80}
              value={form.ipSeries}
              onChange={(event) => setForm((prev) => ({ ...prev, ipSeries: event.target.value }))}
              placeholder="例如：原神"
              className="mt-1.5 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
            />
            {fieldIssues.ipSeries ? (
              <p data-testid="error-ipSeries" className="mt-1 text-xs font-medium text-rose-700">
                {fieldIssues.ipSeries}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor="costume-size" className="block text-xs font-semibold text-[var(--ink)]">
              尺码标签 *
            </label>
            <input
              id="costume-size"
              name="sizeLabel"
              type="text"
              maxLength={40}
              value={form.sizeLabel}
              onChange={(event) => setForm((prev) => ({ ...prev, sizeLabel: event.target.value }))}
              placeholder="例如：M码 / S码 / 均码"
              className="mt-1.5 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
            />
            {fieldIssues.sizeLabel ? (
              <p data-testid="error-sizeLabel" className="mt-1 text-xs font-medium text-rose-700">
                {fieldIssues.sizeLabel}
              </p>
            ) : null}
          </div>

          <div className="min-w-0">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="costume-slug" className="block text-xs font-semibold text-[var(--ink)]">
                唯一 URL 标识（slug）*
              </label>
              <button
                type="button"
                onClick={handleAutoGenerateSlug}
                data-testid="auto-slug-button"
                className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-[var(--accent-strong)] hover:underline"
              >
                <Wand2 className="h-3 w-3" aria-hidden="true" />
                <span>自动生成</span>
              </button>
            </div>
            <input
              id="costume-slug"
              name="slug"
              type="text"
              maxLength={80}
              value={form.slug}
              onChange={(event) => {
                setSlugTouched(true);
                setForm((prev) => ({ ...prev, slug: event.target.value }));
              }}
              onBlur={(event) => {
                void runSlugCheck(event.target.value);
              }}
              placeholder="例如：furina-fontaine-m"
              className="mt-1.5 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 font-mono text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
            />
            <p className="mt-1 break-all text-[11px] text-[var(--muted)]">
              前台详情页链接：/costumes/{form.slug.trim().toLowerCase() || "your-slug"}
            </p>
            {slugCheck.kind === "checking" ? (
              <p
                data-testid="slug-availability-status"
                className="mt-1 text-xs font-medium text-[var(--muted)]"
              >
                正在校验该 URL 标识是否已被占用...
              </p>
            ) : null}
            {slugCheck.kind === "available" ? (
              <p
                data-testid="slug-availability-status"
                className="mt-1 text-xs font-medium text-emerald-700"
              >
                该 URL 标识可用
              </p>
            ) : null}
            {slugCheck.kind === "conflict" ? (
              <p
                role="alert"
                data-testid="slug-availability-status"
                className="mt-1 text-xs font-medium text-rose-700"
              >
                该 URL 标识已被其他服装占用，请更换
              </p>
            ) : null}
            {slugCheck.kind === "invalid" && !fieldIssues.slug ? (
              <p
                data-testid="slug-availability-status"
                className="mt-1 text-xs font-medium text-amber-700"
              >
                URL 标识仅支持小写字母、数字和连字符（如 furina-fontaine）
              </p>
            ) : null}
            {fieldIssues.slug ? (
              <p data-testid="error-slug" className="mt-1 text-xs font-medium text-rose-700">
                {fieldIssues.slug}
              </p>
            ) : null}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label
              htmlFor="costume-base-rent"
              className="block text-xs font-semibold text-[var(--ink)]"
            >
              基础租金（元）*
            </label>
            <input
              id="costume-base-rent"
              name="baseRentPrice"
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              value={form.baseRentPrice}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, baseRentPrice: event.target.value }))
              }
              placeholder="例如：120"
              className="mt-1.5 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
            />
            {fieldIssues.baseRentPrice ? (
              <p
                data-testid="error-baseRentPrice"
                className="mt-1 text-xs font-medium text-rose-700"
              >
                {fieldIssues.baseRentPrice}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="costume-deposit"
              className="block text-xs font-semibold text-[var(--ink)]"
            >
              定金（元）*
            </label>
            <input
              id="costume-deposit"
              name="depositAmount"
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              value={form.depositAmount}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, depositAmount: event.target.value }))
              }
              placeholder="例如：50"
              className="mt-1.5 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
            />
            {fieldIssues.depositAmount ? (
              <p
                data-testid="error-depositAmount"
                className="mt-1 text-xs font-medium text-rose-700"
              >
                {fieldIssues.depositAmount}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="costume-security-deposit"
              className="block text-xs font-semibold text-[var(--ink)]"
            >
              押金（元）*
            </label>
            <input
              id="costume-security-deposit"
              name="securityDepositAmount"
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              value={form.securityDepositAmount}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, securityDepositAmount: event.target.value }))
              }
              placeholder="例如：300"
              className="mt-1.5 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
            />
            {fieldIssues.securityDepositAmount ? (
              <p
                data-testid="error-securityDepositAmount"
                className="mt-1 text-xs font-medium text-rose-700"
              >
                {fieldIssues.securityDepositAmount}
              </p>
            ) : null}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="costume-publish-status"
              className="block text-xs font-semibold text-[var(--ink)]"
            >
              发布状态 *
            </label>
            <select
              id="costume-publish-status"
              name="publishStatus"
              value={form.publishStatus}
              onChange={(event) => {
                const value = event.target.value;
                if (value === "draft" || value === "published" || value === "archived") {
                  setForm((prev) => ({ ...prev, publishStatus: value }));
                }
              }}
              className="mt-1.5 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
            >
              {(["draft", "published", "archived"] as const).map((key) => (
                <option key={key} value={key}>
                  {COSTUME_PUBLISH_STATUS_META[key].label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-[var(--muted)]">
              草稿与已下架服装仅后台可见，前台访问将返回 404。
            </p>
          </div>

          <div>
            <label
              htmlFor="costume-sort-order"
              className="block text-xs font-semibold text-[var(--ink)]"
            >
              排序值（数字越小越靠前）
            </label>
            <input
              id="costume-sort-order"
              name="sortOrder"
              type="number"
              inputMode="numeric"
              value={form.sortOrder}
              onChange={(event) => setForm((prev) => ({ ...prev, sortOrder: event.target.value }))}
              className="mt-1.5 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
            />
            {fieldIssues.sortOrder ? (
              <p data-testid="error-sortOrder" className="mt-1 text-xs font-medium text-rose-700">
                {fieldIssues.sortOrder}
              </p>
            ) : null}
          </div>
        </div>

        <div>
          <label htmlFor="costume-notes" className="block text-xs font-semibold text-[var(--ink)]">
            自由文本说明（支持多行）
          </label>
          <textarea
            id="costume-notes"
            name="descriptionNotes"
            rows={5}
            maxLength={5000}
            value={form.descriptionNotes}
            onChange={(event) =>
              setForm((prev) => ({ ...prev, descriptionNotes: event.target.value }))
            }
            placeholder={"建议身高体重与三围参考\n可加租配件价格（假发/鞋子/道具）\n当前成色或穿着注意事项"}
            className="mt-1.5 block w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 py-2.5 text-sm leading-relaxed text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:bg-white"
          />
          {fieldIssues.descriptionNotes ? (
            <p
              data-testid="error-descriptionNotes"
              className="mt-1 text-xs font-medium text-rose-700"
            >
              {fieldIssues.descriptionNotes}
            </p>
          ) : null}
        </div>

        {status.kind === "error" ? (
          <div
            role="alert"
            data-testid="costume-form-error"
            className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
          >
            {status.message}
          </div>
        ) : null}

        {status.kind === "success" ? (
          <div
            role="status"
            data-testid="costume-form-success"
            className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{status.message}</span>
          </div>
        ) : null}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <button
            type="submit"
            disabled={status.kind === "saving"}
            data-testid="costume-submit-button"
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-6 text-sm font-semibold text-white transition hover:bg-[var(--accent-strong)] disabled:opacity-60 sm:w-auto"
          >
            {status.kind === "saving" ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>保存中...</span>
              </>
            ) : (
              <>
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>{props.mode === "create" ? "创建服装套组" : "保存更改"}</span>
              </>
            )}
          </button>
          <Link
            href="/admin/costumes"
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-5 text-sm font-semibold text-[var(--ink)] transition hover:bg-stone-100"
          >
            取消返回
          </Link>
        </div>
      </form>

      {props.mode === "edit" ? (
        <section
          aria-label="后续扩展模块预留区"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2"
        >
          <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-4">
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--ink)]">
              <ClipboardList className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              <span>图文配件清点与补充</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--muted)]">
              预留插槽：后续接入单套配件图文清点清单与特殊服装专属打包补充。
            </p>
          </div>
          <div className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-xs">
            <div>
              <div className="flex items-center justify-between gap-2 text-xs font-bold text-[var(--ink)]">
                <span className="inline-flex items-center gap-2">
                  <CalendarClock className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                  <span>排期月历与锁档</span>
                </span>
                <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-strong)]">
                  {props.scheduleSummary?.upcomingCount ?? 0} 条待履约
                </span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--muted)]">
                {props.scheduleSummary?.nextBlock
                  ? `最近档期：${formatScheduleDateRange(
                      props.scheduleSummary.nextBlock.startDate,
                      props.scheduleSummary.nextBlock.endDate
                    )}（${
                      props.scheduleSummary.nextBlock.occupancyType === "self_use"
                        ? OCCUPANCY_TYPE_LABELS.self_use
                        : RENTAL_STATUS_LABELS[props.scheduleSummary.nextBlock.rentalStatus]
                    }）`
                  : "当前暂无未完结排期块，可前往排期工作台手动锁档。"}
              </p>
            </div>
            <Link
              href={`/admin/schedule?costumeId=${props.initialCostume.id}`}
              data-testid="costume-manage-schedule-link"
              className="mt-3 inline-flex min-h-9 items-center justify-center rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)]/70 px-3 text-xs font-semibold text-[var(--accent-strong)] transition hover:bg-[var(--accent-soft)]"
            >
              前往管理排期
            </Link>
          </div>
        </section>
      ) : null}

      {props.mode === "edit" && showDeleteModal ? (
        <DeleteCostumeModal
          costume={{
            id: props.initialCostume.id,
            title: form.title || props.initialCostume.title,
            characterName: form.characterName || props.initialCostume.characterName,
            slug: form.slug || props.initialCostume.slug,
          }}
          onClose={() => setShowDeleteModal(false)}
          onDeleted={() => {
            setShowDeleteModal(false);
            router.push("/admin/costumes");
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}
