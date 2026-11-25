# FreeKiosk 无头配置（ADB）

没有屏幕、批量部署、或者要把配置固化成脚本时用这条通道。

上游文档：<https://github.com/rushb-fr/freekiosk/blob/main/docs/adb-configuration.md>（MIT）

## 基本语法

```bash
adb shell am start -n com.freekiosk/.MainActivity [选项...]
```

| 规则 | 说明 |
| --- | --- |
| `--es pin "XXXX"` | **永远必填**，用于认证（新设备用它设 PIN，已有设备用它解锁） |
| 类型可互换 | `--es kiosk_enabled "true"`、`--ez kiosk_enabled true`、`--ei return_tap_count 5` 都行，值一律按文本存 |
| 未知键会报 | FreeKiosk 认不出的键会在设备上弹 toast，并在 `adb logcat \| grep FreeKiosk-ADB` 里点名，不再静默丢弃 |
| JSON 值的引号 | shell 里要单引号包住整个 JSON 数组 |

## 设备准备

```bash
adb devices                       # 确认连上了
adb shell dpm set-device-owner com.freekiosk/.DeviceAdminReceiver   # 一次性，需设备上没有账号
```

Device Owner 设置**要求设备上没有任何用户账号**，有的话先在
Settings → Accounts 里删掉。设了 Device Owner 之后 FreeKiosk 才能自动管理
"显示在其他应用上层"等权限，锁屏、重启设备、真正熄屏才可用。

## 参数表

### WebView / 应用锁定

| 参数 | 说明 |
| --- | --- |
| `--es url "https://..."` | WebView 模式显示的网址 |
| `--es lock_package "com.app"` | 锁定到某个原生 App |
| `--ez auto_start true` | 配置后自动启动被锁的 App |
| `--es external_app_mode "multi"` | `single`（默认）或 `multi`（应用宫格） |
| `--es managed_apps '[...]'` | 多应用列表，JSON 数组 |

`managed_apps` 每项字段：`packageName`（必填）、`displayName`、`showOnHomeScreen`（默认 true）、
`launchOnBoot`（默认 false）、`keepAlive`（崩溃后拉起，默认 false）、`allowAccessibility`（默认 false）。

### Dashboard 磁贴模式

| 参数 | 说明 |
| --- | --- |
| `--ez dashboard_mode true` | 显示磁贴网格而不是单网址（本身会把 display_mode 设成 webview） |
| `--es dashboard_tiles '[...]'` | 磁贴数组 JSON |

每块磁贴：`url`（必填）、`label`（默认取 URL）、`id`、`iconMode`（`favicon`/`image`/`letter`，默认 favicon）、
`iconValue`（image 模式的图片地址）、`order`（顺序）。

### 导航与退出

| 参数 | 说明 |
| --- | --- |
| `--es return_mode "tap_anywhere"` | 怎么进设置：`tap_anywhere`（默认，连点 N 下）、`button`（角落固定按钮）、`corner_sequence`（左上两下+右下两下，3 秒内；仅 main 版本） |
| `--es return_button_position "top-left"` | 固定按钮位置：`top-left`/`top-right`/`bottom-left`/`bottom-right` |
| `--ei return_tap_count 5` | 连点几次进设置 |
| `--ei return_tap_timeout 1500` | 完成全部点击的时间窗（毫秒，从第一次算起）。设置界面限制 500–5000，ADB 任意值都收。脚本驱动手势前调大它 |
| `--ez volume_up_5tap_enabled true` | 连按 5 次音量上键进设置 |
| `--ez webview_back_button_enabled true` | WebView 模式显示页面内返回按钮 |
| `--es overlay_button_visible true` | 外部应用模式显示悬浮返回按钮 |
| `--es overlay_button_position "bottom-right"` | 悬浮按钮位置 |
| `--ei pin_max_attempts 5` | PIN 错误几次后锁定 |
| `--es screen_orientation "landscape"` | `auto`/`portrait`/`landscape`/`reverse_portrait`/`reverse_landscape` |
| `--es keyboard_mode "default"` | 软键盘：`default`/`force_numeric`/`smart`/`none` |

### 锁定与管控

