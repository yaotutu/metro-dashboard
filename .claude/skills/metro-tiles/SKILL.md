---
name: metro-tiles
description: 把业务数据接到 Metro 仪表盘（Windows Phone 磁贴墙）：瓷砖模板目录、动画、数据契约、payload 写法与注册方法。当需要为仪表盘编写/选择数据源卡片、写 tile payload、或回答"这个数据该用什么瓷砖展示"时使用。
---

# Metro 仪表盘瓷砖接入指南

仪表盘是一个 Windows Phone 开始屏幕风格的"播放器"（本项目 `metro-dashboard`，默认
`http://<主机>:17342`）。**业务方不需要懂任何前端**：只声明"我要哪种瓷砖 + 我的数据"，
平台负责一切视觉（尺寸、色相、布局、动画）。本文件是完整的能力目录。

## 两种接入形态

| 形态 | 谁用 | 说明 |
| --- | --- | --- |
| **App payload（推荐）** | 外部业务方 | 选模板 + 给数据，平台补全视觉。本文件主讲这个 |
| 完整 manifest（高级） | 平台内部 | 直接描述磁贴全部字段（`src/lib/protocol/manifest.ts`），需要精细控制时用 |

manifest 的 `content.block` 除了模板对应的几种，还有平台专用的 `routing`（路由舞台：agent → 中枢 → 模型）。
它由 `plugins/magpie-routing` 使用，业务方不需要自己拼。
左列的 agent 由平台按名字查表画成图标（表在 `src/components/panels/agentGlyphs.ts`），业务方只管给 `id` 和 `name`。

## App payload 长什么样

采集插件的 `collect()` 或已登记的 HTTP JSON 源返回：

```json
{
  "refreshMs": 30000,
  "tiles": [
    { "id": "storage", "template": "gauge", "title": "NAS 存储",
      "data": { "balance": "18.2 TB 可用",
                "items": [{ "id": "pool", "label": "存储池", "value": 0.62, "lowAt": 0.2 }] } },
    { "id": "temp", "template": "stat", "title": "CPU 温度",
      "data": { "value": "52°C", "label": "实时",
                "flip": { "value": "78°C", "label": "今日峰值" } } }
  ]
}
```

优先提供 JSON。可信、自包含的 JS 模块也可声明 `export default { tiles: () => [...] }`，用于浏览器中的数据计算。业务数据由服务端提供。示例见 `public/examples/nas-app.json`（JSON）和 `public/examples/hello-manifest.js`（完整 Manifest）。

**规则**：`tiles[].id` 在本应用内稳定不变（布局持久化靠它）；`refreshMs` 限 5s..1h；
磁贴数据必须可序列化为 JSON，无效磁贴会被丢弃。播放器服务端读取登记的 URL，业务服务只需对播放器提供 HTTP 接口。

## 瓷砖模板目录（6 种）

| template | 名称 | 适用业务 | 动画 | 默认尺寸（列 × 行） | data 契约 |
| --- | --- | --- | --- | --- | --- |
| `gauge` | 量表卡 | 多项比例/余量（0..1）：额度窗口、存储分区、电池、配额 | Flip 翻面；`resetsAt` 自动翻背面倒计时；跌破 `lowAt` 角标+通知 | 至多两项为 2×2，更多为 4×2 | `{ items?: [{ id?, label, value(0..1), lowAt?, resetsAt? }], balance? }` |
| `stat` | 大数值卡 | 一个关键数字：今日调用、在线设备、温度、开销 | Flip 翻面（`flip` 两面轮播） | 2×2 | `{ value, unit?, label?, flip?: { value, label? } }` |
| `stats` | 数值组卡 | 几个并列小数字：费用、tokens、CPU/内存/网络 | Iconic 静态小砖组 | 2×2 | `{ items: [{ title, value, unit? }] }` |
| `chart` | 趋势卡 | 时间序列：每日调用量、温度曲线、销售额 | 小砖显示最新值；中砖及以上轮播最新值/峰值；可展开图表和数据表 | 6×2（竖屏显示 4×2） | `{ points: [{ id?, label, value }], unit?, valueLabel? }` |
| `note` | 消息卡 | 一段文字：公告、值班、状态说明 | 静态 | 2×2 | `{ text }` |
| `photo` | 照片卡 | 一张图片或有序照片集 | 单图和 1×1 静态，多格照片砖可轮播 | 2×2 | `{ images: [{ src, alt? }], cover?: { src, alt? } }` |

