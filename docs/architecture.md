# 架构

看板是一个 Next.js 应用，使用一个 Node 进程监听 `0.0.0.0:17342`。同一进程提供页面、静态资源、数据 API 和采集插件。插件可访问本机服务或网络上游。浏览器只请求看板的同源接口。

启动、添加来源和排查磁贴见 [看板使用与数据接入](./data-sources.md)。

```text
浏览器                   看板服务                         数据源
  ├── / ───────────────→ 页面与磁贴组件
  ├── /api/sources ────→ dashboard.config.json
  ├── /api/feed/<id> ──→ 插件快照 ──→ plugins/<id>/ ────→ 上游接口或本地数据
  ├── /api/feed/<id>/stream → SSE 推送（插件有上游流时）
  │                    └ URL 代理 ──────────────────────→ 已登记的 JSON 源
  ├── /api/module/<id> → ES 模块代理 ────────────────────→ 已登记的模块源
  └── /photos/... ─────→ public/photos/ 中的静态图片
```

生产执行 `pnpm build` 和 `pnpm start`，开发执行 `pnpm dev`。两种模式使用同一个端口。`DASHBOARD_CONFIG` 可指定独立配置，服务凭证由启动环境或根目录 `.env.local` 提供。自定义配置和环境文件留在部署目录。

## 代码入口

