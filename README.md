# Metro Dashboard（LLM 额度总览）

一个 Next.js 看板服务，采用 Windows Phone 开始屏幕风格的磁贴。服务同时提供网页、同源 API 和采集插件。默认启用 Magpie 路由舞台、Magpie、Google 和照片插件，展示实时路由、Codex、Gemini 额度和四张风景照。

## 运行

```bash
pnpm install
pnpm build
pnpm start
```

本机打开 `http://localhost:17342`，局域网设备打开 `http://<主机局域网 IP>:17342`。使用开发模式时改用 `pnpm dev`。同一端口运行一个实例，切换模式先停止当前实例。页面供局域网直接访问，访问者可看到额度数据。

插件需要的环境变量放在仓库根目录 `.env.local`，也可以通过启动进程注入。默认配置使用本机 Magpie 网关和 Antigravity CLI 的登录状态。配置项见 [环境变量示例](./.env.example)、[Magpie 插件](./plugins/magpie/README.md) 和 [Google 插件](./plugins/google/README.md)。

如果从双服务版本升级，将 `collector-llm/.env` 中使用中的插件配置迁到根目录 `.env.local`，将指向旧本机采集器的 `quota` 源改成 `plugins: ["magpie", "google"]`，保留 `app: "quota"`。停止旧的两个实例，再用上面的命令启动。新版默认配置已经完成这项修改。

## 演示模式

演示模式用模拟数据展示 Windows Phone 风格的动态磁贴，不需要配置真实账号或上游凭证。横屏可左右滑动：首屏是全幅照片、实时路由和关键读数，右侧还有流量趋势、额度预警、照片轮播和可翻面的服务状态。

先停止当前看板实例并等待端口释放，再启动演示配置：

```bash
pnpm build
DASHBOARD_CONFIG=dashboard.showcase.json pnpm start
```

演示仍使用原首页和 `17342` 端口；FreeKiosk 只需刷新，不用改 URL。要恢复业务看板，停止演示实例后不带 `DASHBOARD_CONFIG` 运行 `pnpm start`。演示配置见 [dashboard.showcase.json](./dashboard.showcase.json)，数据见 [showcase 插件](./plugins/showcase/index.ts)。录屏、截图和 GIF 是本地导出文件，放在 `artifacts/`，不纳入 Git。

## 接入数据与配置看板

从 [看板使用与数据接入](./docs/data-sources.md) 开始。指南包含可直接上墙的 NAS 示例、HTTP JSON 和服务端插件两条接入路线、六种磁贴模板的字段、完整 Manifest 示例、推送磁砖（`POST /api/push/<id>`）用法，以及 `/api/sources`、`/api/feed/<id>` 和推送通道 `/api/feed/<id>/stream` 的排查方法。

只想调整默认墙时，编辑 [dashboard.config.json](./dashboard.config.json) 的 `sources` 和 `tiles`。上游认证、请求和业务字段转换放在对应插件里。

## 远程控制展示平板（FreeKiosk）

看板最终运行在安卓平板上的 FreeKiosk 里。FreeKiosk 自带 REST API，可从服务端远程换页、重载、截屏、调亮度与音量、开关屏保、语音播报和注入 JavaScript。

仓库内提供了 [FreeKiosk 控制技能](./.claude/skills/freekiosk/SKILL.md) 和配套脚本，agent 用一条命令即可操作平板：

```bash
node .claude/skills/freekiosk/scripts/freekiosk.mjs doctor        # 连通性自检
node .claude/skills/freekiosk/scripts/freekiosk.mjs url http://<主机IP>:17342/
node .claude/skills/freekiosk/scripts/freekiosk.mjs screenshot    # 截屏确认平板显示内容
```

平板地址和 API key 配在根目录 `.env.local`（`FREEKIOSK_BASE_URL`、`FREEKIOSK_API_KEY`），平板侧需在 Advanced 设置里打开 Enable REST API。

技能目录：

| 位置 | 内容 |
| --- | --- |
| `.claude/skills/freekiosk/SKILL.md` | 入口：能力矩阵、任务配方、版本差异、排障 |
| `.claude/skills/freekiosk/scripts/freekiosk.mjs` | 零依赖调用脚本，40+ 端点收敛成子命令 |
| `.claude/skills/freekiosk/references/rest-api.md` | REST 完整端点参考（以 v2.0.0 源码为准） |
| `.claude/skills/freekiosk/references/mqtt.md` | MQTT 通道：主题结构、命令表、HA 集成 |
| `.claude/skills/freekiosk/references/adb-config.md` | 无头部署：ADB 配置键表 |
| `.claude/skills/freekiosk/references/modes-and-features.md` | 显示模式、功能清单与权限模型 |

