# Costumes Wardrobe & Lookbook

Admin CRUD lifecycle for `Costume` records (`/admin/costumes`, `/admin/costumes/new`, `/admin/costumes/[id]`) and public Lookbook (`/`, `/costumes/[slug]`).

## Sub-features

- `costumes.admin-crud`: Authenticated admin creates, edits, filters, and deletes costumes (`AdminCostumeForm` + `DeleteCostumeModal`, zero `window.confirm`). Mobile bottom nav short label is `衣橱` (`aria-label="服装衣橱"`).
- `costumes.auth-and-slug`: `/admin/costumes`, `/admin/costumes/new`, and `/admin/costumes/[id]` redirect unauthenticated visitors to `/admin/login`; all `/api/admin/costumes/**` routes return `401`. Duplicate slug triggers debounced `/api/admin/costumes/check-slug` client block (`slug-availability-status` + `error-slug`), and fast races/direct calls return HTTP `409`.
- `costumes.admin-edit-integrations`: `/admin/costumes/[id]` mounts `<CostumeMediaManager>` (Slice 3) and the live Slice 6 upcoming schedule summary card (`N 条待履约`, excluding `completed` and past blocks, `costume-manage-schedule-link` -> `/admin/schedule?costumeId=<id>`). Only the accessory checklist slot remains reserved.
- `costumes.delete-cascade`: Deleting a costume removes DB row and cascades `costume_media`, `external_video_links`, and `schedule_blocks`, cleaning unreferenced media/cover objects from storage.
- `costumes.lookbook-filters`: `/` Lookbook supports URL-synced `q`, `ip`, `size`, `available=soon` (`lookbook-available-soon-toggle`), `lookbook-reset-filters`, stale filter fallback (`暂无上架`), server-side pagination (`12`/page, max `48`), cover (`costume-cover-<slug>`), short-clip badge (`costume-short-clip-badge-<slug>`, text `短展示`), and availability badge (`costume-availability-badge-<slug>`, `近期可约` / `近期有档期`).
- `costumes.detail-and-isolation`: `draft` / `archived` return `404` across `/costumes/[slug]` and `/api/public/costumes/[slug]`, and are excluded from `filterOptions`. Live sections: `<CostumeMediaShowcase>` (`costume-media-slot`), `<CostumeExternalLinks>`, `<PublicAvailabilityCalendar>`, and Contact Drawer `copy-costume-button`. Only `costume-checklist-slot` remains a placeholder.

## Driving it with Playwright

Preconditions: migrations `0000`–`0004` applied (`launch` + `doctor` passing).

- Run `tests/e2e/slice2-costumes.spec.ts` on `mobile-390x844` and `desktop-1280x800` (allowlisting only expected `404` draft and `409` race responses).
- Pair with `tests/e2e/slice3-media.spec.ts` (cover + `短展示` badge) and `tests/e2e/slice6-schedule.spec.ts` (`available=soon` toggle + `costume-availability-badge-*`).
- For `costume-manage-schedule-link`, open `/admin/costumes/<id>` on a costume with an active future block and verify the link navigates to `/admin/schedule?costumeId=<id>`.

## Gotchas

- `AdminCostumeForm.tsx` keeps `aria-label="后续扩展模块预留区"` on the parent section containing the live Slice 6 schedule card and placeholder checklist card.
