# 快速开始

从演示墙确认安装，再换成自己的配置。你可以在电脑、手机或平板浏览器中使用看板。

## 安装

准备 Git、Node.js 20.9 或更新版本，以及 pnpm 12.10.1。以下命令适用于 macOS、Linux 或 Windows WSL。在本机准备好 Node.js 后，可用 `npm install -g pnpm@12.10.1` 安装 pnpm。

```sh
git clone https://github.com/yaotutu/metro-dashboard.git
cd metro-dashboard
pnpm install --frozen-lockfile
pnpm build
```

如果已经拿到源码，从仓库根目录执行最后两条命令即可。

## 演示模式

```sh
DASHBOARD_CONFIG=examples/showcase/dashboard.json pnpm start
```

在同一局域网的浏览器中输入看板主机的局域网 IPv4 地址，末尾加上 `:17342`。主机地址可在系统网络设置中查看。成功后会看到「Metro Studio · 演示模式」和随模拟数据更新的磁贴。需要英文演示数据时，启动命令前可加 `SHOWCASE_LANGUAGE=en`。

看板绑定所有网卡的 `17342` 端口。开发、演示和生产共用这个端口，切换配置前先用 Ctrl+C 停止前台实例。

## 配置自己的看板

在仓库根目录新建 `dashboard.local.json`，复制下面的完整示例。时钟和示例读数可离线使用，GitHub Stars 需要看板主机能访问 GitHub API。

```json
{
  "title": "我的看板",
  "sources": [
    {
      "plugin": "clock",
      "size": "square",
      "config": { "title": "北京时间", "timeZone": "Asia/Shanghai" }
    },
    {
      "plugin": "github",
      "size": "square",
      "config": { "repo": "yaotutu/metro-dashboard", "alias": "Metro Dashboard" }
    },
    {
      "app": "nas",
      "url": "/examples/nas-app.json"
    }
  ]
}
```

停止演示实例，用新配置启动，再刷新同一个页面。

```sh
DASHBOARD_CONFIG=dashboard.local.json pnpm start
```

看到「我的看板」、时钟和 NAS 示例读数后，可以从 [插件目录](./index.md#插件目录) 添加上海天气、照片或其他来源，或者按 [数据接入指南](./data-sources.md) 接入自己的服务。直接运行 `pnpm start` 会使用仓库的 `dashboard.config.json`。其中的 Magpie 和 Google 额度来源需要各自的上游配置。

- **改配置。** 调整已安装插件的参数或默认尺寸后刷新页面。添加插件目录或修改插件代码后，重新运行 `pnpm build` 并启动。
- **管理凭证。** 把插件需要的环境变量放在进程环境或仓库根目录的 `.env.local`，例如 GitHub Token。修改环境变量后重启看板。
- **排布磁贴。** 长按或右键进入编辑，拖动换位或用底栏改尺寸。横屏左右滑，竖屏上下滑。布局按浏览器和屏幕方向保存，可在编辑栏恢复默认排列。

## 排查启动和接入

- **主机能打开，另一台设备打不开。** 确认设备在同一局域网，主机防火墙允许局域网访问 TCP `17342`，并检查访客 Wi‑Fi 是否隔离设备。
- **启动报端口占用。** 先确认监听者是否为旧看板实例，再停止该实例并重试。
- **页面打开了，单块磁贴缺失。** 在看板地址后加 `/api/sources` 查看源 ID，再试 `/api/feed/<id>`。若响应为 503、空快照或 `degraded: true`，按 [数据源排查](./data-sources.md#接入后的检查顺序) 检查配置、凭证和上游网络。

开发时用 `pnpm dev` 启动看板。维护文档时用 `pnpm docs:dev` 启动文档站，提交前可运行 `pnpm docs:build` 检查静态构建与内部链接。
