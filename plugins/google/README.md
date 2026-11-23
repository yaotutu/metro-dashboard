# Google 采集插件

插件从 Antigravity CLI 的本机登录状态读取 Gemini 配额。运行看板的账号需要能读取 CLI 生成的 token 文件。文件路径默认为 `~/.gemini/antigravity-cli/antigravity-oauth-token`。到期时插件运行 `agy -p '/usage'` 请求 CLI 刷新登录，再重读文件。自动刷新失败时，可用同一账号重新登录 CLI。

可通过看板进程环境或仓库根目录 `.env.local` 覆盖以下配置：

| 变量 | 用途 |
| --- | --- |
| `GOOGLE_TOKEN_FILE` | OAuth token 文件的绝对路径 |
| `AGY_BIN` | `agy` 可执行文件的绝对路径，默认 `~/.gemini/bin/agy` |
| `GOOGLE_QUOTA_URL` | 配额接口 URL |
| `GOOGLE_ANTIGRAVITY_UA` | 配额接口校验的客户端 User-Agent，可在 CLI 升级后更新 |

认证和配额响应解析见 [上游读取](./upstream.ts)，窗口映射、重点 Gemini 磁贴尺寸和组内排序见 [插件入口](./index.ts)。默认由 `dashboard.config.json` 的 `quota` 组启用。
