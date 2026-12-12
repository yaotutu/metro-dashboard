# Google 额度

添加「Google 额度」后，从管理页自动加载的列表选择额度分组。可在同一表单保存 Google 访问令牌，所有 Google 磁贴共用。手填令牌优先使用，过期后需要替换。留空时使用下方的 Antigravity 登录方式。

支持的基准版式（列 × 行）：`2×2`、`4×2`。

读取 Google 模型额度，显示额度窗口和可用余量。

## 配置

在 `dashboard.config.json` 的 `sources` 中添加：

```json
{ "plugin": "google", "config": { "account": "Gemini Models" } }
```

## 使用条件

需要服务端可读取 Antigravity 的 OAuth 登录状态。可选环境变量：`GOOGLE_TOKEN_FILE`（令牌文件路径）、`AGY_BIN`（CLI 路径）、`GOOGLE_QUOTA_URL`（接口地址）、`GOOGLE_ANTIGRAVITY_UA`（客户端标识）。不把令牌写进看板配置。

尺寸可在磁贴管理中从插件支持的选项里选择。
