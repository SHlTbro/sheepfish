"use client";

import { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Film,
  Image as ImageIcon,
  Play,
  X,
  ZoomIn,
} from "lucide-react";
import type { PublicCostumeMediaItem } from "@/domain/costume-media-shared";

interface CostumeMediaShowcaseProps {
  title: string;
  characterName: string;
  galleryPhotos: PublicCostumeMediaItem[];
  shortClip: PublicCostumeMediaItem | null;
}

export function CostumeMediaShowcase({
  title,
  characterName,
  galleryPhotos,
  shortClip,
}: CostumeMediaShowcaseProps) {
  const [activeMode, setActiveMode] = useState<"clip" | "gallery">(
    shortClip ? "clip" : "gallery"
  );
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [videoPaused, setVideoPaused] = useState(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const safePhotoIndex =
    galleryPhotos.length > 0 ? Math.min(activePhotoIndex, galleryPhotos.length - 1) : 0;
  const activePhoto = galleryPhotos[safePhotoIndex] ?? null;
  const posterUrl = shortClip?.posterUrl ?? galleryPhotos[0]?.publicUrl ?? undefined;
  const initialChar = characterName.slice(0, 1) || "衣";

  useEffect(() => {
    if (!shortClip || shortClip.mimeType !== "video/mp4" || activeMode !== "clip") {
      return;
    }
    const el = videoRef.current;
    if (!el) return;
    let cancelled = false;
    const playPromise = el.play();
    if (playPromise && typeof playPromise.then === "function") {
      playPromise
        .then(() => {
          if (!cancelled) setVideoPaused(false);
        })
        .catch(() => {
          if (!cancelled) setVideoPaused(true);
        });
    } else if (el.paused) {
      setVideoPaused(true);
    }
    return () => {
      cancelled = true;
    };
  }, [shortClip, activeMode]);

  useEffect(() => {
    if (!lightboxOpen || galleryPhotos.length === 0) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setLightboxOpen(false);
      } else if (event.key === "ArrowLeft" && galleryPhotos.length > 1) {
        setActivePhotoIndex((prev) => (prev - 1 + galleryPhotos.length) % galleryPhotos.length);
      } else if (event.key === "ArrowRight" && galleryPhotos.length > 1) {
        setActivePhotoIndex((prev) => (prev + 1) % galleryPhotos.length);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightboxOpen, galleryPhotos.length]);

  function handlePrevPhoto() {
    if (galleryPhotos.length <= 1) return;
    setActivePhotoIndex((prev) => (prev - 1 + galleryPhotos.length) % galleryPhotos.length);
  }

  function handleNextPhoto() {
    if (galleryPhotos.length <= 1) return;
    setActivePhotoIndex((prev) => (prev + 1) % galleryPhotos.length);
  }

  function handleTouchStart(clientX: number, clientY: number) {
    touchStartRef.current = { x: clientX, y: clientY };
  }

  function handleTouchEnd(clientX: number, clientY: number) {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || galleryPhotos.length <= 1) {
      return;
    }
    const deltaX = clientX - start.x;
    const deltaY = clientY - start.y;
    if (Math.abs(deltaX) <= 40 || Math.abs(deltaX) <= Math.abs(deltaY)) {
      return;
    }
    if (deltaX > 0) {
      handlePrevPhoto();
    } else {
      handleNextPhoto();
    }
  }

  async function handleTapPlayVideo() {
    const el = videoRef.current;
    if (!el) return;
    try {
      await el.play();
      setVideoPaused(false);
    } catch {
      setVideoPaused(true);
    }
  }

  if (!shortClip && galleryPhotos.length === 0) {
    return (
      <div className="flex aspect-[3/4] flex-col items-center justify-center rounded-3xl border border-[var(--border)] bg-gradient-to-br from-[#fff3f7] via-[#fdf9f5] to-[#f7ecf1] p-6 text-center shadow-xs">
        <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-white/90 text-2xl font-bold text-[var(--accent-strong)] shadow-xs">
          {initialChar}
        </div>
        <div className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-[var(--ink)] shadow-xs">
          <ImageIcon className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
          <span>实拍图集待补充</span>
        </div>
        <p className="mt-2 max-w-xs text-xs leading-relaxed text-[var(--muted)]">
          该套服装的高清实拍图与上身短展示正在整理，点击右下角「联系租衣」可私发实拍细节图。
        </p>
      </div>
    );
  }

  const showingClip = activeMode === "clip" && shortClip !== null;

  return (
    <div className="space-y-3">
      {shortClip && galleryPhotos.length > 0 ? (
        <div
          role="tablist"
          aria-label="媒体展示切换"
          className="grid grid-cols-2 gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={showingClip}
            data-testid="media-tab-clip"
            onClick={() => setActiveMode("clip")}
            className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition ${
              showingClip
                ? "bg-[var(--accent)] text-white shadow-xs"
                : "text-[var(--muted)] hover:bg-[var(--canvas)] hover:text-[var(--ink)]"
            }`}
          >
            <Film className="h-3.5 w-3.5" aria-hidden="true" />
            <span>上身短展示</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={!showingClip}
            data-testid="media-tab-gallery"
            onClick={() => setActiveMode("gallery")}
            className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition ${
              !showingClip
                ? "bg-[var(--accent)] text-white shadow-xs"
                : "text-[var(--muted)] hover:bg-[var(--canvas)] hover:text-[var(--ink)]"
            }`}
          >
            <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>实拍图集（{galleryPhotos.length}）</span>
          </button>
        </div>
      ) : null}

      <div className="relative overflow-hidden rounded-3xl border border-[var(--border)] bg-[#19151f] shadow-xs">
        {showingClip && shortClip ? (
          <div
            data-testid="costume-short-clip-panel"
            className="relative flex aspect-[3/4] w-full items-center justify-center bg-[#19151f]"
          >
            {shortClip.mimeType === "video/mp4" ? (
              <>
                <video
                  ref={videoRef}
                  src={shortClip.publicUrl}
                  poster={posterUrl}
                  muted
                  loop
                  playsInline
                  autoPlay
                  controls
                  preload="metadata"
                  data-testid="costume-short-clip-video"
                  onPlay={() => setVideoPaused(false)}
                  onPause={() => setVideoPaused(true)}
                  className="h-full w-full object-contain"
                />
                {videoPaused ? (
                  <button
                    type="button"
                    onClick={handleTapPlayVideo}
                    data-testid="short-clip-play-fallback"
                    aria-label="播放上身短展示"
                    className="absolute inline-flex items-center gap-1.5 rounded-full bg-black/65 px-4 py-2.5 text-xs font-semibold text-white backdrop-blur-xs transition hover:bg-black/80"
                  >
                    <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                    <span>轻触播放短展示</span>
                  </button>
                ) : null}
              </>
            ) : (
              <img
                src={shortClip.publicUrl}
                alt={`${title} 上身短展示`}
                data-testid="costume-short-clip-image"
                className="h-full w-full object-contain"
              />
            )}
            <span className="pointer-events-none absolute top-3 left-3 inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-xs">
              <Film className="h-3 w-3" aria-hidden="true" />
              <span>5–10s 上身短展示</span>
            </span>
          </div>
        ) : activePhoto ? (
          <div
            data-testid="costume-gallery-panel"
            onTouchStart={(event) => {
              const firstTouch = event.touches[0];
              if (firstTouch) handleTouchStart(firstTouch.clientX, firstTouch.clientY);
            }}
            onTouchEnd={(event) => {
              const changedTouch = event.changedTouches[0];
              if (changedTouch) handleTouchEnd(changedTouch.clientX, changedTouch.clientY);
            }}
            className="relative aspect-[3/4] w-full bg-[var(--canvas)]"
          >
            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              data-testid="gallery-zoom-button"
              aria-label={`放大查看 ${title} 第 ${safePhotoIndex + 1} 张实拍图`}
              className="group block h-full w-full cursor-zoom-in"
            >
              <img
                src={activePhoto.publicUrl}
                alt={`${title} 实拍图 ${safePhotoIndex + 1}`}
                data-testid="gallery-active-image"
                className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.01]"
              />
              <span className="pointer-events-none absolute right-3 bottom-3 inline-flex items-center gap-1 rounded-full bg-black/60 px-3 py-1.5 text-[11px] font-semibold text-white backdrop-blur-xs">
                <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                <span>点击放大</span>
              </span>
            </button>

            <span
              data-testid="gallery-counter"
              className="pointer-events-none absolute top-3 left-3 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-xs"
            >
              {safePhotoIndex + 1} / {galleryPhotos.length}
            </span>

            {galleryPhotos.length > 1 ? (
              <>
                <button
                  type="button"
                  onClick={handlePrevPhoto}
                  data-testid="gallery-prev-button"
                  aria-label="上一张实拍图"
                  className="absolute top-1/2 left-2.5 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-xs transition hover:bg-black/75"
                >
                  <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={handleNextPhoto}
                  data-testid="gallery-next-button"
                  aria-label="下一张实拍图"
                  className="absolute top-1/2 right-2.5 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-xs transition hover:bg-black/75"
                >
                  <ChevronRight className="h-5 w-5" aria-hidden="true" />
                </button>
              </>
            ) : null}
          </div>
        ) : null}
      </div>

      {galleryPhotos.length > 0 ? (
        <div
          aria-label="实拍缩略图列表"
          className="flex gap-2 overflow-x-auto pb-1"
        >
          {galleryPhotos.map((photo, index) => {
            const isSelected = !showingClip && index === safePhotoIndex;
            return (
              <button
                key={photo.id}
                type="button"
                data-testid={`gallery-thumb-${index}`}
                aria-label={`查看第 ${index + 1} 张实拍图`}
                aria-pressed={isSelected}
                onClick={() => {
                  setActiveMode("gallery");
                  setActivePhotoIndex(index);
                }}
                className={`relative h-16 w-14 shrink-0 overflow-hidden rounded-xl border-2 transition ${
                  isSelected
                    ? "border-[var(--accent)] ring-2 ring-[var(--accent)]/25"
                    : "border-[var(--border)] opacity-80 hover:opacity-100"
                }`}
              >
                <img
                  src={photo.publicUrl}
                  alt={`${title} 缩略图 ${index + 1}`}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              </button>
            );
          })}
        </div>
      ) : null}

      {lightboxOpen && activePhoto ? (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-black/90 p-3 backdrop-blur-xs sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`${title} 实拍大图预览`}
          data-testid="costume-photo-lightbox"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setLightboxOpen(false);
            }
          }}
        >
          <div className="mb-3 flex w-full max-w-3xl items-center justify-between gap-3 px-1 text-white">
            <p className="min-w-0 truncate text-sm font-semibold">
              {title}（{safePhotoIndex + 1}/{galleryPhotos.length}）
            </p>
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              data-testid="lightbox-close-button"
              aria-label="关闭大图灯箱"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <div className="relative flex w-full max-w-3xl items-center justify-center overflow-hidden">
            {galleryPhotos.length > 1 ? (
              <button
                type="button"
                onClick={handlePrevPhoto}
                data-testid="lightbox-prev-button"
                aria-label="上一张实拍大图"
                className="absolute top-1/2 left-2 z-10 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-xs transition hover:bg-black/85"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
            ) : null}

            <img
              src={activePhoto.publicUrl}
              alt={`${title} 放大实拍图 ${safePhotoIndex + 1}`}
              data-testid="lightbox-active-image"
              className="max-h-[78dvh] min-w-0 max-w-full rounded-2xl object-contain"
            />

            {galleryPhotos.length > 1 ? (
              <button
                type="button"
                onClick={handleNextPhoto}
                data-testid="lightbox-next-button"
                aria-label="下一张实拍大图"
                className="absolute top-1/2 right-2 z-10 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-xs transition hover:bg-black/85"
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
