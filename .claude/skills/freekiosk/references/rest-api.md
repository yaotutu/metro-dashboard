# FreeKiosk REST API 完整参考

本文件以 **v2.0.0 源码**（`android/app/src/main/java/com/freekiosk/api/KioskHttpServer.kt`）为准，
并标注与 main 分支的差异。base URL：`http://<平板IP>:8080`。

上游文档：<https://github.com/rushb-fr/freekiosk/blob/main/docs/rest-api.md>（MIT）

## 通用约定

| 项 | 规则 |
| --- | --- |
| 协议 | 明文 HTTP（8080），无 HTTPS |
| 认证 | 配了 API key 时必须带 `X-Api-Key: <key>` 头，或把 key 当作 HTTP Basic 的**密码**（用户名随意）。未配 key 时无需凭据 |
| 响应 | JSON：`{"success": true, "data": {...}, "timestamp": 1704672000}`；失败时 `{"success": false, "error": "..."}` |
| 方法 | 多数端点 **GET 和 POST 都接受**，语义相同（`/api/reload` 等）。少数端点 GET 读、POST 写（`/api/brightness`、`/api/volume`）；纯 POST 端点用 GET 调用会返回 405 `This endpoint requires POST with a JSON body` |
| 只读 vs 控制 | **只读端点不受"允许远程控制"开关限制**；所有控制类端点都会先过 `checkControlAllowed()`，被禁时返回 **403 `Remote control is disabled`** |
| 未知路径 | 404 `Endpoint not found` |

## 只读端点（不需控制权限）

| 方法 | 路径 | 返回 |
| --- | --- | --- |
| GET/POST | `/api/status` | 全量状态：电池、屏幕、webview、设备、Wi-Fi、传感器、自动亮度、kiosk、音频、存储、内存、旋转 |
| GET/POST | `/api/health` | `{"status":"ok"}` |
| GET/POST | `/api/info` | IP、hostname、版本、isDeviceOwner、kioskMode、机型、Android 版本、apiLevel、uptime |
| GET/POST | `/api/battery` | 电量、充电、温度、电压、健康度 |
| GET/POST | `/api/wifi` | SSID、信号强度、IP、链路速率、频段 |
| GET/POST | `/api/sensors` | 光线、距离、加速度计（光线/距离在无对应传感器时为 -1） |
| GET/POST | `/api/storage` | 总量、可用、已用、百分比 |
| GET/POST | `/api/memory` | 总量、可用、已用、lowMemory 标志 |
| GET/POST | `/api/screen` | 物理屏是否亮、亮度、屏保是否激活 |
| GET/POST | `/api/location` | 最近定位（需定位权限与 GPS 开启） |
| GET/POST | `/api/rotation` | URL 轮换状态：`enabled`、`urls`、`interval`、`currentIndex` |
| GET/POST | `/api/screenshot` | **PNG 二进制**（当前屏幕整屏） |
| GET/POST | `/api/camera/list` | 摄像头列表、方向、最大分辨率 |
| GET/POST | `/api/camera/photo` | **JPEG 二进制**（查询参数见下） |
| GET | `/api/camera/stream` | **MJPEG 流**（`multipart/x-mixed-replace`，不断开） |
| GET/POST | `/` | 根路径，返回一段说明文本 |

### 摄像头查询参数

`/api/camera/photo` 与 `/api/camera/stream` 通用：

| 参数 | 取值 | 默认 | 说明 |
| --- | --- | --- | --- |
| `camera` | `front` / `back` | `back` | 选摄像头 |
| `quality` | 1–100 | 80 | JPEG 质量 |
| `rotate` | `auto` / `0` / `90` / `180` / `270` | 跟随设置 | 旋转角，非法值 → 400 |
| `width` | 160–3840 | — | 仅 stream：帧宽 |
| `fps` | 1–30 | — | 仅 stream：帧率 |

拍照失败返回 503，错误里说明原因（无权限 / 摄像头被占用 / 设备策略禁用 / 无摄像头 / 超时）。
**截屏外部应用**（多应用/外部应用模式）需要无障碍服务（Android 11+）并开启"允许远程截屏"，
否则 503。

## 控制端点（需"允许远程控制"）

