# Metro Dashboard

**简体中文** | [English](./README.md)

**用 Metro UI 动态磁贴展示实时数据。**

Metro Dashboard 把服务状态、模型路由、使用额度和趋势做成一块块会更新的磁贴。方形网格、强调色和翻面动效，让你一眼看见数据变化。

![Metro Dashboard 演示：左右滑动浏览动态磁贴](./docs/media/metro-showcase.gif)

## 快速体验

准备 Git、Node.js 26 或更新版本，以及 pnpm 12.10.1。在 macOS、Linux 或 WSL 的终端中运行：

```sh
git clone https://github.com/yaotutu/metro-dashboard.git
cd metro-dashboard
pnpm install --frozen-lockfile
pnpm build
pnpm plugins:build
pnpm plugins:pack
pnpm plugins:seed
DASHBOARD_CONFIG=examples/showcase/dashboard.json pnpm plugins:start
# In a separate terminal / 另开终端
pnpm start
```

用同一局域网的浏览器打开主机局域网 IP 的 `17342` 端口。演示墙使用模拟数据，无需凭证。[配置自己的看板](./docs/getting-started.md#配置自己的看板) · [插件目录](./docs/index.md#插件目录) · [数据接入](./docs/data-sources.md)

## 让 Agent 接入数据

把下面一行复制给能访问代码工作区的 Agent，替换两处括号内容。数据来源可以是 API 文档、JSON 地址或本地数据文件。

```text
请使用 Metro Dashboard 的 metro-tiles 技能，把【数据来源】的【要展示的读数】接到看板。如果工作区没有仓库，先获取 https://github.com/yaotutu/metro-dashboard.git，然后从仓库根目录读取 .claude/skills/metro-tiles/SKILL.md 并使用同目录的脚本。使用系统已有磁贴，只修改插件和接入配置，最后验证数据接口和页面。
```

技能及脚本与仓库一起维护。[查看 metro-tiles 技能](./.claude/skills/metro-tiles/SKILL.md)

## 磁贴能做什么

- **看见请求走哪条路。** 实时路由砖用一只飞鸟串起发出请求的 Agent、Magpie 和选中的模型。新请求来了，路径会动起来。
- **扫一眼知道状态。** 小方砖适合放延迟、在线数或成功率；额度砖正面显示余量，翻面显示重置时间；趋势砖点开还能看完整图表和数据表。
- **自由排列磁贴。** 在管理页调整磁贴次序和尺寸。横屏左右滑，竖屏上下滑；照片砖可以铺满整个砖面，在多张图片间平移和切换。
- **换成你自己的数据。** 已有磁贴 JSON 可以直接接入；需要认证、聚合或格式转换时，可以用服务端插件。页面服务负责展示，插件端负责采集。

## 实机画面

**首屏：** 全幅照片、实时路由与关键读数。

![演示墙首屏：全幅照片、实时路由与关键读数](./docs/showcase.jpg)

演示使用模拟数据。[查看使用文档](./docs/index.md)。
