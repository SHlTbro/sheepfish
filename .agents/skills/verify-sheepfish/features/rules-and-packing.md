# Rental Rules & Return Packing Guide

Global structured `Rule Section` cards (`/rules`, `/admin/rules`) and `Packing Step` cards with compressed WebP photos, interactive pre-return self-check checklist, and Douyin/Xiaohongshu external video link cards (`/packing`, `/admin/packing`).

## Sub-features

- `rules.default-seed`: First startup idempotently seeds 7 pitfall `Rule Section` cards and 5 `Packing Step` cards (`rules_packing_v1` in `app_seed_flags`) without duplicating or overwriting admin edits/deletions across restarts.
- `rules.admin-crud`: Authenticated admin edits rules, toggles `isPublished`, reorders, adds/removes items, and deletes via in-app `ConfirmModal` (zero `window.confirm`). Mobile bottom nav short labels are `规则` / `打包` (accessible `aria-label` remains `租衣规则` / `返还打包`).
- `rules.public-sanitized`: `/rules` and `GET /api/public/rules` highlight `hygiene` and `unboxing` at the top, hide `isPublished = false` cards, and wrap 80-char unspaced titles cleanly on `390x844`.
- `packing.admin-media-video`: Authenticated admin creates/edits packing steps with JPG/PNG/WebP/GIF/AVIF (≤ 10 MB) -> unwatermarked WebP photos (`kind="step"` max 1600px, `kind="cover"` max 1200px) and Douyin/Xiaohongshu external video links validated by shared hardened `isSafeHttpUrl` in `src/lib/validation.ts` (rejects `javascript:`, `data:`, userinfo, bidi controls, backslashes, missing `//`, and cloud metadata hosts `169.254.169.254` / `metadata.google.internal`).
- `packing.public-interactive`: `/packing` renders loaded step photos (`naturalWidth > 0`) with lightbox prev/next navigation inside `390x844`, local-state self-check checklist, and safe external video links (`target="_blank" rel="noopener noreferrer"`) with share-token copy feedback.
- `packing.media-cleanup`: Unsaved uploads are discarded via `DELETE /api/admin/packing/image`; `PUT` updates and `ConfirmModal` deletes reference-count object keys across steps before removing unreferenced storage objects.

## Driving it with Playwright

Preconditions: `launch` and `doctor` passing against the dedicated test database.

- Run `tests/e2e/slice5-rules-packing.spec.ts` on both `mobile-390x844` and `desktop-1280x800` (covers default templates, auth redirects, rule edit + disabled draft hidden in `/rules` & `/api/public/rules`, 80-char title wrap, 2 PNG->WebP photos + Douyin link + cover, reload persistence, lightbox `2/2` bounds, self-check `1/6`, copy feedback, `/api/public/packing` stripping `objectKey`/`coverObjectKey`, and `ConfirmModal` cancel/confirm delete).
- Optionally probe `POST /api/admin/packing` with `https://user:pass@v.douyin.com/a` or `https://169.254.169.254/latest` -> expect `400`.

## Gotchas

- Keep `<h1>` headings as `租衣与赔偿规则` and `返还打包规范`.
