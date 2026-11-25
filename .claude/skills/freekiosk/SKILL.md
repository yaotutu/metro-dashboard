---
name: freekiosk
description: 通过 REST API / MQTT / ADB 控制局域网内的 FreeKiosk 安卓平板（看板最终运行的宿主）：切换页面地址、重载、截屏、摄像头、亮度音量、屏保与息屏、语音播报、Toast、注入 JS、启动应用、屏幕作息计划、批量部署。当需要"让平板显示某个页面""看看平板屏幕现在是什么""播报一条告警""息屏或唤醒""批量配置平板""远程操作 FreeKiosk"时使用。
---

# FreeKiosk 平板控制

FreeKiosk 是把安卓平板变成全屏看板的开源软件（MIT 许可）。本项目的看板最终就运行在它里面。
它提供**四条远程通道**，不需要人到现场：

| 通道 | 适合 | 参考 |
| --- | --- | --- |
| **REST API**（8080） | 单台平板、随手控制、写脚本 | [references/rest-api.md](./references/rest-api.md) |
| **MQTT** | 多屏编排、接 Home Assistant、不想开 HTTP 端口 | [references/mqtt.md](./references/mqtt.md) |
| **ADB** | 无头部署、批量配置、固化成脚本 | [references/adb-config.md](./references/adb-config.md) |
| **设置界面** | 权限模式、计划、URL 轮换等只能在 UI 里配的项 | [references/modes-and-features.md](./references/modes-and-features.md) |

常用场景走 REST 即可，本技能附带一个零依赖脚本把 40+ 端点收敛成语义化子命令。

## 一次性准备

**平板侧开 API**：屏幕**同一处快速连点 5 下** → 输入 PIN → Settings → **Advanced** →
打开 **Enable REST API** → 确认端口（默认 8080）→ 可选设置 API key → 保存。

**服务端侧配置**：写进仓库根 `.env.local`（已被 gitignore，见 [.env.example](../../../.env.example)）：

```
FREEKIOSK_BASE_URL=http://192.168.55.236:8080
FREEKIOSK_API_KEY=你的key
```

也可用 `FREEKIOSK_HOST` + `FREEKIOSK_PORT` 分开指定。key 通过 `X-Api-Key` 头发送，
**不要**写进 `dashboard.config.json` 或任何浏览器能读到的文件。

## 调用方式

```bash
node .claude/skills/freekiosk/scripts/freekiosk.mjs <子命令> [参数]
```

先自检，确认平板在线、key 正确：

```bash
node .claude/skills/freekiosk/scripts/freekiosk.mjs doctor
```

脚本自动读进程环境和仓库根 `.env.local`；`--help` 列出全部子命令；
JSON 结果打到 stdout，出错写 stderr 并以退出码 1 结束。任意端点用 `raw` 兜底：

```bash
node .claude/skills/freekiosk/scripts/freekiosk.mjs raw GET /api/rotation
node .claude/skills/freekiosk/scripts/freekiosk.mjs raw POST /api/brightness '{"value":40}'
```

## 能干什么

| 目的 | 做法 |
| --- | --- |
| **看** —— 平板现在在显示什么 | `screenshot /tmp/x.png` 后用 Read 工具读图，最可靠 |
| **读** —— 设备健康 | `status`（电量/屏幕/URL/Wi-Fi/内存）、`battery`、`wifi`、`storage`、`memory`、`sensors`、`location` |
| **控制显示** | `url <地址>`、`mode webview\|external_app\|media_player`、`app <包名>`、`reload`、`clear-cache` |
| **声音** | `tts "文本" [--lang zh-CN]`、`play <音频URL>`、`beep`、`toast "文本"`、`volume 40` |
| **屏幕** | `screen on\|off`、`screensaver on\|off`、`wake`、`brightness 60`、`auto-brightness 10 100` |
| **遥控输入** | `remote back`、`key enter`、`shortcut ctrl+a`、`type "文本"`、`js "代码"` |
| **维护** | `restart-ui`（重开界面）、`reload`、`clear-cache`、`lock`、`reboot`（后两个需 Device Owner） |
| **摄像头** | `camera-list`、`camera-photo [路径]`、`raw GET /api/camera/stream`（MJPEG） |

## 任务配方

**告警出声** —— 把磁砖上的红角标变成听得见的警报：

```bash
node .claude/skills/freekiosk/scripts/freekiosk.mjs tts "Codex 额度只剩百分之三" --lang zh-CN
```

**告警放自定义提示音** —— FreeKiosk 能播任意 http 音频，看板服务本身提供静态文件，
把 `alert.mp3` 放进 `public/sounds/` 后：

```bash
node .claude/skills/freekiosk/scripts/freekiosk.mjs play http://192.168.55.195:17342/sounds/alert.mp3
```

**无人值守巡检** —— 只读、无副作用，可定时跑：

```bash
node .claude/skills/freekiosk/scripts/freekiosk.mjs status                  # 电量/Wi-Fi/内存/当前 URL
node .claude/skills/freekiosk/scripts/freekiosk.mjs screenshot /tmp/k.png   # 再读图判断页面渲染
```

低电量、掉线、页面空白都能这样发现。

**现场排障三连**（从轻到重）：

```bash
node .claude/skills/freekiosk/scripts/freekiosk.mjs restart-ui   # 重开 FreeKiosk 界面，不清数据
node .claude/skills/freekiosk/scripts/freekiosk.mjs reload       # 重载网页
node .claude/skills/freekiosk/scripts/freekiosk.mjs clear-cache  # 清 Cookie/localStorage 再重载
```

