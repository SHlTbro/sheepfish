# Testing & Verification Standard (Living Document)

> Update in-place as verification tooling evolves. Fixture-only or mock-only passes NEVER count as done.

## 1. Testing Seams (Highest Possible Seams)

We maintain **two** high-level seams covering all external behavior without coupling tests to internal helpers:

1. **Primary Seam — Real Browser E2E Seam (Playwright)**
   - Runs against the real Next.js server connected to a real PostgreSQL test database and real `Object Storage Adapter` (local/MinIO test bucket).
   - Exercises BOTH **mobile portrait (`390x844`)** and **desktop (`1280x800`)** viewports.
   - Verifies real user journeys end-to-end AND asserts **persistence across full page reload / fresh browser context** (no optimistic fake-success state).
2. **Secondary Seam — Domain & Route Boundary Integration Seam (Vitest)**
   - Exercises domain services and HTTP/Route Handler boundaries against real PostgreSQL (no mocked DB).
   - Covers invariants that are tedious to race in a browser:
     - PostgreSQL `EXCLUDE USING gist` schedule overlap rejection (including concurrent writes);
     - Public projection sanitization (asserting zero leakage of `renterLabel`, `rentalStatus`, `notes`, or `draft` costumes in public endpoints/SSR);
     - Auth session security (unauthenticated `/admin` and mutating API rejections, password hashing/rotation);
     - Image WebP compression, watermark stamping, and `short_clip` size/MIME validation;
     - 100-costume seed pagination, filtering (IP, character, size, availability), and query latency.

## 2. What Makes a Good Test Here

- Tests assert **external observable behavior** (rendered UI, HTTP status & JSON contract, persisted DB state after reload, uploaded asset retrievability).
- Never assert internal React state, CSS class lists, or private Drizzle query shapes.
- **Zero `MOCK_DATA`** in production code or E2E verification runs.

## 3. Mandatory Verification Gates Before Merge

Every vertical-slice PR must pass ALL of:

1. `node scripts/check_project.mjs` (governance, broken links, living-doc index, code redlines)
2. `npm run typecheck` and `npm run lint`
3. `npm run test` (Vitest integration tests against real PostgreSQL)
4. `npm run test:e2e` (Playwright mobile + desktop real-browser probe, including reload persistence)
5. Matt Pocock `/code-review` (Standards + Spec) and `pstack` `/interrogate` (adversarial review proving no swallowed errors, no fake fallback data, no public/admin data leak)

## 4. Project Verification Skill

Once Slice 1 (application skeleton + first vertical slice) lands, run `/create-verification-skill` to generate the project-local live verification skill and keep its feature map updated via `/maintain-verification-skill` on every subsequent slice.
