# Owner Profile Management

Admin editing of the singleton Owner Profile text fields and WebP-compressed avatar and QQ/WeChat QR code images with real persistence across reloads.

## Sub-features

- `profile.text-edit`: Update displayName, douyinHandle, announcement (or clear it), WeChat ID, QQ number, and admin-only defaultWatermarkText.
- `profile.image-upload`: Upload PNG/JPEG images for `avatar`, `wechatQr`, and `qqQr`, compressed server-side into WebP and stored via `Object Storage Adapter`.
- `profile.invalid-upload`: Reject non-image spoofed payloads with inline Chinese error without corrupting existing uploaded images.
- `profile.reload-persistence`: Hard reload of `/admin` displays persisted field values and loaded WebP images (`naturalWidth > 0`).

## How to get to it (user POV)

- Log in at `/admin/login` and land directly on `/admin` (`名片与联系`).

## Driving it with Playwright

Preconditions: Authenticated admin session on `/admin` and `doctor` passing.

- Edit text fields -> fill `博主展示昵称`, `抖音账号`, `首页置顶公告`, `微信号`, `QQ 号`, `默认防盗水印文案`, click `[data-testid="profile-save-button"]` -> `[data-testid="profile-save-success"]` visible.
- Upload images -> `setInputFiles` real PNG buffers on `[data-testid="upload-avatar"]`, `[data-testid="upload-wechatQr"]`, `[data-testid="upload-qqQr"]` -> matching `success-*` status and `preview-*` image elements become visible.
- Upload spoofed text payload -> `setInputFiles` script text on `[data-testid="upload-qqQr"]` -> `[data-testid="error-qqQr"]` shows format error while `[data-testid="preview-qqQr"]` stays intact.
- Reload -> `page.reload()` -> field values match saved inputs and `[data-testid="preview-avatar"]` has `complete && naturalWidth > 0`.

## Gotchas

- Never use synthetic mock URLs; upload real generated PNG buffers so Sharp WebP conversion and `/api/media/[...key]` serving are exercised end to end.
