# Costume Media Pipeline, Watermark & External Video Links

Per-costume gallery photos (WebP compression + optional server-side anti-theft watermark), 5–10s `short_clip` try-on preview (≤ 15 MB MP4/WebP/GIF with HTTP Range 206), and Douyin/Xiaohongshu `costume_showcase` external video link cards (`/admin/costumes/[id]`, `/costumes/[slug]`, `/`).

## Sub-features

- `media.gallery-watermark`: Authenticated admin uploads one or multiple real images (PNG/JPEG/WebP), optionally checks watermark + custom text, converts to WebP, toggles cover (`sortOrder`), reorders up/down, and persists across reload.
- `media.short-clip-range`: Authenticated admin uploads one `short_clip` per costume (≤ 15 MB MP4/animated WebP/GIF). Served via `/api/media/[...key]` supporting HTTP `Range` (`206 Partial Content`) with `Accept-Ranges: bytes` and `X-Content-Type-Options: nosniff`.
- `media.external-links`: Authenticated admin creates/edits/reorders/deletes `costume_showcase` Douyin/Xiaohongshu cards with optional uploaded cover image (`http(s)` URLs only).
- `media.negative-validation`: Spoofed image bytes return `400`; oversized `short_clip` (> 15 MB) returns `413`; inline Chinese error messages appear without mutating existing media.
- `media.public-showcase`: `/` shows real cover `<img>` (`naturalWidth > 0`) and short-clip badge. `/costumes/[slug]` toggles short-clip/gallery tabs, opens photo lightbox, renders Douyin/Xiaohongshu cards with `target="_blank" rel="noopener noreferrer"`, copies share tokens with inline feedback, and strips internal `objectKey`/`coverObjectKey`.
- `media.delete-cleanup`: Deleting gallery photos, short clip, or external links goes through in-app `ConfirmModal` and deletes DB rows + object storage files.

## How to get to it (user POV)

- Anonymous: `/` -> click any costume card -> `/costumes/[slug]`.
- Admin: `/admin/login` -> `/admin/costumes` -> click edit on a costume -> `/admin/costumes/[id]` (`CostumeMediaManager`).

## Driving it with Playwright

Preconditions: `launch` and `doctor` passing against the dedicated test database.

- Run `tests/e2e/slice3-media.spec.ts` on both `mobile-390x844` and `desktop-1280x800`:
  - Admin uploads plain + watermarked PNG photos, verifies watermark badge, reorders photos, uploads real test MP4 from `makeTestMp4()`, creates Douyin (with cover PNG) and Xiaohongshu external links.
  - Admin uploads spoofed PNG and >15 MB MP4, asserts inline errors and intact media list.
  - Hard reloads `/admin/costumes/[id]` and verifies order, watermark badge, clip preview, and both external links persist.
  - Fresh anonymous context opens `/` (cover `naturalWidth > 0` + short-clip badge), enters `/costumes/[slug]`, checks Range `206` on clip `src`, toggles gallery tab/thumbs/lightbox, clicks Douyin token copy, asserts zero `objectKey`/`coverObjectKey` in `/api/public/costumes/[slug]`, and verifies zero horizontal overflow on `390x844`.

## Gotchas

- Never use bare `window.confirm`; all deletions route through `[data-testid="confirm-modal"]`.
- `ffmpeg` is not required on the dev/CI host; use `makeTestMp4()` for synthetic H.264 MP4 fixtures.
