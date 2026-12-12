# 照片

在磁贴管理选择「照片」即可使用内置照片集。自定义列表可填写插件已获准读取的文件路径。

支持的基准版式（列 × 行）：`1×1`、`2×2`、`4×2`、`2×4`。

展示随项目附带的照片集，无需账号或网络。

## 配置

在 `dashboard.config.json` 的 `sources` 中添加：

```json
{ "plugin": "photos", "size": "square" }
```

## 使用条件

可用 `config.playlist` 指定插件主机上的 JSON 播放列表路径。默认读取 `public/examples/photo-app.json`。换自己的图时，把图片放入 `public/photos/` 并修改示例 JSON；如果需要独立维护多组照片，也可以走 HTTP JSON 来源并使用 `photo` 模板。
