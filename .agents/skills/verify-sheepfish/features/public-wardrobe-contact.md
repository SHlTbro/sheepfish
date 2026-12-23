# Public Wardrobe & Floating Contact

Public mobile-first Lookbook homepage, honest empty state, reserved rule/packing links, strict public data sanitization, and always-accessible floating QQ/WeChat contact drawer.

## Sub-features

- `public.hero`: Displays Owner Profile displayName, Douyin handle, avatar image, announcement banner (hidden when blank), and quick links to `/rules` and `/packing`.
- `public.responsive`: Zero horizontal overflow (`scrollWidth <= innerWidth`) on `390x844` mobile and `1280x800` desktop, with zero console errors.
- `public.contact-drawer`: Floating `联系租衣` button opens without any forced gate, renders loaded QQ/WeChat QR images, and shows real inline feedback when copying QQ/WeChat IDs.
- `public.sanitization`: Public HTML and `GET /api/public/profile` never expose `defaultWatermarkText`, internal `*ObjectKey` fields, or admin credentials.

## How to get to it (user POV)

- Open `/` in an anonymous browser context (no login required), then click `[data-testid="floating-contact-button"]` or navigate to `/rules` and `/packing`.

## Driving it with Playwright

Preconditions: Owner Profile updated with real avatar, QQ/WeChat IDs, QR images, and a recognizable `defaultWatermarkText` sentinel; fresh anonymous browser context.

- Open `/` -> assert `[data-testid="owner-display-name"]`, `[data-testid="owner-announcement"]`, `[data-testid="wardrobe-empty-state"]`, `[data-testid="owner-avatar"]` (`naturalWidth > 0`), and `scrollWidth - innerWidth <= 1`.
- Verify sanitization -> check `page.content()` and `GET /api/public/profile` body do not contain `defaultWatermarkText` sentinel or `ObjectKey`.
- Open floating contact drawer -> click `[data-testid="floating-contact-button"]` -> assert `[data-testid="contact-drawer"]` visible, `[data-testid="contact-wechat-qr"]` and `[data-testid="contact-qq-qr"]` loaded, and click `[data-testid="copy-wechat-button"]` + `[data-testid="copy-qq-button"]` -> `copy-feedback-*` status visible.
- Open `/rules` and `/packing` -> assert Chinese placeholder headings render with `200` status.

## Gotchas

- Headless browsers without clipboard permission may trigger the clipboard fallback message (`当前浏览器不支持自动复制...`); assert visibility of `[data-testid="copy-feedback-*"]` rather than assuming native clipboard grant.
