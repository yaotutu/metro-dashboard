# Magpie 采集插件

插件读取 Magpie 本地网关。默认连接 `http://127.0.0.1:3425`，部署在另一台机器时，在看板进程环境或仓库根目录 `.env.local` 设置 `MAGPIE_URL`。

- `GET /v1/magpie/quotas` 提供账号额度、重置时间和余额。账号名称、额度窗口及单账号错误处理见 [上游读取](./upstream.ts)。
- `GET /v1/magpie/usage` 提供近 30 天用量、费用和每日调用次数。用量接口暂时不可用时，可继续显示额度。
- 磁贴 ID、Codex 与 MiniMax 尺寸、用量映射、各账号色相和组内排序规则在 [插件入口](./index.ts)。日常调整 Magpie 字段或版式从这两个文件入手。窗口超过两个的账号（Codex、MiniMax）占 4×2，其余占 2×2。

默认由 `dashboard.config.json` 的 `quota` 组启用。独立显示时可在 `sources` 登记 `{ "plugin": "magpie" }`。保留 `quota` 的 `app` 时，既有布局键继续有效。
