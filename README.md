# Metro Dashboard（LLM 额度总览）

Windows Phone 开始屏幕风格的 Metro 磁贴仪表盘：聚合展示各平台大模型额度 / 用量，
Next.js + 适配器架构。任何来源的数据，最终都以 WP 磁贴的形式汇到这一面墙上。

## 运行

```bash
pnpm install
pnpm build
pnpm start        # 生产模式，绑定 0.0.0.0:17342
# 或 pnpm dev     # 开发模式，也使用 17342；与生产模式二选一
```

本项目固定使用 **17342**，只运行一个实例。本机访问 `http://localhost:17342`，局域网访问 `http://<本机局域网 IP>:17342`（本机 IP 可用 `ipconfig getifaddr en1` 查询）。
需要重启时先停止本项目的旧实例，再在同一端口启动；不另开端口。Mac 重启后需重新 `pnpm start`。

注意：页面无鉴权，局域网内任何设备都能看到额度数据；Magpie / Google 的凭证只在
本机服务端使用，不会下发到浏览器。

## 架构

分层与数据流总览见 **[ARCHITECTURE.md](./ARCHITECTURE.md)**。

```
src/
  lib/
    types.ts              统一额度模型 + QuotaAdapter 接口
    adapters/             Magpie / Google 的服务端额度适配器及注册表
    feeds/                服务端 feed 层：TTL 缓存、单飞刷新、降级供旧
    dashboard/
      widgets.ts          面板数据契约、尺寸和常用预设
      parse.ts            feed 产物的共享校验（坏数据进不了墙）
      quota-source.ts     把额度 feed 映射成面板
      sources.ts          客户端数据源注册表
  app/
    api/feeds/[source]/   通用 feed 路由：/api/feeds/<id> → 缓存快照
    page.tsx              连接数据源与磁贴墙
  components/
    metro/                Windows Phone 瓷砖组件库（可整体抽成独立包，只依赖 react + lucide-react）
    dashboard/            仪表盘编排：数据 → 磁贴预设映射、通知差分、feed 拉取
    panels/               各类瓷砖的内容面板（额度卡、趋势图）
public/
  start-background.svg    开始屏幕背景（可替换为自己的图片）
  fonts/                  Selawik 自托管字体（SIL OFL）
```

前端采用 **Windows Phone 开始屏幕式 Metro 磁贴**。方砖、宽砖和小砖在一张网格上，尺寸同时参考屏幕宽高；空间不足时自然滚动（隐藏滚动条，屏幕底部出现向下的更多箭头）。额度数值固定显示，过滤查询失败或无有效数据的账号；余量低的窗口数以磁贴右上角圆点徽标提示；带重置时间的额度磁贴会翻面显示重置倒计时，各磁贴按各自的节奏翻动。用量磁贴翻面显示最新单日摘要，趋势磁贴有简览、完整坐标轴和表格；趋势磁贴内可暂停自动动画，且尊重系统的减少动态效果设置。默认深色，可添加 `?theme=light` 使用浅色背景。

开始屏幕背景与磁贴墙之间有 **WP8.1 式滚动视差**（背景以约半速随滚动漂移）。默认背景是自带的极暗 Metro 纹理（`public/start-background.svg`），换成自己的照片：直接替换该文件，或访问 `?bg=/你的图片.jpg`（仅限本站路径）；磁贴因此略带透明，照片从缝隙透出。深色蒙版保证数值可读。

**编辑开始屏幕**：长按任意磁贴（或桌面右键）进入 WP 式调整模式——底部滑出应用栏（调整大小 / 恢复默认 / 完成），按住磁贴拖动即可重排，其他磁贴实时让位；松手后磁贴落位。改尺寸时磁贴以弹性形变穿过新尺寸（真机的 squash & stretch）。尺寸选择器提供该磁贴可用的大小：额度磁贴支持 **中(2×2) / 宽(4×2) / 高(2×4) / 大(4×4)**，趋势磁贴支持 **宽 / 大 / 巨(6×4)**，消息磁贴支持 中/宽。排列与尺寸保存在浏览器本地（localStorage），按 Esc、点空白处或"完成"退出。