| 参数 | 说明 |
| --- | --- |
| `--ez allow_power_button true` | 允许电源菜单 |
| `--ez allow_notifications false` | 允许通知面板 |
| `--ez allow_system_info false` | 允许系统状态栏信息 |
| `--ez block_factory_reset false` | 下发 `DISALLOW_FACTORY_RESET` 限制 |
| `--ez allow_hardware_screenshot true` | 允许 Power+音量下 截图（仅 Device Owner） |
| `--ez allow_usb_debug_dialog true` | 允许 USB 调试授权弹窗（仅 Device Owner） |
| `--ez keep_screen_on true` | 保持屏幕常亮 |
| `--ez auto_wake_on_screen_off true` | 熄屏后自动再唤醒 |
| `--ez pause_page_screen_off true` | 真正熄屏时暂停页面的定时器与拉图（API 文档说 2.1.0-beta.3 才有，2.0.0 无效） |

### WebView 行为

| 参数 | 说明 |
| --- | --- |
| `--ez auto_reload true` | 加载出错后自动重载 |
| `--ez hide_error_url true` | 错误页不显示网址 |
| `--ez always_load_from_network true` | 每次都从网络取图片/脚本/样式，避免旧缓存 |
| `--ez pdf_viewer_enabled true` | 内嵌 PDF 阅读器；**也是加载 `file://` 的开关** |
| `--ez disable_overscroll true` | 去掉页面顶部/底部的弹性回弹 |
| `--ez pull_to_refresh true` | 下拉刷新（2.1.0-beta.3+） |
| `--ez session_reset_button_enabled true` | 左下角小按钮：清 Cookie/缓存后回到起始页（共用平板用） |
| `--es webview_zoom_level "100"` | 缩放 50–200 |
| `--es webview_zoom_mode "standard"` | `standard`（CSS zoom）或 `fit`（重排） |
| `--ez disable_user_zoom false` | 禁掉双指/双击缩放 |
| `--ez inactivity_return_enabled false` | 闲置后回起始页 |
| `--es inactivity_return_delay "60"` | 闲置秒数 |

### 多 URL

| 参数 | 说明 |
| --- | --- |
| `--ez url_rotation_enabled true` | 开启 URL 轮换 |
| `--es url_rotation_list '["https://a","https://b"]'` | 轮换列表（JSON 数组） |
| `--es url_rotation_interval "30"` | 切换间隔秒，最小 5 |
| `--ez url_rotation_pause_on_touch true` | 有人触摸时暂停轮换 |
| `--es url_rotation_resume_delay "60"` | 多久没触摸后恢复，最小 5 |
| `--ez url_planner_enabled true` | 开启 URL 计划 |
| `--es url_planner_events '[...]'` | 计划事件（JSON 数组，见下） |

`url_planner_events` 每项：`id`、`type`（`oneTime`/`recurring`）、`name`、`url`、`enabled`、
`priority`（1 最高，重叠时高优先级胜）、`startDate`/`endDate`（`YYYY-MM-DD`，含结束日）、
`allDay` 或 `startTime`/`endTime`（`HH:MM`，结束早于开始表示跨夜）、`days`（`0`=周日）。

### URL 过滤

| 参数 | 说明 |
| --- | --- |
| `--ez url_filter_enabled true` | 限制可访问的网址 |
| `--es url_filter_mode "blacklist"` | `blacklist` / `whitelist` |
| `--es url_filter_list '[]'` | 模式列表（JSON 数组） |
| `--ez url_filter_show_feedback true` | 被拦时给用户提示 |

### 屏幕与亮度

| 参数 | 说明 |
| --- | --- |
| `--ez brightness_management_enabled true` | 允许 FreeKiosk 管亮度 |
| `--es default_brightness "0.5"` | 0–1 |
| `--ez auto_brightness_enabled false` | 跟随光线传感器 |
| `--ez screen_scheduler_enabled false` | 开启屏幕计划（作息） |
| `--es screen_scheduler_rules '[]'` | 计划规则（JSON 数组，见下） |
| `--ez screen_scheduler_wake_on_touch true` | 非计划时段触摸可唤醒 |
| `--es screensaver_delay "300000"` | 闲置多久进屏保，**毫秒**（300000 = 5 分钟） |
| `--es screensaver_brightness "0"` | 屏保时的亮度 |