## 开始屏幕与照片

网格的 `1×1` 单元始终是正方形。内容超出一屏时，竖屏只上下滚动，横屏只左右滚动，不压缩网格。

默认额度总览显示一块 Codex、一块 Gemini、一块 Kimi 和一块 MiniMax 额度砖。MiniMax 和 Codex 各占 4×2，Gemini 与 Kimi 各占 2×2。横屏下 Codex 在左上，MiniMax 在其右侧，Gemini 与 Kimi 并排在左下，`4×4` 照片再往右，需要向右滚动才能看全。竖屏下 Codex 独占首行，Gemini 与 Kimi 并排，MiniMax 占满一整行，照片在下方占四格宽。带重置时间的额度砖可以整砖翻面。拖拽和尺寸设置保存在浏览器本地；墙上新增磁贴后，旧的手工坐标会被丢弃，磁贴回到上面的默认排列。点磁贴上的播放控件可暂停动态磁贴，系统的减少动态设置同样生效。

默认的「照片」砖轮播山湖、沙丘、海边灯塔和林间瀑布。照片铺满砖面，中、宽、大砖有多图时缓慢移动取景，再淡入下一张。单图和小砖静态显示。素材见 [CC0 图片署名](./public/photos/example/credits.txt)。

1. 把照片放在 `public/photos/`，支持 JPG、PNG、WebP 和 AVIF。生产环境新增静态图片后，重启服务以读取新路径。
2. 编辑 `public/examples/photo-app.json` 的 `data.images`，按顺序放入最多九个 `{ "src": "/photos/文件.jpg", "alt": "照片描述" }`。`data.cover` 可指定小砖封面。已启用的照片会随数据轮询更新。

默认深色主题，可用 `?theme=light` 切换。使用 `?bg=/start-background.svg` 试用磁贴壁纸。带低额度阈值的磁贴会触发可点按的顶部通知。组件和交互细节见 [Metro 组件文档](./src/components/metro/README.md)。

## 实时路由舞台

墙的第一块砖是实时路由舞台：左边一列发请求的 agent，中间是 Magpie，右边一列它选中的模型账号。新的一次路由就有一只鸟从 agent 飞向 Magpie、再飞向模型，飞回时是一只空心的鸟。磁砖上只画舞台，不加文字说明。外观和其它磁贴共用一套配色和字号令牌：agent 是左边的一个图标，图标按名字映射（`claude` 是星芒、`kimi` 是月亮、`node` 是六边形），图标下面一行小字写名字；模型是右边的常规字重加一行厂商小字，模型名太长时按厂商行去掉重复的那段（`MiniMax-M3.1-Flash` 显示成 `M3.1 Flash`）。每个节点边上的彩条标出这条线归哪个 agent，图标和彩条同色，一眼看出是哪个 agent 走了哪个模型。数据来自 Magpie 的实时 trace，5 秒刷新一次，一直在工作——这块砖没有暂停键。接入方式见 [路由舞台插件](./plugins/magpie-routing/README.md)。

## 目录与验证

| 位置 | 职责 |
| --- | --- |
| `plugins/<id>/` | 各来源的上游请求、凭证使用与磁贴映射 |
| `dashboard.config.json` | 选择启用哪些来源以及它们如何组成墙 |
| `push-tiles.json`、`/api/push/<id>` | 推送磁砖的槽位定义与写入接口（状态存 `push-state.json`，由 `plugins/push` 出数） |
| `src/lib/protocol/` | 插件契约、模板目录和磁贴协议 |
| `src/lib/server/`、`src/app/api/` | 注册表、采集调度、快照、外部数据代理和 API |
| `src/components/` | 看板编排、通用磁贴组件、额度和趋势内容 |
| `public/` | 示例数据、照片、壁纸和自托管 Selawik 字体 |

`pnpm verify` 运行 lint、类型检查、测试和生产构建。模块边界、缓存行为和部署约定见 [架构文档](./ARCHITECTURE.md)。
