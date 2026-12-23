# Admin Authentication

Single-owner admin login, unauthenticated route protection, password rotation that immediately revokes all prior sessions, and logout.

## Sub-features

- `auth.guard`: Unauthenticated visits to `/admin` redirect to `/admin/login`; unauthenticated `/api/admin/**` calls return `401`.
- `auth.login`: Valid credentials issue an `HttpOnly` `SameSite=Lax` cookie and enter `/admin`; invalid credentials display inline Chinese error with no redirect.
- `auth.password-rotate`: Changing password at `/admin/security` revokes all previously issued sessions immediately while rotating the active session.
- `auth.logout`: Logging out revokes the active session and returns to `/admin/login`.

## How to get to it (user POV)

- Public homepage footer link `博主登录` (`/admin`) or direct navigation to `/admin/login`.
- Inside `/admin`, navigation item `账号安全` (`/admin/security`) and logout button (`退出登录` on desktop, `退出` on mobile bottom nav).

## Driving it with Playwright

Preconditions: Fresh `sheepfish_test` DB with bootstrap admin (`admin` / `sheepfish-e2e-pass1`) and `doctor` passing.

- Visit `/admin` unauthenticated -> `page.goto("/admin")` -> lands on `/admin/login`.
- Submit invalid password -> fill `管理员账号` & `密码`, click `[data-testid="login-submit"]` -> `[data-testid="login-error"]` shows `账号或密码错误`.
- Submit valid password -> fill valid credentials, click `[data-testid="login-submit"]` -> lands on `/admin`.
- Rotate password with second session open -> in Session B log into `/admin`; in Session A open `/admin/security`, fill `当前密码`, `新密码（至少 8 位）`, `确认新密码`, click `[data-testid="password-submit"]` -> `[data-testid="password-success"]` visible; Session B `GET /api/admin/profile` returns `401` and reload redirects to `/admin/login`.
- Logout & re-login -> click `[data-testid="admin-logout-mobile"]` or `[data-testid="admin-logout-desktop"]`, then log in with the new password -> lands on `/admin`.

## Gotchas

- Playwright runs both `mobile-390x844` and `desktop-1280x800` sequentially; the test harness must reset `sheepfish_test` before each test so password rotation in the mobile run does not break login in the desktop run.
