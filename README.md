# Metro Dashboard（LLM 额度总览）

一个 Next.js 看板服务，采用 Windows Phone 开始屏幕风格的磁贴。服务同时提供网页、同源 API 和采集插件。默认启用 Magpie、Google 和照片插件，展示 Codex、Gemini 额度和四张风景照。

## 运行

```bash
pnpm install
pnpm build
pnpm start
```

本机打开 `http://localhost:17342`，局域网设备打开 `http://<主机局域网 IP>:17342`。使用开发模式时改用 `pnpm dev`。同一端口运行一个实例，切换模式先停止当前实例。页面供局域网直接访问，访问者可看到额度数据。

插件需要的环境变量放在仓库根目录 `.env.local`，也可以通过启动进程注入。默认配置使用本机 Magpie 网关和 Antigravity CLI 的登录状态。配置项见 [环境变量示例](./.env.example)、[Magpie 插件](./plugins/magpie/README.md) 和 [Google 插件](./plugins/google/README.md)。

如果从双服务版本升级，将 `collector-llm/.env` 中使用中的插件配置迁到根目录 `.env.local`，将指向旧本机采集器的 `quota` 源改成 `plugins: ["magpie", "google"]`，保留 `app: "quota"`。停止旧的两个实例，再用上面的命令启动。新版默认配置已经完成这项修改。

## 新增或修改采集源

在 `plugins/<id>/index.ts` 默认导出一个 `CollectionPlugin`。把上游请求、认证和字段映射都放在该插件目录，使用 `collect({ signal })` 返回磁贴数据。下面是一个可直接放入 `plugins/nas/index.ts` 的接入示例，确认磁贴上墙后可将示例读数替换为真实接口返回值。

```ts
import type { CollectionPlugin } from '../../src/lib/protocol/collection-plugin';

export default {
  async collect() {
    return {
      tiles: [{
        id: 'storage',
        template: 'gauge',
        title: 'NAS 存储',
        data: { items: [{ id: 'pool', label: '存储池', value: 0.62, lowAt: 0.2 }] },
      }],
    };
  },
} satisfies CollectionPlugin;
```

在 `dashboard.config.json` 的 `sources` 中追加一条：

```json
{ "plugin": "nas", "name": "NAS", "mode": "tile" }
```

插件目录名使用小写字母、数字和连字符，以字母开头。`pnpm build` 会自动生成注册表，然后 `pnpm start` 使用构建好的插件。开发时新增目录后，重启 `pnpm dev` 即可发现新入口。修改已加入构建的插件是否启用，只需改配置，页面会自动更新。插件应将 `signal` 传给请求，并在读取失败时抛出错误，由看板保留上次成功的快照。

普通插件选择 `gauge`、`stat`、`stats`、`chart`、`note` 或 `photo` 并返回 `{ tiles: [{ id, template, title?, data }] }`。需要精细控制磁贴、尺寸或整墙时可返回 Metro Manifest v1。磁贴 `id` 保持稳定，浏览器保存的布局依赖这些 ID。Agent 可用 `/metro-tiles` 选模板。相关定义见 [模板目录](./src/lib/protocol/templates.ts)、[选砖指南](./.claude/skills/metro-tiles/SKILL.md) 和 [Manifest 协议](./src/lib/protocol/manifest.ts)。

## 配置看板

```json
{
  "title": "大模型额度仪表盘",
  "sources": [
    {
      "app": "quota",
      "plugins": ["magpie", "google"],
      "mode": "page",
      "tiles": [
        { "id": "magpie:quota:magpie:codex", "span": "wide" },
        { "title": "Gemini Models", "span": "square" },
        { "title": "Gemini 4 Argon", "span": "square" }
      ]
    },
    { "app": "photos-example", "plugin": "photos", "tiles": [{ "id": "landscapes", "span": "large" }] },
    { "app": "ci", "url": "http://ci.internal/tiles.json", "name": "构建" }
  ]
}
```

