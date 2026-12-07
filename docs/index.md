# Metro Dashboard 文档

想把自己的数据放到墙上，不需要先看源码，也不需要为了每块磁贴写插件。先选一种接入方式。

## 快速开始

[快速开始](./getting-started.md)从安装和模拟数据演示开始，再用一份完整 JSON 配置启用时钟、GitHub Stars 和本地示例数据。

## 使用指南

| 你要做什么 | 从这里开始 |
| --- | --- |
| 启用现成插件，只填插件名、尺寸和参数 | [GitHub Stars：仓库、别名和可选 Token](./plugins/github.md) |
| 让看板读取已有 JSON 文件或接口 | [HTTP JSON 来源](./data-sources.md#路线-a接一个-http-json-源) |
| 让脚本或服务主动上报数据 | [推送磁贴：槽位、密钥和 HTTP 接口](./data-sources.md#路线-c推送磁砖外部主动写入) |
| 改默认尺寸、顺序和显示范围 | [控制看板显示什么](./data-sources.md#控制看板显示什么) |
| 找适合自己数据的磁贴 | [磁贴目录](./tiles.md) |
| 查模板字段或排查磁贴不显示 | [磁贴数据格式](./data-sources.md#怎么写磁贴数据) · [排查步骤](./data-sources.md#接入后的检查顺序) |

目前来源和默认布局在 `dashboard.config.json` 中配置；主动推送的槽位另外登记在 `push-tiles.json`。密钥放在服务端环境变量中，不写进可分享的 JSON。推送接口也支持覆盖槽位的展示默认值；如果只想更新读数，推送方只传 `data`。

## 用 Agent 接入数据

复制下面一行给能访问代码工作区的 Agent，替换数据来源和读数。例如，数据来源填「NAS 的 API 文档」，读数填「CPU 温度和磁盘剩余比例」。

```text
请使用 Metro Dashboard 的 metro-tiles 技能，把【数据来源】的【要展示的读数】接到看板。如果工作区没有仓库，先获取 https://github.com/yaotutu/metro-dashboard.git，然后从仓库根目录读取 .claude/skills/metro-tiles/SKILL.md 并使用同目录的脚本。使用系统已有磁贴，只修改插件和接入配置，最后验证数据接口和页面。
```

已有仓库时，Agent 直接使用工作区内的技能。需要认证时，把凭证配置到看板进程环境或 `.env.local`，给 Agent 提供变量名即可。 [查看技能入口](https://github.com/yaotutu/metro-dashboard/blob/main/.claude/skills/metro-tiles/SKILL.md)

## 开发者指南

- [编写采集插件](./data-sources.md#路线-b写一个服务端插件)：认证、采集、格式转换和更新通知。
- [项目架构](./architecture.md)：采集与渲染的边界、内置模板和自定义视图、快照与 SSE。
- [Metro 组件](https://github.com/yaotutu/metro-dashboard/blob/main/src/components/metro/README.md)：磁贴外壳、尺寸、动效和编辑交互。

新增内置插件时，把参数、最小配置示例和使用限制写在 `docs/plugins/`，文件名与插件 ID 一致，导航会自动收录，缺页时构建会失败。通用配置与接口以数据接入指南为准，不在每个插件里重复维护。

## 插件目录

- [时间](./plugins/clock.md)、[天气](./plugins/weather.md)
- [GitHub Stars](./plugins/github.md)、[Magpie 额度与用量](./plugins/magpie.md)、[Google 额度](./plugins/google.md)、[Magpie 实时路由](./plugins/magpie-routing.md)
- [照片](./plugins/photos.md)、[HTTP 推送](./plugins/push.md)、[演示数据](./plugins/showcase.md)