`screen_scheduler_rules` 每条：`id`、`name`、`enabled`、`days`（`0`=周日…`6`=周六）、
`sleepTime`（`HH:MM` 熄屏）、`wakeTime`（`HH:MM` 点亮）。

`wakeTime` 早于 `sleepTime` 时表示**跨夜**，`days` 指的是**开始那晚**；
`wakeTime` 晚于 `sleepTime` 时表示当天的一个时间窗（比如午休）。

```bash
adb shell "am start -n com.freekiosk/.MainActivity --es pin 1234 \
  --ez screen_scheduler_enabled true \
  --es screen_scheduler_rules '[{\"id\":\"office\",\"name\":\"工作日\",\"enabled\":true,\"days\":[1,2,3,4,5],\"sleepTime\":\"17:00\",\"wakeTime\":\"07:00\"}]'"
```

### 状态栏

| 参数 | 说明 |
| --- | --- |
| `--ez status_bar_enabled true` | 显示 FreeKiosk 自己的状态栏 |
| `--ez status_bar_show_battery true` | 电量图标 |
| `--ez status_bar_show_wifi true` | Wi-Fi 图标 |
| `--ez status_bar_show_time true` | 时钟 |
| `--es status_bar_theme "dark"` | `dark` / `light` |

### Kiosk 模式与密码

| 参数 | 说明 |
| --- | --- |
| `--ez kiosk_enabled true` | 开关 kiosk 模式 |
| `--es auto_start true` / `--es auto_launch "true"` | 配置后/开机自启 |
| `--es auto_relaunch "true"` | 被锁的 App 崩了自动拉起（`auto_relaunch_app` 同义） |
| `--es test_mode "false"` | `false`=生产（`back_button_mode=immediate`），`true`=测试 |
| `--es back_button_mode "immediate"` | 返回键行为：`test`/`timer`/`immediate` |
| `--es pin_mode "numeric"` | `numeric`（4–6 位数字）或 `alphanumeric`（字母数字特殊字符） |

### REST API / MQTT / 其它

| 参数 | 说明 |
| --- | --- |
| `--es rest_api_enabled "true"` | 开启 REST API |
| `--es rest_api_port "8080"` | 端口 |
| `--es rest_api_key "secret"` | API key |
| `--es mqtt_enabled "true"` / `--es mqtt_broker_url "host"` / `--es mqtt_port "1883"` / `--es mqtt_username` / `--es mqtt_password` / `--es mqtt_client_id` / `--es mqtt_base_topic "freekiosk"` / `--es mqtt_discovery_prefix "homeassistant"` / `--es mqtt_status_interval "30"` / `--es mqtt_allow_control "true"` / `--es mqtt_device_name "name"` | MQTT，见 [mqtt.md](./mqtt.md) |
| `--es screensaver_enabled "true"` | 屏保开关 |
| `--ez media_player_cache true` | 媒体播放器离线缓存 |
| `--ez media_player_unattended true` | 无人值守播放（卡住 30 秒自动跳过） |
| `--ei media_player_cache_limit_mb 2048` | 缓存上限（MB），逐设备设置 |

## 整包配置（JSON）

一次下发全部设置：

```bash
adb shell am start -n com.freekiosk/.MainActivity --es pin 1234 --es config '{
  "displayMode": "webview",
  "url": "http://192.168.55.195:17342",
  "kioskEnabled": true,
  "restApiEnabled": true,
  "restApiPort": "8080"
}'
```

> PowerShell 会吃掉 JSON 里的双引号，把命令写进 `.sh` 推上去 `adb shell sh /data/local/tmp/x.sh` 执行。

## 批量部署注意

1. **先设 Device Owner**（设备必须无账号），再下发配置。
2. `pin` 每次都要带。
3. 下发后**等它生效**再验证：轮询 `adb shell dumpsys activity` 或看 logcat 里 FreeKiosk-ADB 的输出。
4. 设备掉线重连时 FreeKiosk 会自动拉起（配了 `auto_relaunch`）。
5. 敏感值（MQTT 密码、REST key、PIN）由 FreeKiosk 存进 Android Keychain，导出的备份里也是密文。