这六种模板共用尺寸菜单。列数和行数为 1 到 4 的组合均可选择。横屏另有 6×2 和 6×4，竖屏另有 2×6 和 4×6。菜单按当前方向显示实际尺寸。完整 Manifest 可通过 `sizeOptions` 声明自己的可选规格。

`gauge` 按 `items` 顺序展示，优先显示前面的项目。播放器会根据尺寸限制可见读数和次要字段，不需要为每个尺寸准备一份数据。只读到余额时可省略 `items`；两者都无有效数据时不生成磁贴。

`stat` 和 `note` 各用一份数据。单行或单列的数值砖突出读数和标题，翻面时可用次要读数的标签标明含义。1×1 便签显示标题，空间增加后才展示正文和来源；内容过长由播放器截断。

`stats` 按 `items` 顺序填满可用网格，一项占一格。`chart` 使用同一组 `points` 生成最新值、区间峰值和图表，宽砖显示缩略图，任意尺寸可展开查看完整图表和数据表。

`photo` 最多播放九张图片。`src` 使用播放器 `/photos/` 下的 JPG、PNG、WebP 或 AVIF 文件路径，可用查询参数标记图片版本。`cover` 是可选的小砖封面，缺省时用列表第一张。示例见 `public/examples/photo-app.json`。

可选 `icon`（tile 级）：`activity calendar cost download upload layers gauge wallet bird
sparkles alert info settings`。色相（平台注册时定，业务方不用管）：`accent emerald violet
petrol crimson orange magenta`（七种，已做色觉可分性校验）。

动画对照 Windows Phone 三模板：Flip 翻面（gauge/stat）、Cycle 照片轮播（photo）、Iconic 静态小砖（stats）。趋势砖上下轮换最新值和峰值。全部尊重系统「减少动态」设置。

任何模板可在磁贴记录上提供 `notification: { id, kind, title, text? }`，与 `data` 同级。固定同一次事件的 `id`。`info` 用于普通更新，`warning` 和 `critical` 用于异常，`recovered` 用于已确认恢复。需要持续显示的状态写入磁贴自己的 `data`。

## 注册（平台侧登记，身份由平台发）

新采集逻辑写在 `plugins/nas/index.ts`，默认导出 `CollectionPlugin`，由 `collect({ signal })` 返回 payload。再在仓库根 `dashboard.config.json` 的 `sources` 加一条。完整步骤和可运行示例见 [看板使用与数据接入](../../../docs/data-sources.md)。

```json
{ "plugin": "nas", "name": "NAS 服务器", "mode": "tile", "tone": "petrol", "size": "wide" }
```

已有 HTTP 业务源可用 `url` 替换 `plugin`，例如 `"url": "http://192.168.1.20:8080/tiles.json"`。

- `app`：稳定源 ID。单插件省略时采用其目录名，分组 `plugins` 必须填写；
- `mode`：`tile` 挂砖追加（默认）/ `page` 承包整面墙；
- `name`：显示名（卡片标题/落款的兜底）；
- `tone` / `size`：该应用的固定色相与默认尺寸预设。单块磁贴可用配置的 `tiles[].span` 指定具体行列。

配置按文件修改时间热加载，打开的页面每 60 秒检查一次。试接数据源时，可用 `DASHBOARD_CONFIG` 选择独立的配置文件。

## 决策建议（Agent 选砖速查）

- 数据是**一个数字** → `stat`（有第二个重要值就给 `flip`）；
- 数据是**几个 0..1 的比例** → `gauge`（有余量底线给 `lowAt`，有重置时间给 `resetsAt`）;
- 数据是**几个并列小数字**（≤4 个） → `stats`；
- 数据是**按时间的序列**（≥5 个点） → `chart`；
- 数据是**一段话** → `note`；
- 数据是**一张图或一组照片** → `photo`；
- 混合就多块砖并列——一个应用可以返回任意多块（上限 60）。

权威目录以代码为准：`src/lib/protocol/templates.ts`（`tileTemplateCatalog`），有单测
保证与本文件同步。
