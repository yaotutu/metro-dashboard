# 插件端

插件端是独立的 Node 服务，负责安装 npm 插件、采集和维护磁贴来源。页面通过版本化 HTTP API 读取磁贴列表和快照，浏览器使用页面的同源地址。

## 启动

使用 Node 26 或以上版本。在仓库根目录执行：

```sh
pnpm install --frozen-lockfile
pnpm plugins:build
pnpm plugins:pack
pnpm plugins:seed
pnpm plugins:start
```

打包会在 `.metro-plugins/artifacts` 生成独立的 npm 包和官方目录。预装命令适用于可信的本地开发环境。生产也可以通过管理页面按需安装。插件端默认监听内部端口 17343，页面另用 `pnpm build` 和 `pnpm start` 在公开端口 17342 启动。

插件端本身也可以打包。先构建 SDK，再分别打包 `@metro-dashboard/plugin-sdk` 和 `@metro-dashboard/plugin-host`。在独立环境安装这两个 npm 压缩包后，可以直接运行宿主包的 `dist/main.js`，并提供配置及插件包。页面源码与 React、Next.js 依赖均可省略。

## 管理和部署

- 管理界面位于看板的 `/plugins`，供受信任的局域网使用。管理页填写的凭证由插件服务保存，并按授权注入对应插件的工作进程。
- 官方目录是打包时生成的 `catalog.json`。自定义目录通过 `METRO_CUSTOM_CATALOG` 指向同格式的 JSON 文件，也可以直接填写 npm 包名和精确版本。两个来源使用同一安装器和权限模型。
- 插件包的 `package.json.metro` 必须包含 `id`、`apiVersion: 1` 和所需的 `permissions`，入口默认导出用 SDK 注册的插件。安装阶段禁用 npm 生命周期脚本。运行阶段按授权开放网络、环境变量、指定只读路径和子进程。
- Node 权限模型适用于受信任插件的权限约束。开放不受信任的公众插件市场前，需要操作系统级隔离和网络策略。授权子进程的插件尤其需要信任。
- `METRO_PLUGIN_STORE` 指定安装记录和运行目录，`DASHBOARD_CONFIG` 指定磁贴来源配置。跨主机部署时，页面用 `METRO_PLUGIN_ORIGIN` 指向插件端，插件端用 `METRO_DASHBOARD_ORIGIN` 指向页面服务以读取相对 URL 来源。
