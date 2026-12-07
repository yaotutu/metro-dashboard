# Google 额度

支持的基准版式（列 × 行）：`2×2`、`4×2`。

读取 Google 模型额度，显示额度窗口和可用余量。

## 配置

在 `dashboard.config.json` 的 `sources` 中添加：

```json
{ "plugin": "google", "config": { "account": "Gemini Models" } }
```

## 使用条件

需要服务端可读取 Antigravity 的 OAuth 登录状态。可选环境变量：`GOOGLE_TOKEN_FILE`（令牌文件路径）、`AGY_BIN`（CLI 路径）、`GOOGLE_QUOTA_URL`（接口地址）、`GOOGLE_ANTIGRAVITY_UA`（客户端标识）。不把令牌写进看板配置。

此插件返回 Manifest，默认尺寸由插件提供；要覆盖单块磁贴的尺寸，请用来源配置的 [`tiles[].span`](../data-sources.md)。
