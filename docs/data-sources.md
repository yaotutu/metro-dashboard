# 看板使用与数据接入

## 先跑起来

先按 [快速开始](./getting-started.md) 运行演示墙，或用自己的配置启动。以下示例修改你当前启用的配置文件。默认是 `dashboard.config.json`，也可以通过 `DASHBOARD_CONFIG` 指向另一份文件。

## 选接入方式

| 你手头有什么 | 怎么接 |
| --- | --- |
| 需要时间、天气、GitHub Stars 等现成集成 | 从 [插件目录](./index.md#插件目录) 复制配置到 `sources` |
| 已有服务，能够通过 HTTP 返回磁贴 JSON | 在 `dashboard.config.json` 的 `sources` 加一条 `url`，看板服务定期读取 |
| 上游返回业务原始数据、需要认证、需要聚合多个请求，或只提供本机文件 | 在 `plugins/<id>/index.ts` 写采集插件，在 `sources` 用 `plugin` 启用 |
| 外部系统想主动推送（事件驱动、无 HTTP 服务端） | 走推送磁砖：项目内占好槽位，外部用 `POST /api/push/<id>` 写入，见路线 C |

插件和 HTTP 源都支持以下两种数据格式。

- **App payload（默认推荐）**。业务方提供 `id`、`template` 和 `data`，看板用现有模板处理样式、动效和不同尺寸下的内容。
- **Metro Manifest v1**。由数据源声明每块磁贴的尺寸、色相、可选尺寸和内容块。适合需要自定义整墙或单块磁贴展示的来源。看板仍负责网格排列、渲染和交互。

数据由看板服务主动读取。HTTP 源返回 JSON 响应体，插件从 `collectTile()` 返回单块内容。例外是推送磁砖：项目内先占好槽位，外部系统用 `POST /api/push/<id>` 写入，见路线 C。`/api/feed/<id>` 是给浏览器读快照的 `GET` 接口，不接收业务写入。看板配置和上游 URL 只需在部署时登记，业务值放在 JSON 里。

## 路线 A：接一个 HTTP JSON 源

先用仓库自带的示例试通。保留已有条目，把下面的对象加到 `sources` 数组末尾。 [dashboard.config.json](https://github.com/yaotutu/metro-dashboard/blob/main/dashboard.config.json)

```json
{
  "app": "nas",
  "url": "/examples/nas-app.json",
  "name": "NAS",
  "mode": "tile"
}
```

刷新看板，应看到追加的 **NAS 存储** 和 **CPU 温度** 两块磁贴。也可以在看板地址后加 `/examples/nas-app.json` 查看原始 JSON。 [完整示例 JSON](https://github.com/yaotutu/metro-dashboard/blob/main/public/examples/nas-app.json)

接入真实服务时，将 `url` 换成看板主机能访问的 HTTP 地址，例如 `http://127.0.0.1:8080/tiles.json`。让该地址通过 `GET` 返回下面这样的 JSON。保留同一个 `app` 和磁贴 `id`，浏览器就能沿用之前的排列。

```json
{
  "refreshMs": 30000,
  "tiles": [
    {
      "id": "storage",
      "template": "gauge",
      "title": "NAS 存储",
      "data": {
        "items": [{ "id": "pool", "label": "存储池", "value": 0.62, "lowAt": 0.2 }]
      }
    },
    {
      "id": "temp",
      "template": "stat",
      "title": "CPU 温度",
      "data": { "value": "52", "unit": "°C" }
    }
  ]
}
```

`127.0.0.1` 指运行看板服务的机器。手机只请求看板的同源接口，因此不需要能访问 NAS 或为 NAS 配置浏览器 CORS。需要自定义认证头时，走插件路线，把凭证放在看板进程环境或 `.env.local`。

## 路线 B：写一个服务端插件

在 `plugins/nas/index.ts` 写入下面的最小例子。目录名使用小写字母、数字和连字符，以字母开头。

```ts
import { defineCollectionPlugin } from '@metro-dashboard/plugin-sdk';

async function collectTile() {
  return {
    template: 'gauge' as const,
    title: 'NAS 存储',
    data: { items: [{ id: 'pool', label: '存储池', value: 0.62, lowAt: 0.2 }] },
  };
}

export default defineCollectionPlugin({
  metadata: { id: 'nas', title: 'NAS', description: 'Show NAS storage.', kind: 'integration', supportedSizes: [{ columns: 2, rows: 2 }] },
  collectTile,
  async collect() {
    return { tiles: [{ id: 'storage', ...await collectTile() }] };
  },
});
```

在 `sources` 增加下列配置。如果已经按路线 A 注册了同名 `nas`，替换那条配置。

```json
{ "plugin": "nas", "name": "NAS", "mode": "tile" }
```

生产模式先停止旧实例，再用 `pnpm build` 和 `pnpm start` 启动。开发模式重启 `pnpm dev`。两种流程都会自动生成插件注册表。要在文档站目录中收录该插件，再添加 `docs/plugins/nas.md`，首行写 `# NAS`。

验证示例磁贴后，把示例读数换成真实上游数据。用 `defineCollectionPlugin` 声明插件 ID、元数据及可用参数，把请求、认证和字段转换留在插件目录，向上游请求传递 `collectTile({ signal })` 的取消信号。遇到上游故障时抛出错误，让看板保留上次成功的快照。 [插件契约](https://github.com/yaotutu/metro-dashboard/blob/main/packages/plugin-sdk/src/collection-plugin.ts) · [Magpie 示例](https://github.com/yaotutu/metro-dashboard/tree/main/plugins/magpie/) · [Google 示例](https://github.com/yaotutu/metro-dashboard/tree/main/plugins/google/)

上游会推数据时（例如 SSE、WebSocket），插件再实现 `subscribe(notify)`：上游一有动静就调 `notify`，看板马上重读并把新快照推给墙上的浏览器，磁砖不用等下一次轮询。返回的函数负责断连接和停定时器。

## 路线 C：推送磁砖（外部主动写入）

适合部署结果、设备状态等事件驱动的数据。管理员为磁贴登记 ID 和密钥，外部系统用该密钥更新对应磁贴的内容。

**1. 登记槽位。** 在仓库根新建 `push-tiles.json`：

```json
{
  "tiles": [
    {
      "id": "deploy-status",
      "tokenEnv": "PUSH_TOKEN_DEPLOY",
      "template": "stat",
      "title": "部署状态",
      "span": "square"
    },
    { "id": "ci-queue", "tokenEnv": "PUSH_TOKEN_CI", "staleAfterMs": 300000 }
  ]
}
```

- `id` 加密钥是唯一硬绑定。`tokenEnv` 从看板进程环境读密钥（`.env.local` 可配），开发期也可用 `"token": "明文"`。每块砖用独立密钥，泄露也只影响这一块。
- 槽位上的 `template` / `title` / `span` / `tone` 是**默认样子**：推送方没指定的字段才用它，全不写也能推。
- 可用 `staleAfterMs` 设置数据有效期。过期后，已注册的磁贴会回到等待内容的状态。
槽位文件按修改时间重新读取。给看板进程设置 `PUSH_TOKEN_DEPLOY`，然后在看板配置的 `sources` 中加一条插件声明，`slot` 要和槽位 ID 一致：

```json
{
  "app": "deploy-status",
  "plugin": "push",
  "size": "wide",
  "tone": "petrol",
  "config": { "slot": "deploy-status" }
}
```

每个要显示的槽位需要一条独立声明。墙上展示的默认尺寸和色相由来源配置决定，推送体的 `span` 和 `tone` 可在推送接口返回的记录中读回。

**2. 推送。** 在发送端的 shell 中设置相同的 `PUSH_TOKEN_DEPLOY`，把下列示例地址换成你的看板主机地址。

```bash
DASHBOARD_URL=http://192.168.1.50:17342
curl -fsS -X POST "$DASHBOARD_URL/api/push/deploy-status" \
  -H "Authorization: Bearer $PUSH_TOKEN_DEPLOY" \
  -H "Content-Type: application/json" \
  -d '{
    "template": "gauge",
    "title": "构建成功率",
    "span": "wide",
    "tone": "petrol",
    "data": { "items": [{ "id": "week", "label": "本周", "value": 0.87 }] }
  }'
```

- `template`、`title`、`span` 和 `tone` 优先使用请求里的值，省略时采用槽位默认值。请求或槽位至少要有一个 `template`，请求中的 `data` 必须满足该模板的字段要求。切换模板时仍用同一槽位 ID，浏览器会保留布局位置。
- `data` 按当次选中的模板契约校验，不合格返回 400 并说明原因，已展示的数据不被污染。数据契约见上文六种模板表。
- 响应返回 `{ ok, id, updatedAt, tile }`。用 `GET /api/push/<id>`（同样带密钥）可以读回当前状态，方便推送方自查。
- 错误码：401 密钥缺失或不对，404 槽位未定义，400 请求体或数据契约不合法。

**3. 时序与可靠性**。推送写入即持久化到 `push-state.json`，看板重启不丢。`push` 插件盯着这个文件，一有变化就通知看板，浏览器通过 SSE 收到新的快照——推送后约 1 秒内上墙（轮询仍作兜底，流断了也不至于不更新）。墙上这块砖的位置和尺寸仍然可以在浏览器里手动调整，与别的源一致。

## 怎么写磁贴数据

App payload 每块磁贴都需要稳定的 `id`、`template` 和 `data`。`title` 是可选显示名。常用模板的核心字段如下，所有尺寸共用同一份数据。

| `template` | 用途 | `data` 的关键字段 |
| --- | --- | --- |
| `gauge` | 额度、空间、电量 | `items` 为 `{ id?, label, value, lowAt?, resetsAt? }` 数组。`value` 是 0 到 1 的**剩余比例**，`0.62` 表示剩余 62%。`lowAt` 也是比例。`resetsAt` 用带时区的 ISO 时间。也可用非空 `balance` 字符串提供余额 |
| `stat` | 一个读数 | `value` 是字符串。可选 `unit`、`label` 和第二面 `flip: { value, label? }` |
| `stats` | 几项并列读数 | `items` 为 `{ title, value, unit? }` 数组，`value` 是字符串 |
| `chart` | 时间序列 | `points` 为 `{ id?, label, value }` 数组，`value` 是数字。按时间从旧到新排列，可选 `unit` 和 `valueLabel` |
| `note` | 公告或状态文字 | `text` 是字符串，可选 `source` |
| `photo` | 单图或轮播 | `images` 为 `{ src, alt? }` 数组，最多九张不同图片。`src` 须为看板的 `/photos/` 路径，可选小砖封面 `cover` |

`gauge` 和 `stats` 在小尺寸下优先显示数组靠前的条目。默认刷新周期是 60 秒，业务可通过顶层 `refreshMs` 指定 5,000 到 3,600,000 毫秒之间的周期。单个来源最多 60 块磁贴。 [模板选择指南](https://github.com/yaotutu/metro-dashboard/blob/main/.claude/skills/metro-tiles/SKILL.md) · [照片示例](https://github.com/yaotutu/metro-dashboard/blob/main/public/examples/photo-app.json)

高级来源可以用下面的 **Manifest v1**。它同样通过路线 A 或 B 接入。每块提供 `id`、`span` 和 `content`，可选 `tone` 和 `sizeOptions`。示例里的两种尺寸会出现在调整大小菜单里。

```json
{
  "version": 1,
  "tiles": [
    {
      "id": "build-status",
      "span": { "columns": 4, "rows": 2, "compact": { "columns": 2, "rows": 2 } },
      "tone": "petrol",
      "sizeOptions": [
        { "id": "wide", "label": "宽", "span": { "columns": 4, "rows": 2, "compact": { "columns": 2, "rows": 2 } } },
        { "id": "small", "label": "小", "span": { "columns": 1, "rows": 1 } }
      ],
      "content": { "block": "text", "title": "构建状态", "text": "最近一次构建通过" }
    }
  ]
}
```

完整 Manifest 的 `content.block` 可选 `meters`、`value`、`cluster`、`chart`、`text`、`photo`、`clock` 和 `routing`。时间块包含 `title` 和 `timeZone`，示例见 [时间插件](./plugins/clock.md)。尺寸的字段按列 × 行填写。`compact` 用于小于 580px 的竖屏。已有 `.js`、`.mjs` 源可以配置成 URL，由看板代理后在浏览器执行，适合受信任、自包含的示例模块。常规业务接入优先用 JSON。 [Manifest 字段定义](https://github.com/yaotutu/metro-dashboard/blob/main/packages/plugin-sdk/src/manifest.ts) · [模块示例](https://github.com/yaotutu/metro-dashboard/blob/main/public/examples/hello-manifest.js)

`routing` 是给平台内部用的**路由舞台**：左边一列 agent，中间 Magpie，右边一列它选中的模型，新的一次路由就有一只鸟飞过去再飞回来。字段为 `agents: [{ id, name }]`、`targets: [{ id, name, provider }]` 和 `hops: [{ id, seq?, agent, target, status, ms, at }]`；`hops` 里 `seq` 递增，浏览器据此判断哪几次是新的、该放鸟。可选 `totals: { requests, errors, rerouted }`。节点由数据源决定存活：还在活跃期里的才留在墙上，退场的会先淡出再消失。这块砖只画舞台，不显示文字说明（`title`、`source`、`totals` 仍会随数据传过去，留给以后用）。样式和其它磁贴共用一套：磁贴底色用 `tone`，字号用 `--tile-font-*`。左列的 agent 画成一个图标：平台按 agent 的 id（认不出再按显示名）查一张名字→图标的表，认不出来的给通用终端图标；图标下面一行小字写名字，鼠标悬停和读屏软件拿到的也是名字。右列的模型名同样由平台按厂商行缩短（`MiniMax-M3.1-Flash` + `MiniMax (China)` 显示成 `M3.1 Flash`），完整型号留在悬停提示里。模型名过长按列宽缩字号而不省略。目前只有 `magpie-routing` 插件用它，见 [插件说明](https://github.com/yaotutu/metro-dashboard/blob/main/plugins/magpie-routing/README.md)。

### 给磁贴加通知

App payload 和 Manifest 都可以在单块磁贴上添加可选的 `notification`，与 `data` 或 `content` 同级。推送接口也接受同样的字段，与 `data` 同级。

```json
{
  "id": "queue-display",
  "template": "note",
  "title": "候诊叫号",
  "data": { "text": "叫号规则已更新" },
  "notification": { "id": "queue-rules-3", "kind": "info", "title": "叫号规则已更新", "text": "候诊叫号" }
}
```

`kind` 可用 `info`（普通更新）、`warning`（注意）、`critical`（严重）或 `recovered`（已恢复）。`id` 在该磁贴内标识一次事件，同一事件重复轮询时沿用原 ID。已显示的磁贴收到新通知 ID 时，首页顶部横条约 7 秒后自行收起。磁贴首次加载时直接显示业务内容。需要常驻的状态、详情或最后确认时间由来源写入磁贴内容，确认恢复时可以同时发一条 `recovered` 通知。

## 控制看板显示什么

| 配置 | 作用 |
| --- | --- |
| `app` | 稳定的源 ID。单插件可省略，默认用插件名。多个同名插件实例需要各自的 `app` ID。HTTP 源建议显式填写，以便换 URL 后保留布局 |
| `mode` | `page` 的来源按配置顺序组成墙的基底，`tile` 的来源随后追加。默认 `tile`。只保留一个来源即可显示单一来源的整墙，`"sources": []` 则显示空墙 |
| `name`、`tone`、`size` | App payload 的显示名、色相和默认尺寸预设。页面标题由配置顶层 `title` 决定 |
| `tiles` | 可选的磁贴清单。按数组顺序显示匹配到的磁贴，省略时显示全部，空数组隐藏该来源的全部磁贴 |
| `plugin` | 每条插件声明固定一块磁贴。插件只返回内容，磁贴 ID、尺寸和数量由系统管理；`tiles` 仅用于 URL 数据源。 |
| `tiles[].span` | 覆盖单块磁贴的默认尺寸，可用 `small`、`square`、`wide`、`tall`、`large`、`xl`，也可写 `{ "columns": 3, "rows": 2 }` |

下面的 `tiles` 清单会只展示 NAS 的存储池，并将默认尺寸设为 4×2。把这个字段加到 NAS 的来源配置里。

```json
{
  "tiles": [{ "id": "storage", "span": { "columns": 4, "rows": 2 } }]
}
```

`id` 使用数据源原样返回的磁贴 ID。浏览器内部会拼成 `nas:storage` 来保存布局，配置里仍写 `storage`。也可以用 `{ "title": "NAS 存储" }` 精确匹配内容块的 `title`，一般优先使用 ID。清单只影响展示，插件仍可采集使用方暂时隐藏的数据。已保存在浏览器里的有效尺寸和位置可能覆盖新默认设置，可在编辑栏恢复默认排列后核对。

配置按文件修改时间重新读取。改动已构建插件的启用状态、URL 或布局后，刷新页面即可验证，已打开的页面也会定期检查。新增插件或改插件代码后重新构建。`DASHBOARD_CONFIG` 可在启动时指定另一份 JSON 文件。

## 接入后的检查顺序

在看板主机上运行下面两条命令，把 `nas` 换成配置里的源 ID。第二条会连同响应体显示 HTTP 状态。

```bash
DASHBOARD_URL=http://192.168.1.50:17342 # 换成看板主机的局域网地址
curl -fsS "$DASHBOARD_URL/api/sources"
curl -sSi "$DASHBOARD_URL/api/feed/nas"
```

1. **源列表没有 ID**。检查 `sources` 是否是合法 JSON，是否只选了 `url`、`plugin` 中的一项，源 ID 是否重复。
2. **快照 503、为空或 `degraded: true`**。检查看板主机能否访问 URL，或插件是否已经构建、凭证是否可用。`degraded: true` 表示有来源读取失败或仍无可用快照，返回内容可能含上次成功的数据。`fetchedAt` 是快照时间。
3. **快照有数据，墙上没有磁贴**。核对 `tiles` 清单和源 ID，检查 `payload` 中 App payload 的 `template`/`data` 或 Manifest 的 `version`/`span`/`content`。字段或类型不合法的磁贴会被跳过。对于 `.js`、`.mjs` 源，检查 `/api/module/<id>` 和浏览器控制台。
4. **读数或外观和预期不同**。先比原始 JSON 与快照的值和单位，再比页面。例如 `gauge` 的大号读数是剩余百分比，`stat` 的值按字符串展示。已打开的页面按数据周期刷新，服务端还会短期缓存同一份数据。尺寸或位置不符时，也检查当前屏幕方向和本地排列覆盖。
5. **推送返回 404 / 401 / 400**。404 说明 `push-tiles.json` 里没有这个槽位或文件没被读到（检查 JSON 合法性和文件路径）。401 检查密钥环境变量是否注入了看板进程（`.env.local` 需要重启生效）。400 按响应里的说明核对模板名、色相、span 或数据契约。改完槽位文件后等一个轮询周期再刷墙。

改了插件或协议后，运行 `pnpm verify`。快照、缓存和模块边界的细节见 [架构文档](./architecture.md)。
