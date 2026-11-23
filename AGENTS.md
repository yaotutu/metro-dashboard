<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## 仪表盘运行规则

- 看板只运行一个服务，绑定 `0.0.0.0:17342` 供局域网访问。开发、验证和生产共用该端口。用 `pnpm dev` 开发，生产用 `pnpm build` 后 `pnpm start`。
- 重启前先确认旧进程属于本项目，停止后等监听释放，再在同一端口启动。如果端口被其他项目占用，报告冲突并保留该进程。
- 新数据源在 `plugins/<id>/` 实现，导出统一的 `CollectionPlugin`，并在 `dashboard.config.json` 启用。认证和上游字段转换放在插件目录，凭证放进程环境或根目录 `.env.local`。核心只消费磁贴协议。