**切换主题/演示页**：

```bash
node .claude/skills/freekiosk/scripts/freekiosk.mjs url "http://192.168.55.195:17342/?theme=light"
```

**把平板摄像头显示在墙上** —— 看板页面里嵌 MJPEG 流：

```html
<img src="http://192.168.55.236:8080/api/camera/stream" alt="平板摄像头">
```

**批量部署新平板**（见 [references/adb-config.md](./references/adb-config.md)）：

```bash
adb shell dpm set-device-owner com.freekiosk/.DeviceAdminReceiver
adb shell am start -n com.freekiosk/.MainActivity \
  --es pin "1234" --es url "http://192.168.55.195:17342" \
  --es rest_api_enabled "true" --es rest_api_port "8080"
```

## 在本项目里的用法

看板服务固定绑 `0.0.0.0:17342`，平板 WebView 指向 `http://<主机局域网IP>:17342`。
控制方向是**服务端 → 平板**。

- **把平板指到看板**：`url http://<主机IP>:17342/`；改了前端代码后 `reload`。
  注意 17342 上跑的是 `next start`（生产构建），改代码要先 `pnpm build` 再 reload。
- **`reload` 可能拿回旧的 HTML**：重新构建后资源文件名字变了，WebView 的缓存文档仍指向旧
  chunk，结果是白屏、样式全无、只剩首屏文案。此时用 `url` 重新导航（可加 `?v=<时间戳>`
  强制绕过缓存），不要用 `clear-cache` —— 它会连 localStorage 里的磁贴排列一起清掉。
- **确认平板真的在显示什么**：`screenshot` 存图后用 Read 工具读图，比问状态可靠。
- **告警升级为声音**：看板的 `notification` 是磁砖级视觉提醒；要出声就额外 `tts` 播报。
  这条链路目前**未接入**采集流程，需要 agent 或插件另行触发。
- **不重载就驱动页面**：前端若暴露了全局函数，`js "window.__metro.goTo('quota')"` 可直接操作页面。
  `/api/js` 只返回"已执行"，**不回传表达式的值** —— 想看结果得靠截图。
- **验证改动**：`pnpm verify` → 平板 `reload` → `screenshot` 确认渲染。

## 版本差异（重要）

文档写的是 main 分支，实际设备未必有对应端点：

| 能力 | v2.0.0 | v2.1.0-beta.3 | main |
| --- | --- | --- | --- |
| `/api/open-settings` 远程弹 PIN 屏 | ✗ | ✗ | ✓（#409，未发版） |
| 角落序列手势（左上×2 → 右下×2） | ✗ | ✗ | ✓ |
| 同处 N 连击手势（默认返回方式） | ✓ | ✓ | ✓ |
| Dashboard 磁贴页自动隐藏导航栏 | ✗ | ✗ | ✓ |
| `/api/autoBrightness/enable|disable` | ✗ | ✓ | ✓ |
| 下拉刷新 | ✗ | ✓ | ✓ |
| 简体中文界面 | ✗（仅英/法/葡） | ✓ | ✓ |

`info` 报的是 `versionName`：`2.0.0` = versionCode 52，`2.1.0-beta.3` = 55。
旧版调 `open-settings` 返回 `Endpoint not found`，是版本问题不是故障。

## 故障排查

| 现象 | 原因与处理 |
| --- | --- |
| 连接失败/超时 | 平板 IP 变了（`status` 里看 device.ip）、不同网段、平板休眠。脚本会打印实际尝试的地址 |
| `401 Unauthorized` | API key 不匹配或没配，检查 `.env.local` 的 `FREEKIOSK_API_KEY` |
| `403 Forbidden` | 平板关闭了远程控制（设置里的允许控制开关） |
| `404 Endpoint not found` | 端点不存在或版本较老，见版本差异表 |
| `405` | 纯 POST 端点用了 GET |
| `503` | 截屏/拍照不可用：外部应用模式需无障碍服务与"允许远程截屏" |
| `screen/off` 只是变黑 | 无 Device Owner/Admin/无障碍时降级为亮度归零，属正常 |
| `lock`/`reboot` 失败 | 需要 Device Owner 模式 |
| 顶栏还在 | 见 [references/modes-and-features.md](./references/modes-and-features.md) 与下面的排查 |

### 顶栏（网页导航条）排查

v2.0.0 里顶栏（`← → ⟳ ⌂` + 标题）和系统状态栏是**同一个 `StatusBar` 组件**画的两部分，
渲染条件是 `statusBarEnabled || dashboardModeEnabled`。

| Settings 里的状态 | 处理 |
| --- | --- |
| Display → System Status Bar → Show Status Bar = ON | 关掉它 |
| Show Status Bar = OFF 但顶栏还在 | 说明 General → "Use Dashboard Mode" 开着：把 "URL to Display" 填成看板地址，取消勾选 Use Dashboard Mode |

需要多网址又不要顶栏：用 General → **URL Rotation**（不受 Dashboard 模式影响）。
2.0.0 没有"自动隐藏导航栏"，Dashboard 模式下没法单独藏它。

## 注意事项

- `reboot`、`lock`、`clear-cache` 会打断现场，先跟人确认再执行。
- API 是**明文 HTTP**，只在可信局域网内用，别把 8080 映射到公网。
- API key 属于凭证：放 `.env.local` 或进程环境，不进 git，也不让浏览器端读取。
- 端口 17342 只归看板服务一个进程；FreeKiosk 的 8080 在平板上，两者不冲突。
- 拿不准设置项叫什么时，用 `screenshot` 截一张设置界面直接看图，别猜。
