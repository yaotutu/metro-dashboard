# 天气

支持的基准版式（列 × 行）：`2×2`、`4×2`。

天气磁贴显示当前气温和天气状况，翻面显示体感温度。数据由看板服务端读取，每 15 分钟刷新一次。数据来源为 [Open-Meteo](https://open-meteo.com/)，该接口用于非商业场景。

```json
{
  "plugin": "weather",
  "size": "square",
  "config": {
    "name": "上海",
    "latitude": "31.23",
    "longitude": "121.47"
  }
}
```

更换城市时同步修改名称和经纬度。添加第二个城市时，为它指定一个不同的 `app` ID。
