<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## 仪表盘运行规则

- 交付给用户的本地页面、服务和预览链接必须使用验证过的局域网地址，不给回环地址。

- 页面服务绑定 `0.0.0.0:17342`，插件端默认绑定内网回环端口 `17343`。页面用 `pnpm dev` 开发，生产用 `pnpm build` 后 `pnpm start`。插件端独立使用 `pnpm plugins:build` 和 `pnpm plugins:start`。
- 重启前先确认旧进程属于本项目，停止后等监听释放，再在同一端口启动。如果端口被其他项目占用，报告冲突并保留该进程。
- 改了样式却没生效时，先确认构建产物是新的：Turbopack 偶尔沿用旧的 CSS chunk，删掉 `.next` 再 `pnpm build`。

## 数据接入与改动边界

- 插件必须在 `metadata.supportedSizes` 声明非空、无重复的基准版式，并在 `docs/plugins/<id>.md` 说明。未通过插件尺寸测试的变更不得提交。使用 `git config core.hooksPath .githooks` 启用仓库提交检查。

- 接入数据、开发或修改插件时使用 [metro-tiles](./.claude/skills/metro-tiles/SKILL.md)，配置字段见 [数据接入指南](./docs/data-sources.md)。常规数据接入的改动集中在插件和启用配置，磁贴视图、外壳与展示协议由系统维护。
- 在 `dashboard.config.json` 登记 `url` 接入已有的磁贴 JSON。需要取业务原始数据时，在 `plugins/<id>/index.ts` 默认用 `defineCollectionPlugin` 注册并实现 `collectTile`；每条 `plugin` 声明只占一块磁贴，插件不能控制外壳或数量。把认证、上游请求和字段转换留在插件目录。普通插件通过 `@metro-dashboard/plugin-sdk` 使用公开契约。用户通过管理页填写插件声明的凭证，由插件服务保存。部署参数放插件端进程环境或根目录 `.env.local`，浏览器只调用看板同源接口。
- 外部系统主动推送时，在仓库根 `push-tiles.json` 定义槽位（`id` + `token`/`tokenEnv` + 可选默认样式），推送方用 `POST /api/push/<id>` 覆写该槽位磁贴，作用域仅限该 ID。推送状态存 `push-state.json`（已 gitignore），由系统内置 `push` 出数。
- 普通数据用 App payload，需精细控制时用 Manifest v1。配置里的 `mode` 和 `tiles` 负责整墙顺序、展示筛选和默认尺寸。改可见磁贴时优先改配置，保持采集字段和稳定 ID。
- 改动插件或协议后运行 `pnpm verify`，再通过同源 `/api/sources` 和 `/api/feed/<id>` 检查接入结果。

## 展示平板（FreeKiosk）

- 每次完成看板功能改动并确认 DEV 服务可访问后，必须重载 FreeKiosk 当前整个页面，再截图确认实际效果；不以热更新或接口检查代替。用户已授权此例行重载，不清缓存或本地布局。

- 看板跑在安卓平板的 FreeKiosk 里，远程换页、重载、截屏、亮度音量、息屏唤醒、语音播报、注入 JS 等操作查 [freekiosk](./.claude/skills/freekiosk/SKILL.md)，用 `node .claude/skills/freekiosk/scripts/freekiosk.mjs <子命令>`。
- 平板地址与 API key 放进程环境或根目录 `.env.local`（`FREEKIOSK_BASE_URL`、`FREEKIOSK_API_KEY`），不要写进会被浏览器读到的配置。
