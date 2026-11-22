# Metro Dashboard（LLM 额度总览）

Windows Phone 开始屏幕风格的 Metro 磁贴仪表盘：聚合展示各平台大模型额度 / 用量。
仓库包含两个可独立运行的服务。页面播放器（Next.js）代理数据源并渲染磁贴墙。LLM 采集器读取额度和用量，并输出 Metro Manifest。默认看板包含额度总览和四张风景照轮播。

## 运行

```bash
pnpm install
pnpm build
pnpm start        # 同时启动两个服务：播放器 0.0.0.0:17342 + 采集器 127.0.0.1:17343
# 或 pnpm dev     # 开发模式，同样两个端口；与生产模式二选一
```

| 服务 | 默认监听地址 | 单独启动 |
| --- | --- | --- |
| 页面播放器 | `0.0.0.0:17342` | `pnpm start:player`（先执行 `pnpm build`） |
| LLM 采集器 | `127.0.0.1:17343` | `pnpm start:collector` |

采集器读取 Magpie 和 Google 额度。通过 `collector-llm/.env` 配置本地采集，配置项见 [采集器环境变量示例](./collector-llm/.env.example)。

只部署页面时，使用 `DASHBOARD_CONFIG=/path/to/wall.json pnpm start:player`。配置文件的 `sources` 可以只登记自己的服务，或用 `"sources": []` 启动空墙。

两个服务各只运行一个实例。本机访问 `http://localhost:17342`，局域网访问 `http://<本机局域网 IP>:17342`（本机 IP 可用 `ipconfig getifaddr en1` 查询）。
需要重启时先停止本项目的旧实例，再在同一端口启动；不另开端口。Mac 重启后需重新 `pnpm start`。播放器与采集器要分处两台机器时，用 `COLLECTOR_HOST=0.0.0.0` 暴露 17343（端口用 `COLLECTOR_PORT` 改），并把 `dashboard.config.json` 里的 URL 指过去。

注意：页面无鉴权，局域网内任何设备都能看到额度数据；**所有取数都在播放器服务端完成**（浏览器只访问播放器本身，数据源不需要 CORS、也不必暴露给局域网），Magpie / Google 的凭证只在本机服务端使用，不会下发到浏览器。

## 架构

分层与数据流总览见 **[ARCHITECTURE.md](./ARCHITECTURE.md)**。

```
src/                                页面播放器（零业务代码，可整体独立部署）
  lib/
    protocol/             Metro Manifest 协议 v1：类型 + parseManifest 校验 + 瓷砖模板目录
    dashboard/
      manifests.ts        客户端源解析、同源接口读取、磁贴级合并复用
      toasts.ts           通知差分（纯函数）
    server/
      dashboard-config.ts dashboard.config.json 解析（mtime 热加载）
      proxy-feed.ts       服务端取数：TTL 缓存、单飞刷新、降级供旧（浏览器不直连数据源）
  app/
    api/sources/          墙的源列表：/api/sources → dashboard.config.json（不含上游 URL）
    api/feed/[id]/        产品源入口：/api/feed/<id> → 服务端代理的快照
    api/module/[id]/      JS 模块源入口：/api/module/<id> → 同源转发模块文本
    page.tsx              播放器入口：读 manifest 源，渲染磁贴墙
  components/
    metro/                Windows Phone 瓷砖组件库（可整体抽成独立包，只依赖 react + lucide-react）
    dashboard/            仪表盘编排：manifest 拉取、内容块 → 磁贴渲染、通知差分
    panels/               各类瓷砖的内容面板（额度卡、趋势图）
collector-llm/                      LLM 采集器（独立服务，不需要可不启动）
  src/
    server.mts            HTTP 服务：/manifest（快照 JSON）+ /healthz，启动时读 collector-llm/.env
    llm-quotas.ts         ServerFeed：平台数据 → Metro Manifest
    llm-manifest.ts       平台数据 → 磁贴的纯函数映射（有单测）
    adapters/             Magpie / Google 的额度适配器及注册表（凭证只在这层）
    types.ts              统一额度模型 + QuotaAdapter 接口
    cache.ts              采集器侧 TTL 缓存 + 单飞刷新
dashboard.config.json               墙的源注册表（服务端持有，热加载）
public/
  examples/               数据源示例（hello-manifest.js / nas-app.json / photo-app.json）
  photos/                 照片磁贴的同源静态图片与示例署名
  start-background.svg    可选的开始屏幕壁纸示例
  fonts/                  Selawik 自托管字体（SIL OFL）
```

