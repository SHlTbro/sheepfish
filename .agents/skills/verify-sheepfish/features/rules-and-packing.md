# Rental Rules & Return Packing Guide

Global structured `Rule Section` cards (`/rules`, `/admin/rules`) and `Packing Step` cards with WebP photos, interactive pre-return self-check checklist, and Douyin/Xiaohongshu external video link cards (`/packing`, `/admin/packing`).

## Sub-features

- `rules.default-seed`: First startup idempotently seeds 7 pitfall `Rule Section` cards and 5 `Packing Step` cards without duplicating or overwriting admin edits/deletions across restarts.
- `rules.admin-crud`: Authenticated admin edits rules, toggles `isPublished`, reorders, adds/removes items, and deletes via in-app `ConfirmModal` (zero `window.confirm`).
- `rules.public-sanitized`: `/rules` and `GET /api/public/rules` highlight `hygiene` and `unboxing` at the top, hide `isPublished = false` cards, and wrap cleanly on `390x844`.
- `packing.admin-media-video`: Authenticated admin creates/edits packing steps with real PNG->WebP step photos (`/api/admin/packing/image`) and Douyin/Xiaohongshu external video link cards (`http(s)` only; `javascript:` rejected with 400).
- `packing.public-interactive`: `/packing` renders loaded step photos (`naturalWidth > 0`) with clickable lightbox modal, local-state pre-return self-check checkboxes, and safe external video links (`target="_blank" rel="noopener noreferrer"`) with one-click share token copy + inline feedback.
- `packing.delete-cleanup`: Deleting a step via in-app `ConfirmModal` removes the DB record and deletes associated step/cover images from object storage.

## How to get to it (user POV)

- Anonymous: click `租衣规则` or `返还打包` from `/` to visit `/rules` and `/packing`.
- Admin: log in at `/admin/login`, then open `租衣规则` (`/admin/rules`) or `返还打包` (`/admin/packing`) from the sidebar or mobile bottom nav.

## Driving it with Playwright

Preconditions: `launch` and `doctor` passing against the dedicated test database.

- Run `tests/e2e/slice5-rules-packing.spec.ts` on both `mobile-390x844` and `desktop-1280x800`:
  - Anonymous `/` -> `/rules` (7 default cards, zero overflow) and `/` -> `/packing` (5 default steps, 0/5 checklist, zero overflow).
  - Unauthenticated `/admin/rules` and `/admin/packing` redirect to `/admin/login`.
  - Admin edits rule 1, adds a disabled rule, reloads `/admin/rules` to confirm persistence.
  - Admin creates a packing step with a real PNG photo and Douyin external video link, reloads `/admin/packing` to confirm persistence and `naturalWidth > 0`.
  - Fresh anonymous context verifies edited rule is visible, disabled rule is hidden, step photo loads and opens `[data-testid="packing-photo-lightbox"]`, self-check checkbox toggles to `1/6`, Douyin token copy shows `[data-testid="copy-video-token-feedback"]`, and `/api/public/packing` has zero `objectKey`/`coverObjectKey`.
  - Admin cancels then confirms delete in `[data-testid="confirm-modal"]`, and anonymous reload confirms removal.

## Gotchas

- Always verify `scrollWidth <= innerWidth + 1` on `390x844` for both `/rules` and `/packing`.
- Keep `<h1>` headings as `租衣与赔偿规则` and `返还打包规范` to remain compatible with Slice 1 navigation probes.
