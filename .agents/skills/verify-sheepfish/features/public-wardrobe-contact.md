# Public Wardrobe & Floating Contact

Public mobile-first Lookbook homepage (`/`), persistent zero-gate floating QQ/WeChat contact drawer (`ContactDrawer`), live `/rules` and `/packing` navigation, and strictly sanitized public APIs (`/api/public/profile`, `/api/public/costumes`).

## Sub-features

- `public.hero-and-profile`: `/` renders Owner Profile display name (`owner-display-name`), Douyin handle, avatar (`naturalWidth > 0`), optional announcement (`owner-announcement`), live hero links to `/rules` (`租衣与赔偿规则`) and `/packing` (`返还打包规范`), and footer `/admin` link (`footer-admin-link`).
- `public.empty-vs-lookbook`: Renders `[data-testid="wardrobe-empty-state"]` **only** when 0 published costumes exist; otherwise renders `WardrobeLookbook` with URL-synced `q`, `ip`, `size`, `available=soon` (`lookbook-available-soon-toggle`, `[today, today + 6]` `Asia/Shanghai`), pagination, and per-card badges (`costume-short-clip-badge-<slug>`, `costume-availability-badge-<slug>`).
- `public.contact-drawer`: Floating button (`floating-contact-button`) opens `contact-drawer` with WeChat/QQ copy buttons (`copy-wechat-button`, `copy-qq-button`), feedback (`copy-feedback-wechat`, `copy-feedback-qq`), QR images, empty-contact notice when blank, and optional active-costume quick-copy (`contact-costume-quick-copy`, `copy-costume-button`) on `/costumes/[slug]`.
- `public.sanitized-apis`: `GET /api/public/profile` omits `defaultWatermarkText` and `*ObjectKey`; `GET /api/public/costumes` (with `cache-control: no-store`) trims `available`, filters only `published` costumes, and exposes only `availableSoon` boolean with zero schedule internals.

## Driving it with Playwright

- Fresh anonymous context on `mobile-390x844` and `desktop-1280x800`:
  - Visit `/`, assert profile hero, `scrollWidth <= innerWidth + 1`, zero console/page/HTTP `>= 400` errors.
  - Check `wardrobe-empty-state` (when 0 published) or toggle `lookbook-available-soon-toggle` -> `?available=soon`.
  - Inspect `/` HTML, `GET /api/public/profile`, and `GET /api/public/costumes?available=soon` for zero leaked `defaultWatermarkText` / `ObjectKey`.
  - Open `contact-drawer`, verify QR images (`naturalWidth > 0`) and copy buttons.
  - Click `/rules` and `/packing`, confirm `200`, headings `租衣与赔偿规则` / `返还打包规范`, and zero overflow.

## Gotchas

- `GET /api/public/profile` relies on `force-dynamic` without explicit `cache-control: no-store`; `GET /api/public/costumes` sets `cache-control: no-store`.
