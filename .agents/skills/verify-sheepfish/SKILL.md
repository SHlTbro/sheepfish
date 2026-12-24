---
name: verify-sheepfish
description: "Verify the running Sheepfish cosplay rental web app (Next.js + PostgreSQL + local/S3 storage) on real mobile (390x844) and desktop (1280x800) browsers. Use before merging any vertical-slice PR or whenever proving UI, auth, upload, or persistence behavior."
---

# Verify Sheepfish

Scripted real-browser verification for Sheepfish against a live Next.js production build, a live PostgreSQL 16 test database (`sheepfish_test`), and a disposable local storage directory.

## Surface & Isolation

- **Primary surface:** Web UI in real Chromium at mobile portrait (`390x844`, touch) and desktop (`1280x800`), plus HTTP route checks (`/api/health`, `/api/public/profile`, `/api/admin/**`).
- **Isolation:** Each verification run binds its own port (`VERIFY_PORT`, default `3110`), its own disposable storage directory (`/tmp/sheepfish-verify-$RUN_ID/uploads`), and writes PID/state metadata to `/tmp/sheepfish-verify-$RUN_ID/state.json`. Do not run two verification sessions concurrently against the same `sheepfish_test` database; serialize runs or override `DATABASE_URL` to a dedicated test DB.

## Launch

Ensure PostgreSQL 16 is running (`docker compose -f docker-compose.dev.yml up -d --wait`) and `.next` is built (`npm run build`), then launch an isolated verification instance:

```bash
node .agents/skills/verify-sheepfish/scripts/verify-sheepfish.mjs launch --run-id slice1
```

Launch starts `npx next start -p <port> -H 127.0.0.1` against `DATABASE_URL` (default `sheepfish_test`; override via `DATABASE_URL=...` env var, not `--db-url`) with a disposable `LOCAL_STORAGE_DIR`, triggers idempotent Drizzle migrations (`0000`–`0004` incl. `btree_gist`) and bootstrap admin/profile seeding via first request, waits until `GET /api/health` returns `200 { status: "ok", database: "connected" }` AND `GET /` returns `200`, and records PID, port, URL, DB, and storage path in `/tmp/sheepfish-verify-<run-id>/state.json` (each E2E test resets the DB in its own setup). The `"next start" does not work with "output: standalone"` warning is expected in local verification.

## Doctor

Run before driving any feature or whenever a run looks off:

```bash
node .agents/skills/verify-sheepfish/scripts/verify-sheepfish.mjs doctor --run-id slice1
```

Checks:
1. Recorded PID in `state.json` is alive and matches our launched Next.js process.
2. `GET /api/health` returns `200` with `database: "connected"`.
3. `GET /api/public/profile`, `/api/public/costumes`, `/api/public/rules`, and `/api/public/packing` return `200` with zero leaked `defaultWatermarkText` / `objectKey` / `coverObjectKey`.
4. `GET /api/public/costumes/nonexistent-doctor/schedule?month=%20` returns `400`.
5. Unauthenticated `GET` to `/api/admin/profile`, `/api/admin/costumes`, `/api/admin/costumes/1/media`, `/api/admin/costumes/1/links`, `/api/admin/rules`, `/api/admin/packing`, and `/api/admin/schedule` all return `401`.

## Drive

Read the maintained feature map at [features/README.md](./features/README.md) before driving.

Run the full Playwright real-browser suite against the running instance (mobile `390x844` + desktop `1280x800`), or target one mapped feature spec:

```bash
node .agents/skills/verify-sheepfish/scripts/verify-sheepfish.mjs drive --run-id slice1
```

To drive a single feature spec or capture proof screenshots to a named evidence directory that survives cleanup:

```bash
node .agents/skills/verify-sheepfish/scripts/verify-sheepfish.mjs drive \
  --run-id slice1 \
  --spec tests/e2e/slice1-foundation.spec.ts \
  --evidence-dir /tmp/sheepfish-evidence-slice1
```

## Evidence

- Evidence directory defaults to `/tmp/sheepfish-evidence-<run-id>/` (outside `/tmp/sheepfish-verify-<run-id>/` so cleanup never deletes proof).
- Required proof for every vertical slice:
  1. Exact `doctor` and `drive` stdout/exit code (`summary.json` + command output).
  2. Mobile (`390x844`) and desktop (`1280x800`) screenshots (`mobile-public.png`, `mobile-contact.png`, `desktop-admin.png`) captured from the live instance.
  3. Hard-reload persistence proof and anonymous-context sanitization proof (no `MOCK_DATA`, no leaked `defaultWatermarkText` / private fields).
- Never commit proof artifacts into git; paste concise command and result summaries into the GitHub Issue/PR comment.

## Cleanup

Tear down ONLY the PID and disposable upload directory created by the matching `--run-id` (never kill by process name, and never remove `--evidence-dir`):

```bash
node .agents/skills/verify-sheepfish/scripts/verify-sheepfish.mjs cleanup --run-id slice1
```

## Helpers

- [scripts/verify-sheepfish.mjs](./scripts/verify-sheepfish.mjs): Executable Node 22 helper implementing `launch`, `doctor`, `drive`, and `cleanup`.
- [features/README.md](./features/README.md): Maintained user-facing feature map (update via `/maintain-verification-skill` on every subsequent slice).
