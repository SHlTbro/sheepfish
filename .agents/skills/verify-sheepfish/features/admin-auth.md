# Admin Authentication

Single-owner credential auth guarding all 9 `/admin/(protected)/**` pages (redirecting unauthenticated visits to `/admin/login`) and all `/api/admin/**` write/read APIs (`401`).

## Sub-features

- `auth.redirect-guard`: Unauthenticated visits to `/admin`, `/admin/costumes`, `/admin/costumes/new`, `/admin/costumes/[id]`, `/admin/schedule`, `/admin/rules`, `/admin/packing`, `/admin/security`, and catch-all `/admin/[...slug]` redirect to `/admin/login`; protected API routes return `401`.
- `auth.login-error`: Submitting invalid credentials at `/admin/login` displays `[data-testid="login-error"]` (`账号或密码错误`) without leaking whether the username exists.
- `auth.login-success`: Submitting valid credentials sets an `HttpOnly`, `SameSite=Lax`, auto-HTTPS `Secure` cookie (`sheepfish_admin_session`) and routes to `/admin` with **6** navigation tabs (`名片与联系`, `服装衣橱`, `排期日历`, `租衣规则`, `返还打包`, `账号安全`; `grid-cols-6` on mobile bottom nav).
- `auth.password-rotation`: Changing the password at `/admin/security` rotates the hash under `FOR UPDATE`, issues a fresh cookie for the active caller, and immediately revokes all prior sessions (other open sessions return `401` and redirect to `/admin/login`).
- `auth.logout`: Clicking logout (`[data-testid="admin-logout-desktop"]` in desktop sidebar, `[data-testid="admin-logout-mobile"]` `退出` in **sticky mobile top header**, not the mobile bottom nav) revokes the DB session and clears the cookie.

## Driving it with Playwright

Preconditions: `launch` and `doctor` passing against the dedicated test DB.

- Run `tests/e2e/slice1-foundation.spec.ts` on both `mobile-390x844` and `desktop-1280x800`:
  - Assert `/admin` and `/admin/schedule` redirect to `/admin/login`.
  - Submit bad password -> `[data-testid="login-error"]`; submit valid credentials -> `/admin` with 6 nav tabs.
  - Open Session B in a second context, rotate password in Session A at `/admin/security`, confirm Session B returns `401` on `/api/admin/profile` and redirects to `/admin/login`.
  - Log out via `admin-logout-mobile` (mobile top header) or `admin-logout-desktop` (desktop sidebar), then re-login with the rotated password.
