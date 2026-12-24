# Architecture (Living Document)

> Update in-place in the same PR whenever module boundaries, schemas, or deployment contracts change. Never create versioned copies (e.g. `architecture-v2.md`).

## 1. System Topology (100-Costume China Private-Domain Target)

```text
Mobile Browser (Douyin / WeChat / QQ WebView) & Desktop Admin
                         │ HTTPS (Personal ICP Domain)
                         ▼
             Caddy (Auto HTTPS Reverse Proxy)
                         │
                         ▼
       Next.js App Router (SSR Public + /admin + API)
           ├──► PostgreSQL 16 (Drizzle ORM, tuned for 2C2G)
           └──► Object Storage Adapter (S3-compatible)
                  ├── Dev / CI: Local disk or MinIO
                  └── Prod: Alibaba Cloud OSS / Tencent Cloud COS + CDN
```

- **Target server**: Domestic China lightweight server (2C2G) running Docker Compose (`caddy` + `app` + `postgres`).
- **Bandwidth decoupling**: All `Media Asset` reads (compressed WebP photos and 5–10s `short_clip` previews) serve from OSS/COS CDN in production so traffic spikes from viral Douyin videos never saturate the 2C2G host.
- **Zero long-video hosting**: Full Douyin try-on showcases and return packing walkthrough videos are strictly `External Video Link` cards pointing to Douyin or Xiaohongshu.

## 2. Module Boundaries

1. **Public Wardrobe Surface (`/`, `/costumes/[slug]`, `/rules`, `/packing`)**
   - Mobile-first Lookbook UI (`390x844` baseline), server-side pagination + URL-synced filters (`q` keyword over character/IP/title, `ip` series, `size` label, `page`) built for 100+ Costumes (`GET /api/public/costumes`, `GET /api/public/costumes/[slug]`).
   - `/costumes/[slug]` renders pricing summary cards (base rent / deposit / security deposit), multiline freeform notes, live Slice 3 `CostumeMediaShowcase` + `CostumeExternalLinks` sections, live Slice 6 `PublicAvailabilityCalendar`, and a clean reserved slot for Slice 4 accessory checklist; returns real HTTP `404` for missing, `draft`, or `archived` slugs.
   - Always-accessible floating Owner Contact drawer (QQ/WeChat QR code long-press + one-click copy ID + optional one-click copy current Costume name via `ContactContext` on detail pages). No forced pre-contact gate.
2. **Admin Workbench (`/admin/**`)**
   - Single-owner credential auth (Node `crypto.scrypt` salted hash + timing-safe verify + DB-backed revocable session tokens in `HttpOnly`, `SameSite=Lax`, auto-HTTPS `Secure` cookies + `FOR UPDATE`-serialized password rotation revoking all prior sessions).
   - Defense-in-depth route protection: every protected page (`/admin`, `/admin/costumes`, `/admin/costumes/new`, `/admin/costumes/[id]`, `/admin/schedule`, `/admin/rules`, `/admin/packing`, `/admin/security`, and catch-all `/admin/[...slug]`), layout, and API route verifies the DB-backed session directly on the server (blocking unauthenticated visits, unknown subpaths, partial RSC requests, and revoked-session soft navigation without reverse-proxy host drift).
   - Deeply responsive for both mobile phone (`390x844` 6-tab bottom nav + header logout) and desktop (`1280x800` sidebar), with in-app confirmation modals (zero `window.confirm`).
