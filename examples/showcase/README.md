# 演示墙

在仓库根目录构建。确认旧实例已停止、端口已释放后，用独立配置启动：

```sh
pnpm build
pnpm plugins:build
pnpm plugins:pack
pnpm plugins:seed
DASHBOARD_CONFIG=examples/showcase/dashboard.json pnpm plugins:start
# In a separate terminal / 另开终端
pnpm start
```

演示使用模拟数据，仍在原首页和 `17342` 端口提供服务。FreeKiosk 只需刷新。录制后如需恢复业务看板，先停止演示实例，再不带 `DASHBOARD_CONFIG` 运行 `pnpm plugins:start`。

默认使用中文演示数据。录制英文素材时，在同一个启动命令前增加 `SHOWCASE_LANGUAGE=en`。
