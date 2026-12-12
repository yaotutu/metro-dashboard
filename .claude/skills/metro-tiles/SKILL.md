---
name: metro-tiles
description: 将业务 API、本地数据或现成数据源接入 Metro Dashboard 的系统磁贴。用于启用、编写、修改和验证采集插件，也用于选择现有模板或接入 JSON、HTTP 推送。
---

# Metro Dashboard 数据接入

把用户想看的业务数据接到一块或多块现有磁贴上。先在仓库根目录阅读 [AGENTS.md](../../../AGENTS.md)，确认当前部署使用的配置文件和运行方式。

## 插件与展示的边界

- **用户维护插件和启用配置。** 将上游请求、认证、字段转换及插件参数留在 `plugins/<id>/`。在当前启用的看板配置中登记来源、展示顺序、色相和默认尺寸。凭证通过进程环境或根目录 `.env.local` 注入。
- **系统维护展示。** 在接入任务中保持 `src/components/`、`src/app/`、`src/lib/protocol/` 和系统源分发逻辑不变。插件交付现有契约允许的数据，系统决定磁贴外壳、渲染、布局与交互。模板无法完整表达需求时，先用现有模板交付最有价值的读数，说明剩余需求需要项目维护者评估。
- **一条插件声明对应一块磁贴。** 需要多块时，分别注册稳定的 `app` ID。同一个插件可用不同 `config` 生成多块磁贴。保留已有 ID，避免丢失用户保存的排列。

## 选择接入方式

| 用户提供的来源 | 接入方式 |
| --- | --- |
| 已有插件能提供所需读数 | 按 [插件目录](../../../docs/index.md#插件目录) 启用或调整；先检查已有参数 |
| 原始业务 API、本地业务数据、需要认证或转换 | 写或修改采集插件，参考 [插件开发示例](./references/collection-plugin.md) |
| 已有符合看板协议的 JSON 接口 | 登记 `url`，见 [HTTP JSON 接入](../../../docs/data-sources.md#路线-a接一个-http-json-源) |
| CI、脚本或设备主动上报 | 登记槽位和 `push` 插件实例，见 [推送接入](../../../docs/data-sources.md#路线-c推送磁砖外部主动写入) |

先确定主读数、单位、数据来源、刷新要求与无数据时的含义。读真实接口文档或用户提供的脱敏响应后再做字段映射。缺少真实上游时，可以用明确标记的示例走通流程，并交代实际接入缺少的参数或凭证。

## 选择系统模板

| 模板 | 适用数据 |
| --- | --- |
| `stat` 大数值卡 | 一个主读数，例如温度或在线设备数；第二个读数可以翻面显示 |
| `gauge` 量表卡 | 一个或多个余量比例，例如剩余空间或额度，值在 0 到 1 之间 |
| `chart` 趋势卡 | 按时间排序的数值序列，点开可查明细 |
| `note` 消息卡 | 状态文字、公告、今日议程 |
| `photo` 照片卡 | 单图或照片集，资源使用看板的 `/photos/` 路径 |
| `stats` 数值组卡 | 多个并列读数，仅用于 URL 的 App payload；单磁贴插件使用多个 `stat` 实例或一个可表达业务含义的 `gauge` |

字段和完整示例见 [磁贴数据格式](../../../docs/data-sources.md#怎么写磁贴数据)。时钟和 Magpie 路由是系统已实现的专用视图，按各自的插件说明使用。

## 开发和注册插件

从仓库根目录运行 [接入脚本](./scripts/metro-tiles.mjs)。新插件先用 `init` 生成骨架和文档。已有插件直接修改其采集逻辑。

```sh
node .claude/skills/metro-tiles/scripts/metro-tiles.mjs init nas-cpu stat
```

选择 `stat`、`gauge`、`chart`、`note` 或 `photo`。脚本拒绝覆盖现有插件或文档，并输出可复制的来源配置。骨架带有清楚标记的示例读数，接入真实数据后更新 `metadata` 和文档。

1. 在 `plugins/<id>/index.ts` 默认导出 `defineCollectionPlugin(...)`。目录 ID 和 `metadata.id` 一致。必填 `metadata.supportedSizes`，列出插件所有配置均已验证的基准版式，整数倍由看板生成。骨架声明 `2×2`，接入后逐个验证要开放的规格。普通插件只导入 SDK、自己的文件、Node 内置模块或声明的依赖。查 [插件契约](../../../packages/plugin-sdk/src/collection-plugin.ts) 和相近插件，沿用当前代码里的接口。
2. 实现 `collectTile({ signal, config, previous })`。普通模板返回 `{ template, title?, data }`。需要声明刷新周期或通知时，返回 `{ content, refreshMs?, notification? }`，其中 `content` 使用系统已定义的单磁贴内容块。另按当前契约实现 `collect`，复用同一采集逻辑。
3. 在 `metadata.config` 声明参数，配置值使用非空字符串。请求向上游传递 `signal`，校验响应的类型、单位和业务范围。上游故障时抛出错误，让服务保留上次成功的快照。可用 `cacheMs` 控制服务器缓存，使用内容分支的 `refreshMs` 控制浏览器刷新。通知使用稳定的事件 ID。
4. 在当前配置的 `sources` 添加 `{ plugin, app?, size?, tone?, mode?, config? }`。默认用仓库根目录的 `dashboard.config.json`，部署指定 `DASHBOARD_CONFIG` 时以该文件为准。用 `pnpm plugins:pack` 打出 npm 包，并在插件管理页安装相应版本。已运行的页面会同步。共享插件的参数说明和启用示例写到 `docs/plugins/<id>.md`，文档站用它生成插件导航。

## 验收与交付

从仓库根目录执行以下命令。将示例地址和来源 ID 换成实际值。

```sh
node .claude/skills/metro-tiles/scripts/metro-tiles.mjs check-scope
node .claude/skills/metro-tiles/scripts/metro-tiles.mjs verify-feed http://192.168.1.50:17342 nas-cpu
```

`check-scope` 检查暂存、未暂存及未跟踪的系统源码变动。缺省以 `HEAD` 为基线，验收已提交的分支时传入分支起点。遇到工作区原有改动时，核对其归属并保留用户的文件。`verify-feed` 检查来源注册、快照降级状态和磁贴数量。插件采集失败时，接口仍可能返回 HTTP 200 和兜底便签，脚本会根据 `degraded` 报错。

- 开发或修改插件后运行 `pnpm verify`。文档有改动时运行 `pnpm docs:build`。
- 检查实际读数、单位和缺失数据的表现。先验证同源快照，再检查它与原始业务数据是否一致。
- 在浏览器中打开同一看板，确认磁贴实际显示。涉及 FreeKiosk 时遵循仓库运行规则和当前设备状态。
- 交付时说明启用了哪个插件、从哪里取数、用了哪个系统模板、用户如何改参数，以及实际验证了哪些环节。未获得的凭证、未连接的上游和仅用于验证的模拟数据分别标明。
