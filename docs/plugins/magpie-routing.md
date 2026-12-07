# Magpie 实时路由

支持的基准版式（列 × 行）：`4×2`、`4×4`。

用专用磁贴绘制请求在 Agent、Magpie 和模型之间的路径。

## 配置

在 `dashboard.config.json` 的 `sources` 中添加：

```json
{ "plugin": "magpie-routing" }
```

## 使用条件

需要 Magpie 网关。与额度插件共用 `MAGPIE_URL`。路由数据来自 trace；上游事件触发重读，通过 SSE 更新看板。飞鸟和连线由前端专用视图绘制，插件只提供数据。

此插件返回 Manifest，默认尺寸由插件提供；要覆盖单块磁贴的尺寸，请用来源配置的 [`tiles[].span`](../data-sources.md)。