前端采用 **Windows Phone 开始屏幕式 Metro 磁贴**。默认总览随视口排布。竖屏只上下滚动。横屏默认排两排，内容超出一屏时按列向右扩展，只左右滚动。默认额度布局优先展示 Codex 和 Gemini，宽屏上两张主卡用不同宽度。四个用量指标以小磁贴组合穿插在套餐磁贴间，MiniMax 在后面用一块方砖展示全部额度。磁贴通常是纯色，低额度窗口用右上角数字提示。带重置时间的额度砖和用量砖会连底色、文字和标题一起翻面，各砖错开；趋势砖有简览、完整坐标轴和数据表。暂停动态磁贴时，翻面砖回到完整正面，趋势砖显示第一帧。系统开启减少动态效果时同样显示静态内容。默认黑底，`?theme=light` 切换白底。

可用 `?bg=/你的图片.jpg`（仅限本站路径）启用 **WP8.1 式壁纸**。照片只在支持壁纸的磁贴内显示，间隙仍是黑或白；滚动时图像比磁贴移动得慢。可用 `?bg=/start-background.svg` 试用示例。

**编辑开始屏幕**：长按任意磁贴（或桌面右键）进入 WP 式调整模式——底部滑出应用栏（调整大小 / 恢复默认 / 完成），按住磁贴拖动即可重排，其他磁贴实时让位；松手后磁贴落位。改尺寸时磁贴从原位置和尺寸过渡到新网格。尺寸选择器提供该磁贴可用的大小：额度磁贴支持 **中(2×2) / 宽(4×2) / 高(2×4) / 大(4×4)**，趋势磁贴支持 **宽 / 大 / 巨(6×4)**，消息磁贴支持 中/宽。排列与尺寸保存在浏览器本地（localStorage），按 Esc、点空白处或"完成"退出。

读取数据时显示 **WP 五点滑动进度**。回到页面时磁贴短促地级联入场；长按拿起和放下时保留位置反馈，不加投影。

**通知（WP Toast）**：数据事件会以 WP 通知横幅的形式从顶部滑入——额度窗口跌破 25%（或耗尽）时提示"某账号 · 某窗口余量偏低"，数据源刷新失败时提示保留旧数据。一次显示一条，约 7 秒后自动滑走；**上滑可立即消除**；点按横幅会滚动到对应磁贴并脉冲高亮（对应真机"点通知打开应用"）。通知逻辑是纯函数差分（`src/lib/dashboard/toasts.ts`），新数据源接入后自动获得同样的通知能力。

磁贴布局和动效由自研的 **metro 组件库**（`src/components/metro/`，见其 README）实现：开始屏幕、编辑模式、翻面动效、通知、进度等都已组件化，业务层只做"数据 → 磁贴预设"的映射；图表继续使用 Recharts。数字与拉丁字符使用自托管的 **Selawik**（微软开源的 Segoe 替代字体，SIL OFL，见 `public/fonts/`），主要数值用超细字重，中文回退 PingFang SC / 微软雅黑。数据每分钟静默刷新。

## 接入数据源

在播放器的 `dashboard.config.json` 中登记业务服务。普通业务用 `mode: "tile"` 追加磁贴，提交模板 ID 和数据，播放器负责尺寸、色相、布局和动效。需要定义整面墙时，用 `mode: "page"` 提供完整的 Metro Manifest。

### 预设磁贴（App payload）

六种模板：**量表卡** `gauge`（多项 0..1 比例，跌破 `lowAt` 出角标+通知，带 `resetsAt` 自动翻面倒计时）、**大数值卡** `stat`（一个关键数字，可带翻面）、**数值组卡** `stats`（几个并列小数字）、**趋势卡** `chart`（时间序列，数字轮播+数据表）、**消息卡** `note`（一段文字）、**照片卡** `photo`（单张图片或最多九张照片轮播）。

```json
{
  "refreshMs": 30000,
  "tiles": [
    { "id": "storage", "template": "gauge", "title": "NAS 存储",
      "data": { "balance": "18.2 TB 可用",
                "items": [{ "id": "pool", "label": "存储池", "value": 0.62, "lowAt": 0.2 }] } }
  ]
}
```

完整目录（每种模板的 data 契约、适用业务、可选尺寸、动画、图标与色相清单、选砖速查）见项目技能 **`/metro-tiles`**（`.claude/skills/metro-tiles/SKILL.md`，让 Agent 替业务方写卡片时直接调它）；权威定义在 `src/lib/protocol/templates.ts`，有单测保证技能文档与代码同步。现成示例：`public/examples/nas-app.json`。

#### 照片磁贴

