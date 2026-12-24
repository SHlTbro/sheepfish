# Domain Glossary (Ubiquitous Language)

All modules, database tables, API contracts, GitHub Issues, and tests in `sheepfish` MUST use the canonical terms below. Avoid the listed synonyms.

| Canonical Term (EN) | 中文标准术语 | Definition | Avoid |
| --- | --- | --- | --- |
| **Wardrobe** | 个人次元衣橱 | The public-facing showcase site for the owner's cosplay rental collection. | shop, mall, store, marketplace |
| **Costume** | 服装套组 | A single curated cosplay outfit available for rent (fixed size + pricing summary + freeform notes + media + accessory checklist + optional overrides). | product, SKU, item, listing |
| **Media Asset** | 展示媒体 | An owner-uploaded file stored in Object Storage (`gallery_photo` 实拍/细节图 as WebP, or `short_clip` 5–10s try-on preview as MP4/WebP/GIF). | attachment, raw video |
| **External Video Link** | 站外视频外链卡 | A card linking to an owner video hosted on Douyin (`douyin`) or Xiaohongshu (`xiaohongshu`) with optional cover image, title, URL, and copyable share token. Never stored as a video file on our server. | embedded video, hosted video |
| **Accessory Checklist Item** | 图文配件清点项 | A per-costume item row (photo + name + quantity + optional compensation/inspection note) used to prevent missing-part and damage disputes. | variant, option, bundle |
| **Schedule Block** | 排期块 | A manually selected inclusive date range `[startDate, endDate]` on a single Costume's calendar. Overlap between persisted blocks of the same Costume is forbidden (`completed` blocks stay reserved until released/deleted). | order, booking invoice, reservation cart |
| **Occupancy Type** | 占用类型 | Whether a Schedule Block is for a customer (`rental` 租客出租) or the owner (`self_use` 自用拍摄/清洗维护). | order type |
| **Rental Status** | 当前出租状态 | Admin-only lifecycle tag on a Schedule Block: `deposit_paid`（已付定金锁档）、`security_paid`（已付押金待发）、`shipped`（已寄出）、`returned_inspecting`（已寄回待验收）、`completed`（已完结）、`issue_pending`（异常待处理）. | payment state, fulfillment status |
| **Public Availability Calendar** | 前台脱敏排期月历 | Public read-only projection of a Costume's Schedule Blocks exposing ONLY occupied date ranges (`occupied` vs `available`). Never contains renter identity, internal status, or admin notes. | public schedule list |
| **Rule Section** | 租衣规则卡片 | A structured global rule card editable in `/admin` (deposit, security deposit, cleaning deduction, damage compensation, hygiene commitment, mandatory unboxing video). | terms blob, FAQ |
| **Packing Step** | 返还打包步骤 | A structured global packing instruction card with step photos and optional Douyin/Xiaohongshu External Video Links, plus a pre-return self-check item. | shipping policy |
| **Costume Override** | 单套专属补充 | Optional per-costume extra rules or special packing notes/video links shown alongside global rules for heavy, custom, or fragile Costumes. | custom policy |
| **Owner Profile** | 博主名片与联系方式 | Editable site header profile: display name, avatar, Douyin handle, announcement banner, QQ/WeChat IDs & QR codes, and default watermark text. | tenant, merchant |
| **Object Storage Adapter** | S3 兼容存储层 | Unified media storage interface switching via env vars between local disk / MinIO (dev & test) and Alibaba Cloud OSS / Tencent Cloud COS + CDN (production). | hardcoded OSS client |