| 方法 | 路径 | Body / 参数 | 说明 |
| --- | --- | --- | --- |
| POST | `/api/url` | `{"url":"https://..."}` | 跳转；`url` 为空 → 400 `URL is required` |
| POST | `/api/navigate` | 同 `/api/url` | `/api/url` 的别名 |
| POST | `/api/mode` | `{"mode":"webview\|external_app\|media_player"}` | 切显示模式并持久化。`webview` 可带 `url`；`external_app` 可带 `package`（省略则恢复已存配置）；`media_player` 用已存播放列表。非法 mode → 400 |
| POST | `/api/js` | `{"code":"..."}` | 在 WebView 执行 JS；**只回"已执行"，不回传表达式的值** |
| POST | `/api/app/launch` | `{"package":"com.x.y"}` | 启动原生 App |
| POST | `/api/tts` | `{"text":"...","language":"zh-CN"}` | 语音播报；`language` 可省，按文字脚本自动判语言（中日韩/阿拉伯/泰文/天城文/西里尔/拉丁） |
| POST | `/api/toast` | `{"text":"..."}` | 系统 Toast |
| POST | `/api/brightness` | `{"value":0-100}` | 设亮度（同时关闭自动亮度）；越界 → 400 |
| POST | `/api/volume` | `{"value":0-100}` | 设媒体音量；越界 → 400 |
| POST | `/api/audio/play` | `{"url":"https://...","loop":false,"volume":50}` | 播放 http 音频；`loop`、`volume` 可省 |
| GET/POST | `/api/audio/stop` | — | 停止播放 |
| GET/POST | `/api/audio/beep` | — | 短促提示音 |
| POST | `/api/remote/text` | `{"text":"..."}` | 向当前焦点输入框输入文本 |
| GET/POST | `/api/screen/on` | — | 点亮/唤醒 |
| GET/POST | `/api/screen/off` | — | 熄屏；无 Device Owner/Admin/无障碍时降级为**亮度归零**（屏还亮） |
| GET/POST | `/api/screensaver/on` | — | 允许屏保（按闲置超时触发） |
| GET/POST | `/api/screensaver/off` | — | 禁用屏保并立即关闭当前屏保 |
| GET/POST | `/api/wake` | — | 唤醒屏保 |
| GET/POST | `/api/reload` | — | 重载当前 WebView |
| GET/POST | `/api/clearCache` | — | 清 WebView 缓存/Cookie/存储/表单数据并重挂 WebView |
| GET/POST | `/api/restart-ui` | — | 重启 FreeKiosk 的 RN 界面（`activity.recreate()`），**不重启设备** |
| GET/POST | `/api/rotation/start` | — | 开始 URL 轮换 |
| GET/POST | `/api/rotation/stop` | — | 停止 URL 轮换 |
| GET/POST | `/api/lock` | — | 锁屏；需 Device Owner 或无障碍，否则失败 |
| GET/POST | `/api/reboot` | — | 重启设备；**仅 Device Owner 可用** |

### 远程按键

| 路径 | 说明 |
| --- | --- |
| `GET|POST /api/remote/{up\|down\|left\|right\|select\|back\|home\|menu\|playpause}` | D-pad 与媒体键。跨应用控制需无障碍服务 |
| `GET|POST /api/remote/keyboard/{key}` | 单键，如 `enter`、`f5`、`escape`、`space` |
| `GET /api/remote/keyboard?map=ctrl+a` | 组合键；`map` 必填，缺失 → 400 |
| `POST /api/remote/text` | 输入文本 |

## 权限矩阵

FreeKiosk 按"权限从强到弱"四档实现同一批动作：

| 能力 | 无权限 | Device Admin | 无障碍服务(API 28+) | Device Owner |
| --- | --- | --- | --- | --- |
| `screen/off` | ⚠️ 仅亮度归零 | ✅ `lockNow()` | ✅ 全局锁屏 | ✅ `lockNow()` |
| `screen/on` | 恢复亮度 | 唤醒设备 | 唤醒设备 | 唤醒设备 |
| `lock` | ❌ 报错 | ✅ | ✅ | ✅ |
| `reboot` | ❌ | ❌ | ❌ | ✅ |
| Kiosk 模式 | ⚠️ 弹系统提示 | ⚠️ | ⚠️ | ✅ 静默 |

要点：**只有 Device Owner 能重启设备**。普通 kiosk 模式下 `lock`/`reboot` 会失败，
`screen/off` 只会把屏幕调黑（看起来像熄屏）。

## 错误码

| 状态 | 含义 |
| --- | --- |
| 400 | 参数缺失或非法（`URL is required`、`mode must be ...`、`Invalid brightness value (0-100)`） |
| 401 | API key 不匹配或缺失 |
| 403 | 平板关闭了远程控制（`Remote control is disabled`） |
| 404 | 路径不存在（`Endpoint not found`） |
| 405 | 纯 POST 端点用了 GET |
| 500 | 服务端错误 |
| 503 | 能力不可用（截屏/拍照/摄像头流），错误里带原因 |

## v2.0.0 与 main 的差异

| 端点/能力 | v2.0.0 | main |
| --- | --- | --- |
| `/api/open-settings`（远程弹 PIN 屏） | ✗ 404 | ✓（2026-11-20 #409，未发版） |
| `/api/navigate` | ✓ | ✓ |
| `/api/rotation*` | ✓ | ✓ |
| `/api/autoBrightness/enable`、`/disable` | ✗（2.0.0 只有 `/api/autoBrightness` 读） | ✓ |
| `/api/remote/home` 无障碍未开时 | 静默失败 | 明确 400 说明原因（#379） |
| 磁贴页自动隐藏导航栏 | ✗ | ✓ |

## 用脚本调

仓库内脚本已把上面全部端点收敛成子命令：

```bash
node .claude/skills/freekiosk/scripts/freekiosk.mjs --help
node .claude/skills/freekiosk/scripts/freekiosk.mjs raw GET /api/rotation   # 兜底任意端点
```
