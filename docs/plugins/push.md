# 推送磁贴

在磁贴管理选择「推送磁贴」，再从下拉框选择已登记的槽位。表单只显示槽位名称和 ID，推送密钥保留在服务端。

支持的基准版式（列 × 行）：`2×2`、`4×2`。

让外部脚本或服务主动更新指定磁贴，无需为每份数据写采集插件。

## 配置

在 `dashboard.config.json` 的 `sources` 中添加：

```json
{ "plugin": "push", "config": { "slot": "door-status" } }
```

## 使用条件

还需要在 `push-tiles.json` 登记 ID 和各自密钥；外部向 `POST /api/push/<id>` 推送。详见[推送接口、槽位和完整示例](../data-sources.md#路线-c推送磁砖外部主动写入)。
