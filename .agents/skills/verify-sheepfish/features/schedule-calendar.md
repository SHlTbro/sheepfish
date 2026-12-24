# Schedule Workbench & Sanitized Public Availability Calendar

Admin cross-wardrobe schedule management (`/admin/schedule`), PostgreSQL `btree_gist` anti-overlap constraint (`0004_slice6_schedule.sql`), sanitized public availability calendar (`/costumes/[slug]`), Lookbook `近期可约` filter (`/`), and upcoming-schedule summary card on `/admin/costumes/[id]`.

## Sub-features

- `schedule.admin-crud`: Authenticated admin creates, edits, filters (7 status tabs: `all` + 6 `rentalStatus`, costume, month, `occupancyType`), and deletes `schedule_blocks` via `ConfirmModal`. Mobile bottom nav uses 6 tabs (`排期` / `aria-label="排期日历"`).
- `schedule.overlap-guard`: Overlapping inclusive ranges (including single-day endpoint touch) return `409 Conflict` from both domain check and PostgreSQL `EXCLUDE USING gist` (`schedule_blocks_no_overlap`, lives in `drizzle/0004_slice6_schedule.sql`, not Drizzle `schema.ts`). Self-edits exclude self; different costumes do not collide.
- `schedule.completed-retention`: `completed` blocks **stay blocking everywhere** (exclusion constraint, `findOverlappingBlock`, public calendar `已占`, and Lookbook `available=soon`). Only `getUpcomingScheduleSummaryForCostume` on `/admin/costumes/[id]` excludes `completed` from `N 条待履约` (and labels `self_use` as `自用/维护`).
- `schedule.api-validation`: Admin API `GET /api/admin/schedule` returns `400` on invalid non-empty `costumeId`, `month`, `status`, or `occupancyType` (`month=""` means all months `200`). SSR `/admin/schedule` falls back invalid query params to defaults. Public `GET /api/public/costumes/[slug]/schedule` returns `400` for **any** present blank/invalid `month` (e.g., `?month=%20`) and `404` for `draft`/`archived`/missing slugs; only omitting `month` returns all spans.
- `schedule.public-sanitized`: Public calendar/API returns only `{ startDate, endDate }` spans (`YYYY-MM-DD`, `Asia/Shanghai`, zero UTC `-1 day` drift). On fetch/parse failure, `PublicAvailabilityCalendar` clears stale spans and replaces the 7-column day grid with `[data-testid="calendar-error"]` + `重试` (preventing fake `可约` cells).
- `schedule.available-soon-sync`: `/` Lookbook `lookbook-available-soon-toggle` and `GET /api/public/costumes?available=soon` (trimmed) exclude costumes overlapping `[today, today + 6]` (`Asia/Shanghai`).

## Driving it with Playwright

Preconditions: `launch` and `doctor` passing against a freshly migrated DB (`0000`–`0004`, `btree_gist` enabled).

- Run `tests/e2e/slice6-schedule.spec.ts` on both `mobile-390x844` and `desktop-1280x800` (covers auth redirect, create/reload persistence, touching-endpoint `409` `排期冲突`, status update to `shipped` + tab filter, `available=soon` sync, calendar `prev`/`next` buttons + month input, `/` & `/costumes/[slug]` SSR + DOM + API zero-leak assertions incl. `shipped`/`notes`, `ConfirmModal` cancel/confirm delete recovery, and zero `390x844` overflow).
- Additional live probes: `GET /api/admin/schedule?status=bogus` & `?occupancyType=bogus` -> `400`, `GET /api/public/costumes/<slug>/schedule?month=%20` -> `400`, and intercepting month fetch with `500` -> `calendar-error` visible with `calendar-day-*` count `0`.

## Gotchas

- Always run Drizzle migrations from an empty DB (never `drizzle-kit push`) so `btree_gist` and `schedule_blocks_no_overlap` are created.
- `/admin/schedule` defaults to all months (`month=""`); `schedule-clear-month` only renders when a month filter is active.