其他还原的真机细节：读取数据时显示 **WP 五点滑动进度**；回到页面时磁贴**重播入场级联**（像回到开始屏幕）；拿起磁贴时有**弹起回弹**，背景以 160 秒周期**近乎不可察地缓慢漂移**（Ken Burns）。这些效果都尊重系统的减少动态设置。

**通知（WP Toast）**：数据事件会以 WP 通知横幅的形式从顶部滑入——额度窗口跌破 25%（或耗尽）时提示"某账号 · 某窗口余量偏低"，数据源刷新失败时提示保留旧数据。一次显示一条，约 7 秒后自动滑走；**上滑可立即消除**；点按横幅会滚动到对应磁贴并脉冲高亮（对应真机"点通知打开应用"）。通知逻辑是纯函数差分（`src/lib/dashboard/toasts.ts`），新数据源接入后自动获得同样的通知能力。

磁贴布局和动效由自研的 **metro 组件库**（`src/components/metro/`，见其 README）实现：开始屏幕、编辑模式、翻面动效、通知、进度等都已组件化，业务层只做"数据 → 磁贴预设"的映射；图表继续使用 Recharts。数字与拉丁字符使用自托管的 **Selawik**（微软开源的 Segoe 替代字体，SIL OFL，见 `public/fonts/`），主要数值用超细字重，中文回退 PingFang SC / 微软雅黑。数据每分钟静默刷新。

### 接入一种新的面板数据源

现有面板类型：额度 `quota`、数值 `metric`（可带第二面）、数值组 `metric-group`、趋势 `trend`、消息 `notice`。数据源只返回可序列化的字段，不传 HTML、CSS 或组件。不同来源各自刷新，一个来源失败不影响其他来源，并保留自己上次成功的数据。

例如，把外部系统的一条消息映射为一块 **3 列 × 2 行**磁贴；在四列手机布局下改为 **4 列 × 1 行**：

```ts
import type { DashboardWidget } from './widgets';

export function statusWidget(report: { id: string; title: string; message: string }): DashboardWidget {
  return {
    kind: 'notice',
    id: report.id, // 同一条消息跨刷新保留相同 ID
    span: { columns: 3, rows: 2, compact: { columns: 4, rows: 1 } },
    tone: 'petrol',
    title: report.title,
    text: report.message,
    source: '运行状态',
  };
}
```

1. 数据在服务端读取的，先在 `src/lib/feeds/` 实现一个 `ServerFeed`（凭证只放这层），注册一行即获得 `GET /api/feeds/<id>` 与 TTL 缓存、降级供旧；纯公开数据也可以让 `WidgetSource.read(signal)` 直接读外部 API。然后写一个纯函数把 payload 转换成一个或多个 `DashboardWidget`，套上 `parseFeedWidgets()` 校验，需要定期读取就设置 `refreshMs`。
2. 在 `src/lib/dashboard/sources.ts` 注册这个来源。已有类型不需要修改首页或网格。`tileSizes` 也提供 `small`（1×1）、`square`（2×2）、`wide`（4×2）、`large`（4×4）；宽度超过屏幕当前列数时自动收窄，额外面板自动排到后面。背景色相从 `tileTones` 取（七种已做色觉可分性校验，相邻轮换次序两两可分）；同一来源的多个面板可按顺序取不同色相，文字说明始终与颜色并存。
3. 若需要未覆盖的交互或版式，给 `DashboardWidget` 增加一种 `kind`，在 `DashboardWall` 加对应渲染分支。通用数值磁贴直接用库里的 `MetroStat`（传数据即显示）；也可以直接用 `TileGrid` + `Tile`/`TileCluster` 组合本地 React 内容，`FlipFaces`、`SlideFaces`、`ToastStack` 等都从 `@/components/metro` 导入可复用；活动控件应放在动效区域外。

### 统一额度模型

任何平台都归一为：**平台 → 账号(QuotaAccount) → 额度窗口(QuotaWindow)**，
窗口的唯一权威字段是 `remainingFraction`（0..1），可选 `resetsAt` 重置时间；
余额型账号用 `balance` 文本。详见 `src/lib/types.ts`。

### 新增一个平台（例如 OpenAI）

1. 新建 `src/lib/adapters/openai.ts`，实现 `QuotaAdapter` 接口：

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

2. 在 `src/lib/adapters/index.ts` 注册一行。前端自动出现新板块。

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
手动登录。配置项见 `.env.example`。