| 字段 | 用途 |
| --- | --- |
| `plugin` | 启用一个本地采集插件，省略 `app` 时采用插件目录名作为 ID |
| `plugins` | 将多个独立插件组成一个源，必须设置稳定的 `app` |
| `url` | 接入已有的 HTTP JSON 数据源。可信、自包含的 `.js` 和 `.mjs` 源也可接入，模块在浏览器执行 |
| `mode` | `page` 构成墙的基底，`tile` 在后面追加磁贴，默认为 `tile` |
| `app`、`name`、`tone`、`size` | 应用身份、名称、固定色相和模板的默认尺寸 |
| `tiles` | 按数组顺序选择该源的磁贴，可为每块指定 `span`。省略时显示该源的全部磁贴，空数组隐藏该源的全部磁贴 |

`tiles` 的每项用源返回的 `id`（无需加 `app` 前缀）或磁贴的精确 `title` 选择，推荐使用稳定的 `id`。上游只提供按位置编号的 Google 分组，默认配置按标题选择。`span` 可用 `square`、`wide`、`large` 等标准尺寸，也可直接填写 `{ "columns": 4, "rows": 4 }`。这些是看板的默认布局，浏览器里保存的排序和有效尺寸覆盖仍然优先。采集插件继续提供自己支持的数据。

每条源选择 `plugin`、`plugins` 或 `url` 中的一种。墙按文件修改时间热加载，页面每分钟或重新可见时检查源列表。可通过 `DASHBOARD_CONFIG` 选择另一份 JSON 配置，`"sources": []` 表示空墙。所有上游请求由服务端发起，手机只访问看板。

## 开始屏幕与照片

网格的 `1×1` 单元始终是正方形。内容超出一屏时，竖屏只上下滚动，横屏只左右滚动，不压缩网格。

默认额度总览显示一块 Codex 和两块 Gemini 额度砖。横屏下 Codex 在左上，两块 Gemini 并排在左下，`4×4` 照片在右侧占四格高，可能需要向右滚动才能看全。竖屏下 Codex 独占首行，两块 Gemini 并排，照片在下方占四格宽。带重置时间的额度砖可以整砖翻面。拖拽和尺寸设置保存在浏览器本地。点磁贴上的播放控件可暂停动态磁贴，系统的减少动态设置同样生效。

默认的「照片」砖轮播山湖、沙丘、海边灯塔和林间瀑布。照片铺满砖面，中、宽、大砖有多图时缓慢移动取景，再淡入下一张。单图和小砖静态显示。素材见 [CC0 图片署名](./public/photos/example/credits.txt)。

1. 把照片放在 `public/photos/`，支持 JPG、PNG、WebP 和 AVIF。生产环境新增静态图片后，重启服务以读取新路径。
2. 编辑 `public/examples/photo-app.json` 的 `data.images`，按顺序放入最多九个 `{ "src": "/photos/文件.jpg", "alt": "照片描述" }`。`data.cover` 可指定小砖封面。已启用的照片会随数据轮询更新。

默认深色主题，可用 `?theme=light` 切换。使用 `?bg=/start-background.svg` 试用磁贴壁纸。带低额度阈值的磁贴会触发可点按的顶部通知。组件和交互细节见 [Metro 组件文档](./src/components/metro/README.md)。

## 目录与验证

| 位置 | 职责 |
| --- | --- |
| `plugins/<id>/` | 各来源的上游请求、凭证使用与磁贴映射 |
| `dashboard.config.json` | 选择启用哪些来源以及它们如何组成墙 |
| `src/lib/protocol/` | 插件契约、模板目录和磁贴协议 |
| `src/lib/server/`、`src/app/api/` | 注册表、采集调度、快照、外部数据代理和 API |
| `src/components/` | 看板编排、通用磁贴组件、额度和趋势内容 |
| `public/` | 示例数据、照片、壁纸和自托管 Selawik 字体 |

`pnpm verify` 运行 lint、类型检查、测试和生产构建。模块边界、缓存行为和部署约定见 [架构文档](./ARCHITECTURE.md)。