默认看板的「照片」砖轮播山湖、沙丘、海边灯塔和林间瀑布。竖屏向下滚动，横屏向右滚动即可找到。播放列表和 CC0 素材来源见 [照片源示例](./public/examples/photo-app.json) 和 [图片署名](./public/photos/example/credits.txt)。

使用独立配置时，可将示例加入 `sources`。只保留这一条即可试用单独的照片砖。

```json
{ "app": "photos-example", "url": "/examples/photo-app.json", "mode": "tile" }
```

1. 把照片放在 `public/photos/`，支持 JPG、PNG、WebP 和 AVIF。生产环境在启动时索引静态文件，新增图片后重启播放器才能读取新路径。
2. 编辑照片源 JSON 的 `data.images`，按播放顺序提供最多九个 `{ "src": "/photos/文件.jpg", "alt": "照片描述" }`。可用同样的结构设置 `data.cover` 作为小砖封面。浏览器从播放器同源读取图片。
3. 更新 `sources` 后切回页面或等待配置轮询。已登记的照片源随正常数据轮询更新。

照片铺满砖面，标题固定在左下。中砖和宽砖有多张照片时缓慢移动取景，再淡入下一张。单张照片和小砖静态显示。暂停、编辑模式和系统的减少动态设置都会停止照片动效。

### Manifest 协议：数据源只描述，不渲染

前端与服务端通过**纯数据的 Metro Manifest**（v1）解耦——客户端是一个不问业务的"播放器"，服务端推什么，开始屏幕就画什么；换数据不用改前端。manifest 只有可序列化字段，不传 HTML、CSS 或组件：

```ts
{
  version: 1,
  title: '外部系统',           // 可选
  refreshMs: 30_000,          // 可选，5s..1h
  tiles: [{
    id: 'status-1',           // 跨刷新保持稳定，客户端会加源前缀
    span: { columns: 3, rows: 2, compact: { columns: 4, rows: 1 } }, // 或尺寸 id：'square' 等
    tone: 'petrol',           // 可选，七种已做色觉可分性校验的色相之一
    content: { block: 'text', title: '构建', text: '全部通过', source: 'CI' },
  }],
}
```

六种内容块：`value`（大数值，可带翻面）/ `meters`（量表组，`lowAt` 驱动低量通知）/ `cluster`（数值组）/ `chart`（柱状趋势 + 表格）/ `text`（消息）/ `photo`（`title`、`images` 和可选 `cover`）。跨界数据一律不可信：`parseManifest()` 校验后只保留合法磁贴，坏块丢弃，最多 60 块。

### 挂接外部数据（dashboard.config.json）

墙显示哪些源，由仓库根目录的 **`dashboard.config.json`** 决定——服务端持有、改了即生效（按文件 mtime 热加载），开着的页面每分钟自动跟上，客户端永远不用动：

```json
{
  "title": "大模型额度仪表盘",
  "sources": [
    { "app": "quota", "url": "http://127.0.0.1:17343/manifest", "mode": "page" },
    { "app": "nas", "name": "NAS 服务器", "url": "http://192.168.1.20:8080/tiles.json",
      "mode": "tile", "tone": "petrol", "size": "wide" },
    { "app": "ci", "name": "构建", "url": "http://192.168.1.20:9000/build.js", "mode": "tile" }
  ]
}
```

两种挂法，对应两种角色：

- **`"mode": "page"`** —— 承包整面墙：page 源（按列出顺序）构成墙的基础。想把这面墙整个换成别的仪表盘，把列表换成你自己的源即可；
- **`"mode": "tile"`（默认）** —— 挂一块砖：tile 源排在所有 page 源之后追加。某个小服务（CI、NAS、值班表）只管吐**自己那块磁贴**的数据，完全不关心墙的整体布局——这正是大多数服务的姿势，所以不写 mode 就是它。

应用身份与展示策略（每条可选）：`app` 平台登记的应用 ID（稳定身份——URL 以后搬家，已保存的布局不丢；`tiles[].id` 的持久化键跟着它走）；`name` 显示名（卡片标题/落款兜底）；`tone` 固定色相；`size` 默认尺寸（模板没有的尺寸自动忽略）。

每条 `url` 支持 HTTP(S) 或本站路径，`.js` 和 `.mjs` 按 ES 模块读取。**播放器服务端访问登记的 URL**，因此 `127.0.0.1` 指向播放器所在机器，业务服务只需对播放器开放 HTTP。最多登记 16 个源，URL 和应用 ID 各自去重。配置无效时沿用上一份有效配置。

试接新源也走配置文件。用 `DASHBOARD_CONFIG` 选择一份独立配置，或把 `/examples/nas-app.json` 登记为磁贴源。JS 模块会在页面中运行，适合可信、自包含的数据计算。业务数据通过服务端提供。

