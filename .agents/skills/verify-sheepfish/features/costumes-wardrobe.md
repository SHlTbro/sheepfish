# Costumes Wardrobe & Lookbook

Admin lifecycle management of `Costume` records (`/admin/costumes`, `/admin/costumes/new`, `/admin/costumes/[id]`) and public 100-costume Lookbook showcase (`/` and `/costumes/[slug]`) with search, IP/size filtering, URL query sync, pagination, draft/archived 404 isolation, and floating contact costume quick-copy.

## Sub-features

- `costumes.admin-auth-guard`: Unauthenticated visits to `/admin/costumes` or `/admin/costumes/new` redirect to `/admin/login`; all `/api/admin/costumes*` endpoints return `401`.
- `costumes.create-and-slug-conflict`: Creating a `Costume` persists to PostgreSQL; duplicate `slug` returns `409` with inline Chinese error `[data-testid="error-slug"]`.
- `costumes.draft-isolation`: `draft` and `archived` costumes never appear on `/`, `/api/public/costumes` (including `filterOptions`), and return real HTTP `404` on `/costumes/[slug]`.
- `costumes.publish-edit-persist`: Publishing and updating pricing, sort order, and multiline `descriptionNotes` persists across hard reload on `/admin/costumes`.
- `costumes.lookbook-filter-and-reset`: Anonymous users filter `/` by keyword, IP, and size with URL query sync (`q`, `ip`, `size`, `page`), see honest empty search state `[data-testid="wardrobe-empty-search"]` when unmatched, and restore the list via `[data-testid="lookbook-empty-reset"]`.
- `costumes.detail-and-contact-copy`: `/costumes/[slug]` renders pricing cards, multiline notes, reserved slice slots, and enables `[data-testid="copy-costume-button"]` inside the floating Contact Drawer.
- `costumes.in-app-delete-modal`: Deleting a costume opens `[data-testid="delete-costume-modal"]` showing the costume title; canceling keeps it, confirming removes it permanently across reload on both admin and public surfaces.

## How to get to it (user POV)

- Admin: Log in at `/admin/login`, then click `服装衣橱` in the sidebar (desktop) or bottom nav (mobile) to reach `/admin/costumes`.
- Public: Visit `/` directly, filter/search, and click any costume card to open `/costumes/[slug]`.

## Driving it with Playwright

Preconditions: Fresh DB migration applied (`0001_slice2_costumes.sql`), `npm run build` completed, and `verify-sheepfish.mjs doctor` passing.

- Run `tests/e2e/slice2-costumes.spec.ts` on both `mobile-390x844` and `desktop-1280x800` projects.
- Confirm zero horizontal overflow (`document.documentElement.scrollWidth <= window.innerWidth + 1`) on `/admin/costumes`, `/`, and `/costumes/[slug]`.
- Confirm zero unexpected `pageerror`, `console.error`, or HTTP `>= 400` responses.

## Gotchas

- Never use `window.confirm`; all deletion confirmations must drive `[data-testid="delete-costume-modal"]`.
- When 0 `published` costumes exist, `/` renders `[data-testid="wardrobe-empty-state"]`; when `published` costumes exist but filters match 0, `/` renders `[data-testid="wardrobe-empty-search"]` with a reset button.
