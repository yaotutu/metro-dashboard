# FreeKiosk MQTT 通道

REST 之外，FreeKiosk 还有一条 **MQTT** 通道：命令面、状态面、截图/摄像头图片面分开，
还能被 Home Assistant 自动发现。适合"多块屏统一编排""不想开 HTTP 端口""要事件驱动"的场景。

上游文档：<https://github.com/rushb-fr/freekiosk/blob/main/docs/MQTT.md>（MIT）

## 什么时候用 MQTT 而不是 REST

| 场景 | 建议 |
| --- | --- |
| 一台平板、随手调一下 | REST（简单，脚本已封装） |
| 多块屏，要统一编排 | MQTT（一条 broker 管多台，主题天然分层） |
| 不希望平板暴露 HTTP 端口 | MQTT（只连出 broker） |
| 要接 Home Assistant | MQTT（有自动发现，实体直接出现） |
| 需要持续状态流 | MQTT（`state` 定期发布 + retained） |

REST 与 MQTT 可以同时开着，互不冲突。

## 启用

**UI**：Settings → Advanced → MQTT 段 → 打开开关 → 填 broker 地址、端口、账号密码 → 按 **Connect**。
（设置随改随存，但**只有点 Connect 才真正建连**。）

**ADB**（无头）：

```bash
adb shell am start -n com.freekiosk/.MainActivity \
  --es pin "1234" \
  --es mqtt_enabled "true" \
  --es mqtt_broker_url "192.168.55.10" \
  --es mqtt_port "1883" \
  --es mqtt_username "user" --es mqtt_password "pass" \
  --es mqtt_device_name "lobby"
```

**备份恢复**：MQTT 设置包含在 FreeKiosk 的备份里，配好一台导出给其它设备。

## 配置项

| 设置 | 默认 | 说明 |
| --- | --- | --- |
| Enable MQTT | Off | 总开关 |
| Broker URL | 空 | 必填，broker 主机名或 IP |
| Port | 1883 | 1–65535 |
| Username / Password | 空 | 密码存 Android Keychain |
| Client ID | 自动 | 空则 `freekiosk_{deviceId}` |
| Device Name | 空 | 主题里的设备名，空则用 Android ID |
| Base Topic | `freekiosk` | 主题前缀 |
| Discovery Prefix | `homeassistant` | HA 自动发现前缀 |
| Status Interval | 30 秒 | 状态发布间隔（5–3600） |
| Allow Remote Control | On | 是否接受 MQTT 指令 |
| Always-on Motion Detection | Off | 常开摄像头做移动侦测（耗电） |

## 主题结构

以 `deviceName=lobby`、base topic `freekiosk` 为例：

| 用途 | 主题 | QoS | Retained |
| --- | --- | --- | --- |
| 在线状态（LWT） | `freekiosk/lobby/availability` | 1 | 是 |
| 全量状态 | `freekiosk/lobby/state` | 0 | 是 |
| 指令 | `freekiosk/lobby/set/{entity}` | 1 | 否 |
| 截图（JPEG） | `freekiosk/lobby/image/screenshot` | 0 | 是 |
| 摄像头画面 | `freekiosk/lobby/image/camera_front` / `camera_back` | 0 | 是 |
| HA 发现 | `homeassistant/{component}/freekiosk_{deviceId}/{objectId}/config` | 1 | 是 |

**Topic ID** = 配置的 Device Name（小写、空格转下划线），没设则用 ANDROID_ID。

在线状态：连上时发布 `online`；异常断开靠 LWT 发布 `offline`；主动断开也会先发 `offline`。

## 状态 payload

`state` 定期发布（默认 30 秒），内容与 REST `/api/status` 基本一致：

```json
{
  "battery": { "level": 85, "charging": true },
  "screen":  { "on": true, "brightness": 75, "screensaverActive": false },
  "wifi":    { "ssid": "HomeNetwork", "signalLevel": 83, "ip": "192.168.1.50" },
  "device":  { "ip": "192.168.1.50", "version": "2.0.0", "kioskMode": true, "isDeviceOwner": true },
  "sensors": { "light": 150.5 },
  "memory":  { "usedPercent": 41 },
  "storage": { "availableMB": 27685 },
  "audio":   { "volume": 50 },
  "webview": { "currentUrl": "http://192.168.55.195:17342" }
}
```

## 命令表

发布到 `freekiosk/<device>/set/<entity>`：

| Topic 后缀 | 载荷 | 作用 |
| --- | --- | --- |
| `brightness` | 0–100 | 设置亮度 |
| `volume` | 0–100 | 设置音量 |
| `screen` | `ON` / `OFF` | 点亮 / 熄屏 |
| `screensaver` | `ON` / `OFF` | 屏保开关 |
| `auto_brightness` | `ON` / `OFF` | 跟随光线传感器 |
| `motion_always_on` | `ON` / `OFF` | 常开移动侦测 |
| `reload` | 任意 | 重载 WebView |
| `wake` | 任意 | 唤醒屏保 |
| `reboot` | 任意 | 重启设备（需 Device Owner） |
| `clear_cache` | 任意 | 清 WebView 缓存 |
| `lock` | 任意 | 锁屏 |
| `open_settings` | 任意 | 弹出 PIN 屏进设置（**仅 main 版本**） |
| `url` | URL 字符串 | 跳转 |
| `mode` | JSON `{"mode":"webview","url":"..."}` | 切显示模式 |
| `tts` | 文本 | 语音播报 |
| `toast` | 文本 | 系统提示 |
| `launch_app` | 包名 | 启动原生 App |
| `execute_js` | JS 代码 | 在 WebView 执行 JS |
| `audio_play` | JSON `{"url":"...","loop":false,"volume":50}` | 播放音频 |
| `audio_stop` / `audio_beep` | 任意 | 停止 / 提示音 |
| `rotation_start` / `rotation_stop` | 任意 | URL 轮换开关 |
| `restart_ui` | 任意 | 重启 FreeKiosk 界面 |
| `remote_up` … `remote_home` | `PRESS` | 遥控按键 |
| `remote_text` | 文本 | 输入文本 |

## Home Assistant 自动发现

开启后，HA 里自动出现实体：电量、屏幕状态、亮度（可调）、音量（可调）、Wi-Fi、
传感器、存储/内存、摄像头（MJPEG）、截图（image）、按钮（reload / wake / lock / reboot）、
以及一个 **Open Settings** 按钮（打开 PIN 屏）。

前提：HA 侧 MQTT Discovery 已启用；跨网络（公网 HA）需要额外打通。

## 图片发布

Settings → MQTT 里开启 **Publish Screenshot** / **Publish Camera Snapshots**（默认关）。
开启后按设定间隔把 JPEG 发到 `image/` 主题（retained），HA 的 image 实体直接消费。

## 测试

```bash
# 订阅状态
mosquitto_sub -h 192.168.55.10 -t 'freekiosk/#' -v

# 发指令
mosquitto_pub -h 192.168.55.10 -t 'freekiosk/lobby/set/tts' -m '看板已更新'
mosquitto_pub -h 192.168.55.10 -t 'freekiosk/lobby/set/reload' -m ''
```

## 与本项目的关系

我们看板服务本身可以当 MQTT broker 的**替代**：REST 通道已经覆盖了 MQTT 的全部瞬时动作，
状态也可以靠 `/api/status` 轮询拿到。真正用得上 MQTT 的场景是"多块屏统一编排"或"接 HA"。
如果将来上多块屏，参考本文件在项目里加一个 MQTT 采集插件（`plugins/<id>/index.ts`）。
