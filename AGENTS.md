# Sheepfish — Agent 协作唯一入口

## 核心架构边界

- **形态**：个人 Cos 服私域出租展示与排期工作台（面向 10–100 套，抖音/QQ/微信手机竖屏优先）。
- **栈与分层**：Next.js App Router (TypeScript) + Tailwind CSS + Drizzle ORM + PostgreSQL + S3 兼容存储层（开发本地/MinIO，生产阿里云 OSS / 腾讯云 COS + CDN）；Docker Compose（Caddy 自动 HTTPS）部署国内 2C2G 轻量服。
- **边界隔离**：前台展示与排期月历严格公开脱敏；`/admin` 单管理员鉴权管理衣橱、配件清点表、规则/打包教程与排期块；长视频（抖音作品/打包讲解）仅做站外外链卡，站内仅存压缩图与 5–10s 上身短展示。

## 常用命令

- 治理与防腐蚀检查：`node scripts/check_project.mjs`
- 开发数据库启动：`docker compose -f docker-compose.dev.yml up -d --wait`
- 类型/规范/构建：`npm run typecheck` / `npm run lint` / `npm run build`
- 真库集成与双端 E2E：`npm run test` / `npm run test:e2e`
- 项目活体探针：`node .agents/skills/verify-sheepfish/scripts/verify-sheepfish.mjs <launch|doctor|drive|cleanup> --run-id <id>`

## 不可违背红线

1. **唯一真相源**：Spec 与垂直切片工单只维护在 `SHlTbro/sheepfish` GitHub Issues；被替代的 Issue/PR 立即标 `[SUPERSEDED]` 关闭；过程笔记与验收回执严禁进仓库。
2. **垂直切片与真浏览器验收**：严禁拆纯前端/纯后端水平碎片票；正式代码禁用 `MOCK_DATA`、假成功 Toast、裸 `window.confirm`；变更必须通过真实浏览器（含 `390x844` 手机视口）+ 刷新复读持久化验证，未验证禁关单。
3. **前后台脱敏硬隔离**：前台 SSR 与公开 API 严禁返回租客标识、内部出租状态、排期备注或服务端密钥；排期防撞档同时由领域层与 PostgreSQL 约束兜底。
4. **Git 交付纪律**：分支栈深 `≤ 2`，禁止向 0 提交空分支叠 PR；开工先 `gh issue edit <n> --add-assignee @me`；高耦合壳体串行推进；合入前必须过 `/code-review` 与 `/interrogate`。
5. **技能分工与云端适配**：规划/拆单/TDD/评审用 Matt Pocock（`to-spec`/`to-tickets`/`tdd`/`implement`/`code-review`/`pr`），严格执行/架构/对抗审查/探针用 `pstack`（先读 `.agents/docs/pstack-antigravity.md`，云端 `invoke_subagent` 仅用 `Workspace: "inherit"`）。

## Agent skills

- **Issue tracker**: GitHub Issues (`SHlTbro/sheepfish`, `gh` CLI). See `docs/agents/issue-tracker.md`.
- **Domain docs**: single-context (`GLOSSARY.md` + `docs/adr/`). See `docs/agents/domain.md`.

## 按需阅读表（Progressive Disclosure）

| 触发场景 | 阅读文档 |
| --- | --- |
| 任何命名、Schema、API、Issue、测试编写前 | `GLOSSARY.md` |
| 设计/改动模块边界、数据库表、存储或部署 | `docs/architecture.md` |
| 设计测试接缝、写 TDD 单测或 Playwright 探针 | `docs/testing.md` |
| 创建/认领/关联/关闭 GitHub Issue 或 PR | `docs/agents/issue-tracker.md` |
| 维护领域词汇或新增/检索 ADR 决策记录 | `docs/agents/domain.md` |
