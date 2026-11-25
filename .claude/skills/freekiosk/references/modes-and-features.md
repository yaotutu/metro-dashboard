# FreeKiosk 模式、功能与权限模型

上游文档：[features-and-modes](https://github.com/rushb-fr/freekiosk/blob/main/docs/features-and-modes.md)、
[installation](https://github.com/rushb-fr/freekiosk/blob/main/docs/installation.md)（MIT）

## 四种显示模式

| 模式 | 干什么 | 切换方式 |
| --- | --- | --- |
| **WebView** | 显示一个网页（看板、HA 面板、自己的系统） | `POST /api/mode {"mode":"webview","url":"..."}` |
| **Dashboard**（WebView 的一种） | 磁贴网格，每块磁贴一个网址，可自定义图标/顺序 | 设置里开 "Use Dashboard Mode" |
| **External App** | 锁到原生 App；`multi` 时是应用宫格，可配每个 App 的图标与名称 | `POST /api/mode {"mode":"external_app","package":"com.x"}` |
| **Media Player** | 播视频/图片/网页/YouTube 的播放列表，带离线缓存 | `POST /api/mode {"mode":"media_player"}` |

模式切换会**持久化**，重启后仍是新模式。

### Dashboard 模式注意

- 磁贴页顶部会显示一条导航条（后退/前进/刷新/主页 + 标题），2.0.0 里**无法隐藏**
  （自动隐藏是 main 才有的功能）。
- 需要多个网址又不想有顶栏：用 **URL Rotation**（轮换列表 ≥2 个 URL），它不受 Dashboard 模式影响。
- 只显示一个网址时，Dashboard 模式没有意义 —— 直接用 WebView 模式，顶栏会随状态栏一起消失。

## 安全与权限

FreeKiosk 的锁定强度取决于平板上授予它的权限：

| 权限等级 | 怎么获得 | 能做到 |
| --- | --- | --- |
| Device Owner | `adb shell dpm set-device-owner com.freekiosk/.DeviceAdminReceiver`（需无账号） | 静默 kiosk、真正熄屏、锁屏、重启设备、系统级屏蔽 |
| Device Admin | 手动在系统设置里授权 | 锁屏、真正熄屏 |
| 无障碍服务 | Settings → Accessibility → 已安装的服务 → FreeKiosk | 锁屏、真正熄屏、跨应用遥控键、截取外部应用画面 |
| 无 | 默认 | 只能基本 kiosk，会弹系统提示；熄屏退化为亮度归零 |

各能力对应的权限见 [rest-api.md 的权限矩阵](./rest-api.md#权限矩阵)。

## 关键功能

| 功能 | 作用 | 在哪配 / 怎么触发 |
| --- | --- | --- |
| URL 轮换 | 按间隔轮播多个网址 | General → URL Rotation；`/api/rotation/start`、`/api/rotation/stop` |
| URL 计划 | 按日期/星期/时段显示不同网址 | General → URL Planner；ADB `url_planner_events` |
| 屏幕计划 | 按星期和作息自动熄屏/点亮 | Display → Screen Schedule；ADB `screen_scheduler_rules` |
| 屏保 | 闲置后进入屏保（可调延迟与屏保亮度） | Display → Screensaver；`/api/screensaver/on|off`、`/api/wake` |
| 闲置返回 | 无人操作后自动回到起始页 | General → Inactivity Return |
| 状态栏 | 顶部电池/Wi-Fi/音量/时间 + 网页导航条 | Display → System Status Bar |
| 返回手势 | 进设置的入口方式 | Security → Return to Settings（连点次数 2–20、超时 500–5000ms） |
| 站点认证 | HTTP Basic Auth | General → Website Authentication |
| URL 过滤 | 黑/白名单限制可访问的网址 | General → URL Filtering |
| 多应用宫格 | 自定义应用列表、图标、名称 | External App → Multi-App + Multi-App appearance |
| 自动重载 | 加载出错后自动重试 | General → Auto Reload |
| 会话重置 | 共享平板上一点就清 Cookie 回首页 | General → Session Reset Button |
| 数字标牌 | 云端编排播放列表（视频/图片/网页/YouTube），支持排期与离线缓存 | FreeKiosk Cloud 的 Digital signage |
| 云端同步 | 远程改配置、下发命令、APK 自更新、设备分组 | FreeKiosk Cloud |
| 备份恢复 | 导出/导入整机配置（含密钥密文） | 设置 → Backup/Restore |
| 扫码/键盘 | 扫码枪当键盘输入；`keyboard_mode=none` 隐藏软键盘 | General → 键盘模式 |

## 部署方式

| 方式 | 工具 | 规模 |
| --- | --- | --- |
| 手动 | 触屏设置 | 单台 |
| ADB 脚本 | 命令行 | 小批量 |
| MDM | 企业工具 | 大规模（官方标注 Coming soon） |

## 选型速查

| 场景 | 推荐模式 |
| --- | --- |
| Home Assistant / 自建看板 | WebView 模式（我们就是这个） |
| 多看板切换 | Dashboard 模式（接受顶栏）或 URL Rotation（无顶栏） |
| 云游戏 / 企业 kiosk | External App + Device Owner |
| 视频/图片轮播 | Media 模式 |
| 多应用共用 | External App + Multi-App |

## 回到设置页

四种方式，按可用性排序：

1. **连点 N 下**（默认 Tap Anywhere / 5 次 / 1500ms）→ PIN 屏 → 密码
2. **角落固定按钮**（Security → Return to Settings 改成 Fixed Button）
3. **音量上键连按 5 次**（需开启 `volume_up_5tap_enabled`）
4. **API/MQTT 远程弹 PIN 屏**（`/api/open-settings`、`set/open_settings`）—— **仅 main 版本**
