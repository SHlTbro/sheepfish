# Sheepfish verification map

This directory is the maintained verification map for Sheepfish user-facing behavior. Read this index before driving the app, then follow the matching feature file.

## Baseline preconditions

- Start PostgreSQL 16 (`docker compose -f docker-compose.dev.yml up -d --wait`) with `sheepfish_test` database present.
- Build the production bundle (`npm run build`).
- Launch an isolated verification server with `node .agents/skills/verify-sheepfish/scripts/verify-sheepfish.mjs launch --run-id <id>`.
- Run `doctor` and require `health=200`, `publicProfile=sanitized`, and `adminGuard=401`.
- Drive on both `mobile-390x844` and `desktop-1280x800` Playwright projects.

## Driving conventions

- Prefer ARIA labels, roles, and explicit `data-testid` handles over CSS selectors or coordinates.
- Verify every mutating flow with a full page reload and a fresh anonymous browser context check.
- Never delete `--evidence-dir` during cleanup.

## Proof and skip reporting

- Capture command stdout, exit code, and reload/sanitization assertions in `/tmp/sheepfish-evidence-<run-id>/drive-summary.json`.
- Report any unreachable path with the attempted command and unmet precondition.

## Features

- [Admin Authentication](./admin-auth.md) covers `/admin` redirect guard, login error handling, password rotation with old-session revocation, and logout.
- [Owner Profile Management](./owner-profile.md) covers editing text profile fields, uploading real WebP avatar/QR images, rejecting spoofed files, and reload persistence.
- [Public Wardrobe & Floating Contact](./public-wardrobe-contact.md) covers mobile/desktop Lookbook homepage rendering, zero-gate QQ/WeChat floating contact drawer, clipboard copy feedback, reserved nav links, and strict public sanitization.
- [Costumes Wardrobe & Lookbook](./costumes-wardrobe.md) covers `/admin/costumes` CRUD, slug conflict 409, draft/archived 404 isolation, 100-costume Lookbook search/IP/size filtering & pagination, detail contact quick-copy, and in-app delete confirmation modal.
- [Rental Rules & Return Packing Guide](./rules-and-packing.md) covers idempotent default pitfall templates, `/admin/rules` & `/admin/packing` structured editors, WebP step photos, photo lightbox, interactive pre-return self-check checklist, Douyin/Xiaohongshu external video link cards, and in-app delete confirmation with storage cleanup.
- [Costume Media Pipeline, Watermark & External Video Links](./costume-media-links.md) covers WebP gallery uploads with optional anti-theft watermark, ≤ 15 MB `short_clip` MP4/WebP/GIF with HTTP Range `206`, `costume_showcase` Douyin/Xiaohongshu cards with token copy, negative validation, and storage-backed delete cleanup.
- [Schedule Workbench & Sanitized Public Availability Calendar](./schedule-calendar.md) covers `/admin/schedule` CRUD & filtering, `btree_gist` anti-overlap `409` guards, `Asia/Shanghai` calendar-date handling, strict `{ startDate, endDate }` public sanitization, Lookbook `近期可约` filtering, and confirmed delete recovery.