| 想了解什么 | 从哪里读 |
| --- | --- |
| 默认启用哪些来源、整页与追加磁贴怎么排 | [dashboard.config.json](https://github.com/yaotutu/metro-dashboard/blob/main/dashboard.config.json) |
| 新目录怎样加入构建、插件需要实现什么 | [注册表生成器](https://github.com/yaotutu/metro-dashboard/blob/main/scripts/generate-plugins.mjs)、[CollectionPlugin](https://github.com/yaotutu/metro-dashboard/blob/main/src/lib/protocol/collection-plugin.ts) |
| 路由怎样找到源、插件怎样采集和缓存 | [配置解析](https://github.com/yaotutu/metro-dashboard/blob/main/src/lib/server/dashboard-config.ts)、[源分发与 HTTP 代理](https://github.com/yaotutu/metro-dashboard/blob/main/src/lib/server/source-feed.ts)、[插件快照](https://github.com/yaotutu/metro-dashboard/blob/main/src/lib/server/plugin-feed.ts) |
| 收到数据后怎样选模板、刷新和渲染 | [模板目录](https://github.com/yaotutu/metro-dashboard/blob/main/src/lib/protocol/templates.ts)、[客户端轮询](https://github.com/yaotutu/metro-dashboard/blob/main/src/components/dashboard/useManifests.ts)、[看板渲染](https://github.com/yaotutu/metro-dashboard/blob/main/src/components/dashboard/DashboardWall.tsx) |

默认配置中的 `routing`、`quota`、`photos-example` 和 `push` 是浏览器看到的**源 ID**。`routing` 运行路由舞台插件，`quota` 在服务端组合 Magpie、Google 两个插件，`photos-example` 运行照片插件。插件按自己的 ID 缓存，客户端按源 ID 请求和保存磁贴。

## 磁砖的分层

磁砖是层层嵌套的，每层只管自己那件事：

| 层 | 谁写 | 管什么 |
| --- | --- | --- |
| 墙 | `src/components/metro/MetroStart.tsx` | 网格、排列、编辑模式、动效、背景 |
| 磁砖 | `src/components/metro/Tile.tsx` | 同一个方块：底色、内缩、字号与图标令牌、入场、按压、拖拽 |
| 视图 | `src/components/tile-views/` | 每种磁贴自己画的那块区域（额度卡、趋势图、照片、路由舞台） |

底层能力只有一处，新加磁贴类型不重写：

- **内缩**：`padding` 只在磁贴外壳声明一次（`var(--tile-inset, var(--tile-pad))`）。磁贴类型要改内缩就写 `--tile-inset`——照片和整面翻面写 `0`，数值小砖写更紧的值。
- **视图**：面板根节点都带 `.tile-view`（填满内容盒、不撑破、不溢出），面板只管自己的排版。
- **字号与图标**：只用 `--tile-font-*` 和 `--tile-glyph-*`。路由舞台这类自带画面的磁贴也不另起一套字号。

换句话说：底层是同一个方块，各自声明需要的大小尺寸，差异只在上方自己绘制的那块视图。

## 插件边界

`plugins/<id>/index.ts` 默认导出 `CollectionPlugin`。每条插件声明固定一块磁贴，核心调用 `collectTile()` 读取内容；插件不能指定外壳、位置或数量。上游 API、凭证、解析和该数据源的业务规则由插件持有。Magpie 管理 Codex、MiniMax 等网关额度和用量，Google 管理 Antigravity/Gemini 额度，照片插件读取本地播放列表。额度插件可复用 `plugins/_shared/` 中的展示映射。

内置模板在 `src/components/tile-views/built-in/` 注册；专用视图在 `src/components/tile-views/custom/` 注册。两者共用 `TileContent` 的外壳与尺寸输入。Magpie 路由在 Manifest 里输出 `routing` 数据块，由已注册的专用视图绘制。数据源不下发前端代码；添加新视图需要定义内容契约并随项目构建。采集插件不依赖渲染组件，架构测试随 `pnpm test` 执行。

插件还可以实现 `subscribe(notify)`：上游会推数据时用它打开一条通道，数据一变就调用 `notify`，看板随即重读该插件并把新快照推给正在看的浏览器。返回的函数负责收尾（断连接、停定时器）。没有 `subscribe` 的插件只靠轮询，行为和从前一样。

`pnpm build` 和 `pnpm dev` 扫描插件目录，生成带字面量动态导入的服务端注册表。插件随 Next.js 构建打包，配置启用后才会在请求时加载。增加一个使用现有模板的插件只涉及插件目录和启用配置。插件是随应用构建的受信任代码，与看板共享进程和权限。新增代码需要重新构建，切换已有插件是否启用可热加载配置。

## 配置与协议

- 每条 `sources` 选一个 `plugin` 或一个 `url`。`page` 源按配置顺序构成底层，`tile` 源追加到后面。配置按文件修改时间重读，坏配置沿用上一份有效配置，首次没有可用配置时显示空墙。
- `app` 是稳定的源 ID。分组必须指定 `app`，组内磁贴 ID 应唯一。默认的 Magpie 和 Google 同属 `quota`，以保留已保存的布局键；路由舞台单独占 `routing`。组内可用插件的 `tilePriority` 指定优先级，相同优先级保持配置及输出顺序。
- App payload 由模板目录补齐布局和动效。`name`、`tone`、`size` 可覆盖模板策略。高级 Manifest 可直接声明 `span`、`sizeOptions` 和内容块。客户端对已解析磁贴加源 ID 前缀，按 `dashboard.start.layout.v1` 保存顺序和尺寸。字段定义见 [协议](https://github.com/yaotutu/metro-dashboard/blob/main/src/lib/protocol/manifest.ts) 和 [模板目录](https://github.com/yaotutu/metro-dashboard/blob/main/src/lib/protocol/templates.ts)。
- URL 源保持兼容。HTTP 请求由看板发起，`127.0.0.1` 指向运行看板的机器。JS 源只用于受信任、自包含的模块，转发后在浏览器执行。源列表只公开可展示的 ID、格式和展示策略。

## 快照与故障处理

插件在 API 请求到来时采集。每个插件独立缓存成功快照，默认 30 秒。同一时间到达的多个请求共享一次采集。`collect` 接收取消信号，默认时限 10 秒。API 最多等插件 3 秒，较慢的采集可继续后台完成。失败时服务保留该插件上次成功的快照，其余插件可继续返回新数据。配置组尚有可用数据时返回 `degraded` 标记和可展示的磁贴，无可用快照时返回 503。服务端只记录失败的插件 ID，响应中只包含协议字段。

URL 源使用 5 秒缓存和 10 秒超时，失败时也可返回上次成功的 JSON。浏览器按源轮询，隐藏时暂停，重新可见时先刷新源列表。数据一致时跳过更新，部分变化时按 ID 复用其余磁贴。

## 推送：SSE 而不是干等轮询

浏览器对每个源开一条 `EventSource`（`/api/feed/<id>/stream`），服务在源的数据变化时主动把新的快照推过去。插件实现 `subscribe` 就能享受这条通道：上游推一下，磁砖就跟着变，不用等下一次轮询。轮询没有取消——它退成兜底（插件自己声明的 `refreshMs`，下限 5 秒），流断了墙照样更新。

上游先推、trace 后落地的场合，插件可以在 `subscribe` 里补一次跟进读取（`plugins/magpie-routing` 就是这么做的），这样磁砖上不会出现"节点已经在飞、状态还没落地"的空档。

推给浏览器的是和 `/api/feed/<id>` 一样的信封（`payload` + `degraded`），所以两条通道的解析只有一份。

`pnpm verify` 依次执行 lint、类型检查、单测和生产构建。运行和重启约定见 [AGENTS.md](https://github.com/yaotutu/metro-dashboard/blob/main/AGENTS.md)。
