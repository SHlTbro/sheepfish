# Costume Media Pipeline, Watermark & External Video Links

Per-costume gallery photos (WebP compression + optional server-side SVG-composited anti-theft watermark), single 5–10s `short_clip` try-on preview (≤ 15 MB MP4 or multi-frame animated WebP/GIF with HTTP Range `206`), and Douyin/Xiaohongshu `costume_showcase` external video link cards (`/admin/costumes/[id]`, `/costumes/[slug]`, `/`).

## Sub-features

- `media.gallery-watermark`: Accepts JPG/PNG/WebP/GIF/AVIF (≤ 10 MB, resized to max 1600px width, max 30 photos/costume). Watermark fallback chain when enabled with empty override: `ownerProfile.defaultWatermarkText` -> `douyinHandle` -> `"羊鱼 Cos 服"`. Admin badge reads `已加水印` / `原图`.
- `media.short-clip-range`: Single `short_clip` per costume (≤ 15 MB, stored with `watermarked: false`). Strict MP4 validation (`isValidMp4Buffer` + `hasVideoHandlerInBox`: rejects `qt  `/audio-only brands, requires exact ISO BMFF box walk to EOF, `mdat`, and `moov` containing `vide` handler; duration is not server-validated). Both GIF and WebP **must** be multi-frame animated (`(meta.pages ?? 1) > 1`, GIF requires trailing `0x3b`). Served via `/api/media/[...key]` with `Accept-Ranges: bytes`, byte-range `206` reads (`416` unsatisfiable, `200` on multi-range comma headers), `cache-control: public, max-age=31536000, immutable`, and `X-Content-Type-Options: nosniff`.
- `media.external-links`: Up to 20 `costume_showcase` cards/costume with optional uploaded cover (max 1200px WebP). URL check (`src/lib/validation.ts` `isSafeHttpUrl`) enforces `http(s)://` without userinfo/bidi/backslash/metadata IP (does not restrict hostnames to Douyin/Xiaohongshu). Unsaved draft covers are deleted via `DELETE /api/admin/costumes/[id]/links/cover` on remove/cancel/edit-switch/delete-edited/unmount.
- `media.negative-validation`: `POST /api/admin/costumes/[id]/media` rejects `Content-Length > 16 MB` and `file.size > limit` with `413` before buffering; spoofed images and static GIF/WebP return `400`.
- `media.public-showcase`: `/` shows cover (`costume-cover-<slug>`, `naturalWidth > 0`) and short-clip badge text **`短展示`** (`costume-short-clip-badge-<slug>`). `/costumes/[slug]` uses `上身短展示` tab (`5–10s 上身短展示` overlay); MP4 calls `el.play()` on mount/switch and shows `[data-testid="short-clip-play-fallback"]` (`轻触播放短展示`) when autoplay rejects; animated GIF/WebP renders `<img data-testid="costume-short-clip-image">`. External link cards render read-only `<input readOnly>` whenever `shareToken` is set **or** clipboard copy rejects (amber fallback: `当前浏览器不支持自动复制，请长按上方口令框/链接框手动复制`). Public DTOs strip `costumeId`, `objectKey`, `coverObjectKey`, and `createdAt`.
- `media.delete-cleanup`: Deleting gallery photos, short clip, or external links routes through `[data-testid="confirm-modal"]` and removes DB rows + unreferenced object storage files.

## Driving it with Playwright

Preconditions: `launch` and `doctor` passing against the dedicated test database.

- Run `tests/e2e/slice3-media.spec.ts` on both `mobile-390x844` and `desktop-1280x800` (covers plain + watermarked PNG, reorder, `makeTestMp4()`, Douyin + cover & Xiaohongshu links, spoofed PNG `400` + > 15 MB MP4 `413`, hard reload persistence, `/` cover + badge, detail Range `206`, gallery/lightbox, copy click, zero `objectKey`/`coverObjectKey` leak, zero overflow).
- Additional live checks not yet automated in `slice3-media.spec.ts`: exact `/` badge text `短展示`, Range response headers (`accept-ranges`, `x-content-type-options`, `416` on `bytes=9999999-`), static GIF/WebP rejection `400` vs animated GIF/WebP `<img>`, `gallery-make-cover-*`, link edit/reorder, `ConfirmModal` deletions -> `404` on `/api/media/...`, clipboard-reject fallback box, and autoplay-reject `short-clip-play-fallback`.

## Gotchas

- `ffmpeg` is not required; use `makeTestMp4()` / 2-frame `makeTestGif()` / `makeTestWebp()` fixtures.
