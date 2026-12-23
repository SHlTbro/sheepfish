# ADR-0001: 100-Costume China Private-Domain Stack & Media Boundaries

- **Date**: 2026-12-23
- **Status**: Accepted

## Context

Sheepfish serves a Douyin cosplay creator renting 10–100 personal curated Costumes to private-domain fans clicking links from Douyin, QQ, and WeChat mobile WebViews in mainland China. The site must open fast without domestic blocking, run economically on a 2C2G China lightweight server, prevent schedule double-booking, and avoid saturating host bandwidth with long videos.

## Decisions

1. **Full-stack runtime**: Next.js (App Router + TypeScript) + Tailwind CSS + Drizzle ORM + PostgreSQL 16 packaged via Docker Compose with Caddy auto-HTTPS.
   - Chosen over SQLite so CI/local/production share identical relational semantics, native `btree_gist` exclusion constraints enforce non-overlapping Schedule Blocks at the database level, and growth to 100+ Costumes needs zero database migration.
2. **Media hosting boundary**:
   - **No long-video hosting on server**: Full Douyin showcase videos and express-box packing tutorial videos are stored strictly as `External Video Link` cards pointing to Douyin or Xiaohongshu.
   - **Object Storage Adapter (S3-compatible)**: Compressed WebP photos (with optional Douyin-handle watermark) and short 5–10s try-on clips (`<= 15 MB` MP4/WebP/GIF) are stored behind an S3-compatible interface (local/MinIO in dev & CI, Alibaba Cloud OSS or Tencent Cloud COS + CDN in production) to keep host bandwidth decoupled.
3. **Lightweight schedule workbench over full order ledger**:
   - Manual inclusive date-range `Schedule Block` management per Costume with admin-only `occupancyType`, `renterLabel`, `rentalStatus`, and `notes`, projected as a strictly sanitized `Public Availability Calendar` (`available` vs `occupied` only).
4. **Zero-friction private-domain conversion**:
   - No forced pre-contact checklist gate; pricing, rules, packing guides, and floating QQ/WeChat contact details remain directly accessible.

## Consequences

- Production launch requires a personal ICP-filed domain on a domestic server plus an OSS/COS bucket with CDN configured via environment variables.
- All public routes and APIs must enforce explicit DTO projections so admin-only Schedule Block fields can never leak.
