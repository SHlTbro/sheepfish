# Schedule Workbench & Sanitized Public Availability Calendar

Admin cross-wardrobe schedule management (`/admin/schedule`), PostgreSQL `btree_gist` anti-overlap constraint, sanitized public availability calendar (`/costumes/[slug]`), and Lookbook "近期可约" filter (`/`).

## Sub-features

- `schedule.admin-crud`: Authenticated admin creates, edits, filters (by costume, month, occupancyType, 6 `rentalStatus` tabs), and deletes `schedule_blocks` via in-app `ConfirmModal`.
- `schedule.overlap-guard`: Overlapping inclusive date ranges (including single-day endpoint touch like `05-03` vs `05-03`) return `409 Conflict` from both domain validation and PostgreSQL `EXCLUDE USING gist`, while self-edits exclude self and different costumes do not collide.
- `schedule.calendar-date-invariant`: Calendar dates are stored as PostgreSQL `date` strings (`YYYY-MM-DD`) and evaluated in `Asia/Shanghai` with zero UTC `-1 day` drift.
- `schedule.public-sanitized`: `/costumes/[slug]` and `GET /api/public/costumes/[slug]/schedule` return only `{ startDate, endDate }` spans; zero `renterLabel`, `occupancyType`, `rentalStatus`, or `notes` leak into HTML, RSC payloads, or JSON.
- `schedule.available-soon-sync`: `/` Lookbook `lookbook-available-soon-toggle` excludes costumes occupied during `[today, today + 6]` (`Asia/Shanghai`).

## How to get to it (user POV)

- Anonymous: `/` (toggle `近期可约`) -> `/costumes/[slug]` (scroll to `公开档期月历`, switch months).
- Admin: `/admin/login` -> `/admin/schedule` (`排期日历` in desktop sidebar or 6-tab mobile bottom nav).

## Driving it with Playwright

Preconditions: `launch` and `doctor` passing against the dedicated test database with `btree_gist` installed.

- Run `tests/e2e/slice6-schedule.spec.ts` on both `mobile-390x844` and `desktop-1280x800`:
  - Unauthenticated `/admin/schedule` redirects to `/admin/login`.
  - Admin creates `2026-05-01`..`2026-05-03` rental block with sentinel renter/notes, hard reloads `/admin/schedule` (defaults to all months), and verifies persistence.
  - Admin attempts overlapping `2026-05-03`..`2026-05-05` on same costume, verifies inline Chinese `排期冲突` error and count unchanged.
  - Admin updates status to `shipped`, appends tracking note, filters `shipped` tab, reloads and confirms persistence.
  - Admin books `nahida-occupied-e2e` across `[today, today + 6]` (`Asia/Shanghai`).
  - Fresh anonymous context verifies `/` `lookbook-available-soon-toggle` hides `nahida-occupied-e2e` and keeps `furina-schedule-e2e`, navigates to `/costumes/furina-schedule-e2e`, selects `2026-05`, checks `05-01..03` occupied and `05-04..05` available, asserts zero forbidden sentinel strings/keys in DOM/SSR/API, and checks zero overflow on `390x844`.
  - Admin cancels then confirms delete in `[data-testid="confirm-modal"]`, anonymous reload confirms `05-01..03` restored to `available`.

## Gotchas

- Always run migrations from an empty DB after rebasing so `0004_slice6_schedule.sql` (`CREATE EXTENSION IF NOT EXISTS btree_gist;`) executes cleanly.
- `/admin/schedule` defaults to showing all months (`month=""`); `schedule-clear-month` only renders when a month filter is active.
