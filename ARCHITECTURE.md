# 架构

页面播放器和 LLM 采集器是同仓库内的两个 HTTP 服务。它们共用根目录依赖，通过 HTTP 交互。采集器复用仓库里的 Metro Manifest 类型和尺寸定义。

| 服务 | 位置 | 地址 | 职责 |
| --- | --- | --- | --- |
| 页面播放器 | `src/` | `0.0.0.0:17342` | 读取源配置、代理上游、按 Metro Manifest 渲染磁贴墙 |
| LLM 采集器 | `collector-llm/` | `127.0.0.1:17343` | 读取 Magpie / Google 额度与用量，转换成 Manifest，从 `/manifest` 提供快照 |

`pnpm start` 同时启动两个服务。`pnpm start:player` 和 `pnpm start:collector` 分别启动。播放器可通过 `DASHBOARD_CONFIG` 读取另一份配置，显式的 `"sources": []` 允许空墙。采集器读取 `collector-llm/.env`，其自身的健康检查是 `/healthz`。

```text
浏览器                  播放器服务端                   配置中的数据源
  ├── /api/sources ────→ 展示策略 ← dashboard.config.json
  ├── /api/feed/<id> ──→ JSON 代理 ────────────────────→ 采集器 /manifest 或任意 JSON 源
  ├── /api/module/<id> → ES 模块代理 ──────────────────→ 已登记的模块源
  └── /photos/... ─────→ public/photos/ 中的静态图片
```

播放器服务端解析登记的 URL，`127.0.0.1` 指向播放器所在机器，`/examples/...` 通过播放器自己的监听地址读取。源列表响应只包含应用 ID、格式和展示策略。浏览器使用同源接口，业务服务向播放器开放 HTTP 即可。JS 模块只用于可信、自包含的数据计算，模块体在浏览器中执行，业务数据获取放在服务端。

## 业务接入

业务服务提供 HTTP JSON。墙的组成在 `dashboard.config.json` 中登记。

- `mode: "page"` 定义墙的基底。配置只包含自己的整页源时，该源决定整面墙的磁贴。
- `mode: "tile"` 在基底之后追加该应用提供的磁贴，也是省略 `mode` 时的默认值。
- `app` 是平台登记的稳定应用 ID。浏览器将其作为磁贴 ID 的前缀，应用的 URL 变更后仍能识别保存的布局。`quota` 保留历史 ID。
- `name`、`tone`、`size` 设定应用的显示名、色相和默认尺寸。模板支持哪些尺寸，由代码目录定义。

仓库自带配置将本机采集器登记为整页源，将照片示例追加为磁贴源。配置按文件修改时间热加载，页面每分钟或重新可见时读一次源列表。无效编辑沿用上一份有效配置。首次读取时没有有效配置则回退到本机采集器。

## Metro Manifest 协议（v1）

业务方通常返回 App payload，例如 `{ tiles: [{ id, template, data }] }`。模板目录 `src/lib/protocol/templates.ts` 提供 `gauge`、`stat`、`stats`、`chart`、`note`、`photo`，并用登记的应用策略补全视觉。Agent 可使用 `.claude/skills/metro-tiles/SKILL.md` 选择瓷砖和动画。`public/examples/nas-app.json` 是 App payload 示例。

需要完整控制时，可直接提供 Manifest。

```ts
{ version: 1, title?: string, refreshMs?: number,
  tiles: [{ id, span, tone?, sizeOptions?, content }] }
```

`span` 支持命名尺寸或 `{ columns, rows, compact? }`，`content` 支持 `value`、`meters`、`cluster`、`chart`、`text`、`photo`。两种接入方式的照片共用同一套校验。浏览器从播放器的 `/photos/` 读取图片，馈送只携带路径和替代文字。`parseManifest()` 校验字段并丢弃无效磁贴，每个源最多 60 块。`refreshMs` 支持 5 秒到 1 小时，默认 1 分钟。`public/examples/hello-manifest.js` 展示可信 ES 模块源的格式。

## 缓存和刷新

- 播放器每个源缓存 5 秒。同一进程内的并发读共享上游请求。过期后刷新失败时，JSON 接口返回上一次成功的快照并标记 `degraded`，页面保留已显示的磁贴。没有可用快照时返回 503。
- 采集器独立缓存 30 秒，已有快照时在后台刷新。Magpie / Google 的凭证和适配器都在采集器进程。
- 浏览器按源轮询，隐藏时暂停。相同的数据跳过 React 状态更新，有变化时按磁贴 ID 复用未变的对象。通知只对更新后的数据做差分。

## 验证

`pnpm verify` 运行 lint、类型检查、单测和生产构建。生产服务的端口与重启规则见 [AGENTS.md](./AGENTS.md)。布局保存在浏览器的 `dashboard.start.layout.v1` 键下。页面可供局域网内设备直接访问。
