# Magpie 实时路由

在磁贴管理选择「Magpie 实时路由」即可。磁贴无需配置字段，连接条件见下方。

支持的基准版式（列 × 行）：`4×2`、`4×4`。

用专用磁贴绘制请求在 Agent、Magpie 和模型之间的路径。

## 配置

在 `dashboard.config.json` 的 `sources` 中添加：

```json
{ "plugin": "magpie-routing" }
```

## 使用条件

需要 Magpie 网关。与额度插件共用 `MAGPIE_URL`。路由数据来自 trace；上游事件触发重读，通过 SSE 更新看板。飞鸟和连线由前端专用视图绘制，插件只提供数据。

尺寸可在磁贴管理中从插件支持的选项里选择。
