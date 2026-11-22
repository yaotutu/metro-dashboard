<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## 仪表盘运行规则

- 本项目固定两个端口：**页面播放器 17342**（绑定 `0.0.0.0` 供局域网访问）与 **LLM 采集器 17343**（默认绑 `127.0.0.1`，只供播放器服务端取数；播放器跑在别的机器时才用 `COLLECTOR_HOST=0.0.0.0` 暴露，端口用 `COLLECTOR_PORT`）。开发、验证和生产都用这两个端口；不要用默认的 3000，也不要另开预览、备用端口或并行服务。
- 根目录 `pnpm start`（生产）/ `pnpm dev`（开发）用 concurrently 同时启动两个服务；单独跑用 `pnpm start:player` / `pnpm start:collector`（dev 同理）。
- 两个服务各自始终只保留一个实例。更新或排查故障需要重启时，直接停止已确认属于本项目的旧进程，等监听释放后，在同一端口启动新实例。切换开发／生产模式时也一样。
- 如果 17342 / 17343 被其他项目占用，报告冲突，不结束其他项目的进程，也不改本项目端口。17343 被占用时先确认是不是本项目的采集器（或测试桩）已在跑。
