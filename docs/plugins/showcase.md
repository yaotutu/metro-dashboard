# 演示数据

在磁贴管理从下拉框选择一个示例场景，也可为该磁贴选择中文或英文。

支持的基准版式（列 × 行）：`2×2`、`4×2`。

使用模拟数据展示动态磁贴，不读取真实业务或账号信息。

## 配置

在 `dashboard.config.json` 的 `sources` 中添加：

```json
{ "plugin": "showcase", "config": { "scene": "routing" } }
```

## 使用条件

建议使用[独立演示配置](../getting-started.md#演示模式)，避免和真实数据混在一起。默认中文，服务端设 `SHOWCASE_LANGUAGE=en` 可切成英文。