### 刷新与性能（数据一直来，墙不是一直动）

每个源独立轮询（节奏由 manifest 的 `refreshMs` 声明，5s..1h，页面不可见时暂停），数据到墙之间有两道闸门：

1. **源级比较**。磁贴数据结构一致时跳过 React 状态更新。刷新仍会做读取和比较。
2. **磁贴级复用**。有变化时，`mergeTiles` 按稳定 ID 保留未变化磁贴的对象，供渲染组件复用。

通知差分是 O(n) 纯函数，且只在数据真变化时跑一次。

### 接入一个新数据源（端到端）

1. **让数据以 manifest 或 App payload 的形式可被 HTTP 取到**——任何小服务都行，静态 JSON 文件也行。播放器服务端定时来取，所以 URL 只要播放器那台机器访问得到即可，不需要 CORS，也不必暴露给局域网。
2. **挂上墙**：在 `dashboard.config.json` 的 `sources` 加一行（整页 `mode: "page"` 或挂砖 `mode: "tile"`，默认 tile）——开着的页面一分钟内自动长出这块砖。磁贴、编辑模式、通知、持久化全部自动生效。
3. 需要**带凭证的本地采集**（比如又一个 AI 工具的额度）：加到采集器 `collector-llm/src/adapters/`（见下文"新增一个平台"），它就是干这个的独立服务，凭证放 `collector-llm/.env`。
4. 需要未覆盖的交互或版式：在 `src/lib/protocol/` 增加模板或内容块类型 + 校验，`DashboardWall` 加对应渲染分支（用 `panels/` 里的组件组合）。旧源不受影响——未知块的磁贴会被丢弃而不是报错。

### 统一额度模型

任何平台都归一为：**平台 → 账号(QuotaAccount) → 额度窗口(QuotaWindow)**，
窗口的唯一权威字段是 `remainingFraction`（0..1），可选 `resetsAt` 重置时间；
余额型账号用 `balance` 文本。详见 `collector-llm/src/types.ts`（该模型只属于采集器）。

### 新增一个平台（例如 OpenAI）

1. 在采集器里新建 `collector-llm/src/adapters/openai.ts`，实现 `QuotaAdapter` 接口：

```ts
import type { PlatformResult, QuotaAdapter } from '../types';

export const openaiAdapter: QuotaAdapter = {
  id: 'openai',
  displayName: 'OpenAI',
  description: '...',
  async fetch(): Promise<PlatformResult> {
    // 调该平台接口，归一到统一模型
    return {
      adapterId: 'openai',
      displayName: 'OpenAI',
      status: 'ok',
      accounts: [
        {
          id: 'openai:main',
          name: '组织名',
          kind: 'subscription',
          status: 'ok',
          windows: [{ id: 'rpm', label: '每分钟请求数', remainingFraction: 0.7 }],
        },
      ],
      usage: null,
      fetchedAt: new Date().toISOString(),
    };
  },
};
```

2. 在 `collector-llm/src/adapters/index.ts` 注册一行。采集器的 manifest 自动长出新板块，播放器零改动。

## 两个适配器的数据源

### Magpie（本地网关，github.com/yetone/magpie）

- `GET http://127.0.0.1:3425/v1/magpie/quotas` — 各账号额度；
  `subscription`（窗口 % + credits 余额）/ `plan`（窗口 %）/ `balance`（余额），
  单账号失败时条目带 `error`，不影响其他账号
- `GET http://127.0.0.1:3425/v1/magpie/usage` — 近 30 天调用 / tokens / 费用 + 按日序列

### Google AI（Antigravity / Gemini 订阅额度）

逆向 Antigravity CLI（`agy`）得到：

- `POST https://daily-cloudcode-pa.googleapis.com/v1internal:retrieveUserQuotaSummary`
- 认证：`Authorization: Bearer <token>`，token 取自
  `~/.gemini/antigravity-cli/antigravity-oauth-token`
- **必须携带 Antigravity CLI 的 User-Agent**（`antigravity/cli/... (aidev_client; ...)`），
  否则返回 403 `SUBSCRIPTION_REQUIRED`
- 返回 `groups[] → buckets[]`：周窗口 / 5 小时窗口的 `remainingFraction` 与 `resetTime`

token 刷新：Google 拒绝无 client_secret 的刷新（secret 内置于 agy），因此过期时
适配器会拉起一次 `agy -p '/usage'` 让 CLI 自己刷新 token 文件后重读；仍失败则提示
手动登录。配置项见 `collector-llm/.env.example`。
