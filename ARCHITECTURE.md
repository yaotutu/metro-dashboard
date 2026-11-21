# 架构

这是一个**数据汇总仪表盘**：任何来源的数据，最终都以 Windows Phone 磁贴的形式
显示在一面墙上。代码分四层，依赖方向单向向下：

```
浏览器                                        本机服务端
─────────────────────────────────────────────────────────────────
page.tsx
  └ useWidgetFeeds(sources)                    /api/feeds/<id>（通用路由）
      每源独立轮询(60s)·失败保留旧数据              └ feeds/cache.ts（TTL 缓存·单飞·降级供旧）
      └ WidgetSource.read()                       └ ServerFeed.read()（凭证只在这层）
          fetch feed → 映射 → parseFeedWidgets()       └ adapters/（Magpie、Google、…）
              （纯函数，校验后进墙）
  └ DashboardWall（widgets → MetroEntry + 内容分支）
      └ components/metro/（WP 瓷贴组件库，可独立发版）
```

## 各层职责与边界

| 层 | 位置 | 职责 | 不许做的事 |
| --- | --- | --- | --- |
| **组件库** | `src/components/metro/` | 磁贴、网格、动效、编辑模式、通知 UI | 不 import 任何业务代码（只依赖 react + lucide-react） |
| **面板内容** | `src/components/panels/` | 各类磁贴里"画什么"（额度卡、趋势图） | 不做数据获取，只消费 widget 数据 |
| **仪表盘编排** | `src/components/dashboard/` | 数据 → 磁贴映射、通知差分、feed 拉取 | 不写 Start 屏交互（那是 metro 的事） |
| **widget 契约** | `src/lib/dashboard/` | DashboardWidget 类型、源注册表、payload 校验、Toast 差分 | 不持有凭证 |
| **服务端 feed** | `src/lib/feeds/` | 每个数据源一个 ServerFeed + 缓存 | payload 必须可序列化 |
| **平台适配器** | `src/lib/adapters/` | 把外部 API 归一为统一模型（如额度模型） | 不做 UI 决策 |

## 缓存语义（feeds/cache.ts）

- 快照在 TTL 内：直接返回，**不碰上游**；
- 过期且有旧快照：先返回旧数据，后台单飞刷新——观看者永远不等待，
  上游每个 TTL 至多被读一次（多少人看都一样）；
- 刷新失败：继续供旧数据并标记 `degraded: true`（客户端据此提示"保留上次数据"）；
- 从未成功过：路由回 503。

## 接入一种新数据（端到端）

1. **服务端**：`src/lib/feeds/` 建一个 `ServerFeed`（有凭证就放这层，读环境变量），
   在 `feeds/index.ts` 注册一行 → 立即获得 `GET /api/feeds/<id>` + 缓存 + 降级。
2. **映射**：`src/lib/dashboard/` 写一个纯函数把 payload 变成 `DashboardWidget[]`
   （尺寸用 `tileSizes`，色相用 `tileTones`），套上 `parseFeedWidgets()` 校验。
3. **注册源**：`sources.ts` 加一个 `WidgetSource`（声明 `refreshMs`），完事——
   磁贴、编辑模式、通知、持久化全部自动生效。

已有面板类型：`quota` / `metric` / `metric-group` / `trend` / `notice`；
不够就在 `widgets.ts` 加 kind + `DashboardWall` 加渲染分支（用 `panels/` 里的组件组合）。

## 验证

```bash
pnpm verify   # lint + typecheck + 单元测试 + 构建
```

- 单元测试：`tests/`（布局纯逻辑、尺寸档位、通知差分、payload 校验、数据源映射）
- 浏览器回归：无头 Chrome harness（六视口、编辑模式全旅程、动效与视差断言）

## 约定

- 端口固定 `0.0.0.0:17342`，单实例，重启规则见 `AGENTS.md`；
- 页面无鉴权（局域网可见），一切凭证只存在于服务端 feed/adapter 层；
- 磁贴布局持久化键 `dashboard.start.layout.v1`（localStorage），改动需迁移。
