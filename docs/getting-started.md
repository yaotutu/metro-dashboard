# 快速开始

在仓库根目录运行：

```sh
pnpm install
pnpm build
pnpm start
```

在同一局域网的浏览器中，用运行看板的主机局域网 IP 加端口 `17342` 打开页面。默认墙上的业务来源可能需要凭证；如果只是想先看看磁贴效果，用下面的演示配置。

## 演示模式

先停止正在运行的看板并确认端口已释放，然后运行：

```sh
DASHBOARD_CONFIG=examples/showcase/dashboard.json pnpm start
```

演示使用模拟数据，地址和端口不变。需要英文演示数据时，在命令前加 `SHOWCASE_LANGUAGE=en`。恢复业务墙时，停止演示实例，再执行 `pnpm start`。

## 接入自己的数据

从 [GitHub Stars](./plugins/github.md) 开始，只需声明仓库和磁贴大小。接已有 JSON、编写采集插件或让外部系统主动上报，见[配置和数据接入](./data-sources.md)。
