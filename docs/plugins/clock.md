# 时间

在磁贴管理添加「时间」即可预览。展开自定义数据可修改时区和显示标题。

支持的基准版式（列 × 行）：`1×1`、`2×2`、`4×2`。

时间磁贴按指定时区显示 24 小时时间。浏览器用设备时间更新显示，普通尺寸显示秒、日期和星期，小磁贴显示时分。

```json
{
  "app": "clock",
  "plugin": "clock",
  "size": "square",
  "config": {
    "title": "北京时间",
    "timeZone": "Asia/Shanghai"
  }
}
```

`timeZone` 使用 IANA 时区名称，默认为 `Asia/Shanghai`。`title` 可省略，默认为「时间」。可以换一个 `app` ID 再配置一块磁贴，显示另一个时区。
