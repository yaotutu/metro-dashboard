<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## 仪表盘运行规则

- 本项目的 HTTP 服务唯一端口是 **17342**，绑定 `0.0.0.0` 供局域网访问。开发、验证和生产都用这个端口；不要用默认的 3000，也不要另开预览、备用端口或并行服务。
- 本项目始终只保留一个服务实例。更新或排查故障需要重启时，直接停止已确认属于本项目的旧进程，等监听释放后，在同一端口启动新实例。切换开发／生产模式时也一样。
- 如果 17342 被其他项目占用，报告冲突，不结束其他项目的进程，也不改本项目端口。