3. **Domain & Persistence Layer (`src/domain/`, `src/db/`, `src/storage/`)**
   - Deep modules hiding Drizzle/PostgreSQL queries behind explicit domain services (`auth`, `profile`, `costume`, `media`, `costume-media`, `health`, `rules`, `schedule`).
   - Slice 1 & Slice 2 tables: `admin_users`, `admin_sessions`, singleton `owner_profile` (`CHECK (id = 1)`), and `costumes` (unique `slug`, non-negative integer price checks, `publish_status` check in `draft`/`published`/`archived`, and composite/filter indexes). Local dev/test `Object Storage Adapter` serves uploaded WebP files via `GET /api/media/[...key]` with path-traversal guards and `X-Content-Type-Options: nosniff`; production switches to `S3StorageAdapter` (OSS/COS + CDN) via env vars.
   - Slice 5 tables: `app_seed_flags`, `rule_sections` (with category `CHECK` constraint), and `packing_steps` (typed JSONB `photos` and `video_links`). Idempotent seed (`rules_packing_v1` in `app_seed_flags`) populates 7 default `Rule Section` cards and 5 `Packing Step` cards once without overwriting admin edits or re-inserting disabled/deleted cards. Admin routes `/api/admin/rules`, `/api/admin/rules/[id]`, `/api/admin/packing`, `/api/admin/packing/[id]`, and `/api/admin/packing/image` (`POST`/`DELETE`) validate URLs/folders and clean up unreferenced step & cover object keys on draft cancel/update/delete; public routes `/api/public/rules` and `/api/public/packing` return published-only sanitized projections without internal `*ObjectKey` fields.
   - Slice 3 tables: `costume_media` (`gallery_photo` | `short_clip`, partial unique index enforcing at most one `short_clip` per costume, `size_bytes > 0` check) and `external_video_links` (`costume_showcase` | `costume_packing` | `global_packing` scope + `douyin` | `xiaohongshu` platform checks). Admin routes under `/api/admin/costumes/[id]/media` and `/api/admin/costumes/[id]/links` (plus `/links/cover`) validate MIME signatures, enforce `≤ 15 MB` for `short_clip`, apply optional server-side SVG/sharp watermark using custom text or owner profile default, and delete orphan object keys on replacement/deletion. Public DTOs strip `objectKey` and `coverObjectKey`.
   - **Double-Booking Invariant (Slice 6)**: `schedule_blocks` stores inclusive calendar dates via Drizzle `date(..., { mode: "string" })` (`YYYY-MM-DD`, evaluated in `Asia/Shanghai` via `src/lib/calendar-date.ts` with zero UTC `-1 day` drift). Migration `0004_slice6_schedule.sql` enables `btree_gist` (`CREATE EXTENSION IF NOT EXISTS btree_gist;`) and enforces `CHECK (start_date <= end_date)` plus `EXCLUDE USING gist (costume_id WITH =, daterange(start_date, end_date, '[]') WITH &&)` across all persisted `schedule_blocks` ranges (including touching single-day endpoints; `completed` blocks stay reserved until deleted). Domain service `src/domain/schedule.ts` validates overlaps (excluding self on edit) and maps PostgreSQL `23P01` to HTTP `409 Conflict`. Protected admin routes live at `/admin/schedule`, `/api/admin/schedule`, and `/api/admin/schedule/[id]`; public `GET /api/public/costumes/[slug]/schedule` returns only `{ startDate, endDate }` spans for `published` costumes (`404` for draft/archived). `/` Lookbook `available=soon` queries `[today, today + 6]` (`Asia/Shanghai`).

## 3. Public vs Admin Data Isolation Boundary

| Entity | Public Wardrobe & Public API | Admin Workbench (`/admin`) |
| --- | --- | --- |
| `Costume` | Only `published` costumes via explicit `PublicCostumeSummary` / `PublicCostumeDetail` DTOs and `published`-only `filterOptions` (`ipSeriesList`, `sizeLabels`); `draft` / `archived` return `404` | All costumes (`AdminCostume`) including `draft` / `archived`, internal `id`, `publishStatus`, and status counts |
| `Schedule Block` | **Sanitized projection only**: `{ startDate, endDate }` (`Public Availability Calendar`) | Full record: `occupancyType`, `renterLabel`, `rentalStatus`, `notes`, timestamps |
| `Owner Profile` | Display info, announcement, QQ/WeChat IDs & QR URLs, Douyin handle | Editable fields + watermark config (never exposes password hash or session tokens) |
| `Rule Section` & `Packing Step` | Only `isPublished = true` cards; strips internal `objectKey` / `coverObjectKey`; external video URLs strictly `http(s)` | Full list including unpublished drafts, sort ordering, object keys for cleanup |
| Secrets / Env | **Forbidden** in client bundles and public responses | Server-only (`DATABASE_URL`, `ADMIN_BOOTSTRAP_PASSWORD`, `S3_*`) |

## 4. Media & Watermark Pipeline

- **Images (`gallery_photo`, checklist photos, covers, step photos, QR codes)**: Validated MIME/size on server → resized & converted to WebP → optional server-side diagonal/corner watermark using per-upload override, Owner's `defaultWatermarkText`, or Douyin handle fallback → uploaded via `Object Storage Adapter`.
- **Short Try-On Clips (`short_clip`)**: Accepted formats MP4 (H.264) / animated WebP / GIF, hard size cap `≤ 15 MB`, uploaded via `Object Storage Adapter` and rendered with muted loop autoplay + poster fallback for WeChat/Douyin mobile WebViews. Local `GET /api/media/[...key]` serves MP4/media with `Accept-Ranges: bytes`, streamed HTTP `206 Partial Content` single-range responses (without buffering whole files), traversal guards, and `X-Content-Type-Options: nosniff`.

## 5. Deployment & CI/CD

- Multi-stage Next.js `standalone` Dockerfile + `docker-compose.yml` (`caddy`, `app`, `postgres`) + automated PostgreSQL daily dump script (`pg_dump`).
- GitHub Actions CI runs `node scripts/check_project.mjs`, typecheck, lint, unit/integration tests against real PostgreSQL, Playwright E2E probe, and Docker image build validation.
