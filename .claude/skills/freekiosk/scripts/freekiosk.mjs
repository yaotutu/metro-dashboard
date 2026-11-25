#!/usr/bin/env node
// FreeKiosk REST API helper — 控制局域网内的 FreeKiosk 安卓平板。
// 用法见同目录 SKILL.md，或运行 `node freekiosk.mjs --help`。

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const DEFAULT_TIMEOUT_MS = 10_000;

// --- 配置：进程环境 > 仓库根 .env.local > 默认值 -----------------------------

function loadDotEnv(file) {
  if (!existsSync(file)) return;
  try {
    process.loadEnvFile(file);
    return;
  } catch {
    // 退回手工解析
  }
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match) continue;
    const value = match[2].replace(/^(['"])(.*)\1$/, '$2');
    if (!(match[1] in process.env)) process.env[match[1]] = value;
  }
}

loadDotEnv(join(REPO_ROOT, '.env.local'));

const baseUrl = (process.env.FREEKIOSK_BASE_URL || `http://${process.env.FREEKIOSK_HOST || '127.0.0.1'}:${process.env.FREEKIOSK_PORT || '8080'}`).replace(/\/+$/, '');
const apiKey = process.env.FREEKIOSK_API_KEY || '';
const timeoutMs = Number(process.env.FREEKIOSK_TIMEOUT_MS || DEFAULT_TIMEOUT_MS);

// --- HTTP -------------------------------------------------------------------

function parseFlags(argv) {
  const flags = {};
  const rest = [];
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token.startsWith('--')) {
      const name = token.slice(2);
      const next = argv[index + 1];
      if (next === undefined || next.startsWith('--')) {
        flags[name] = true;
      } else {
        flags[name] = next;
        index += 1;
      }
    } else {
      rest.push(token);
    }
  }
  return { flags, rest };
}

async function request(method, path, options = {}) {
  const url = new URL(`${baseUrl}${path}`);
  for (const [key, value] of Object.entries(options.query || {})) url.searchParams.set(key, String(value));

  const headers = {};
  if (apiKey) headers['X-Api-Key'] = apiKey;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  let response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const reason = error.name === 'TimeoutError' ? `超时 ${timeoutMs}ms` : error.cause?.code || error.message;
    throw new Error(`无法连接 ${url.origin}（${reason}）。检查平板 IP、端口和 Wi-Fi。`);
  }

  const contentType = response.headers.get('content-type') || '';

  if (options.binary) {
    if (!response.ok) throw new Error(await errorMessage(response));
    const buffer = Buffer.from(await response.arrayBuffer());
    const extension = options.extension || 'png';
    const file = options.out || join(tmpdir(), `freekiosk-${options.binary}-${Date.now()}.${extension}`);
    writeFileSync(file, buffer);
    return { file, bytes: buffer.length };
  }

  if (contentType.includes('application/json')) {
    const payload = await response.json();
    if (!response.ok || payload?.success === false) {
      throw new Error(payload?.error || `HTTP ${response.status}`);
    }
    return payload;
  }

  const text = await response.text();
  if (!response.ok) throw new Error(text || `HTTP ${response.status}`);
  return text;
}

async function errorMessage(response) {
  try {
    const payload = await response.json();
    return payload?.error || `HTTP ${response.status}`;
  } catch {
    return `HTTP ${response.status}`;
  }
}

// --- 输出 -------------------------------------------------------------------

function emit(value) {
  if (typeof value === 'string') {
    process.stdout.write(`${value}\n`);
    return;
  }
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function fail(message) {
  process.stderr.write(`freekiosk: ${message}\n`);
  process.exitCode = 1;
}

// --- 子命令 -----------------------------------------------------------------

const HELP = `FreeKiosk 控制脚本 — base ${baseUrl}${apiKey ? ' (已配置 API key)' : ' (未配置 API key)'}

用法: node freekiosk.mjs <子命令> [参数]

状态
  status | health | info | battery | wifi | sensors | storage | memory | location
  volume                         读取音量
  screenshot [文件路径]          截屏保存为 PNG（默认写临时目录并打印路径）
  camera-list                    列出摄像头
  camera-photo [文件路径]        拍照保存为 JPEG（--camera front|back --quality 1-100 --rotate auto|0|90|180|270）
  rotation                       URL 轮换状态
  rotation-start | rotation-stop  URL 轮换开关

画面
  reload                         重载当前 WebView
  url <地址>                     跳转到新地址（navigate 为别名）
  mode <webview|external_app|media_player> [--package 包名] [--url 地址]
  js <代码>                      在 WebView 里执行 JavaScript
  app <包名>                     启动外部应用
  clear-cache                    清 WebView 缓存/Cookie/localStorage 并重载

屏幕与声音
  screen on|off                  点亮/熄屏（off 无权限时降级为亮度归零）
  screensaver on|off             屏保开关
  wake                           唤醒屏保
  brightness <0-100>             设置亮度（会关闭自动亮度）
  auto-brightness <最小> <最大> [--offset n]   开启环境光自动亮度
  auto-brightness-off            关闭自动亮度
  volume <0-100>                 设置媒体音量
  beep                           播放提示音
  play <音频地址> [--loop] [--volume n]        播放音频

提醒
  tts <文本> [--lang zh-CN]      语音播报
  toast <文本>                   显示系统 Toast

远程输入
  remote <up|down|left|right|select|back|home|menu|playpause>
  key <按键名>                    例如 key enter、key f5
  shortcut <组合键>               例如 shortcut ctrl+a
  type <文本>                    向当前输入框输入文本

设备维护
  lock | reboot | restart-ui | open-settings
  raw <METHOD> <路径> [JSON 体]   调用任意端点

其他
  doctor                         连通性自检（不打印 API key）
  --help                         本帮助
`;

const commands = {
  status: () => request('GET', '/api/status'),
  health: () => request('GET', '/api/health'),
  info: () => request('GET', '/api/info'),
  battery: () => request('GET', '/api/battery'),
  wifi: () => request('GET', '/api/wifi'),
  sensors: () => request('GET', '/api/sensors'),
  storage: () => request('GET', '/api/storage'),
  memory: () => request('GET', '/api/memory'),
  location: () => request('GET', '/api/location'),
  screenshot: async ([out]) => {
    const result = await request('GET', '/api/screenshot', { binary: 'screenshot', out, extension: 'png' });
    return { file: result.file, bytes: result.bytes };
  },
  'camera-list': () => request('GET', '/api/camera/list'),
  'camera-photo': async ([out], flags) => {
    const query = {};
    if (flags.camera) query.camera = flags.camera;
    if (flags.quality) query.quality = flags.quality;
    if (flags.rotate) query.rotate = flags.rotate;
    const result = await request('GET', '/api/camera/photo', { binary: 'camera-photo', out, extension: 'jpg', query });
    return { file: result.file, bytes: result.bytes };
  },
  rotation: () => request('GET', '/api/rotation'),
  'rotation-start': () => request('POST', '/api/rotation/start'),
  'rotation-stop': () => request('POST', '/api/rotation/stop'),

  reload: () => request('POST', '/api/reload'),
  url: async ([url]) => {
    if (!url) throw new Error('用法: url <地址>');
    return request('POST', '/api/url', { body: { url } });
  },
  navigate: async ([url]) => {
    if (!url) throw new Error('用法: navigate <地址>');
    return request('POST', '/api/navigate', { body: { url } });
  },
  mode: async ([mode], flags) => {
    if (!['webview', 'external_app', 'media_player'].includes(mode)) {
      throw new Error('用法: mode <webview|external_app|media_player> [--package 包名] [--url 地址]');
    }
    const body = { mode };
    if (flags.package) body.package = flags.package;
    if (flags.url) body.url = flags.url;
    return request('POST', '/api/mode', { body });
  },
  js: async ([code]) => {
    if (!code) throw new Error('用法: js <代码>');
    return request('POST', '/api/js', { body: { code } });
  },
  app: async ([pkg]) => {
    if (!pkg) throw new Error('用法: app <包名>');
    return request('POST', '/api/app/launch', { body: { package: pkg } });
  },
  'clear-cache': () => request('POST', '/api/clearCache'),

  screen: async ([action]) => {
    if (!['on', 'off'].includes(action)) throw new Error('用法: screen on|off');
    return request('POST', `/api/screen/${action}`);
  },
  screensaver: async ([action]) => {
    if (!['on', 'off'].includes(action)) throw new Error('用法: screensaver on|off');
    return request('POST', `/api/screensaver/${action}`);
  },
  wake: () => request('POST', '/api/wake'),
  brightness: async ([value]) => {
    const number = Number(value);
    if (!Number.isFinite(number)) throw new Error('用法: brightness <0-100>');
    return request('POST', '/api/brightness', { body: { value: number } });
  },
  'auto-brightness': async ([min, max], flags) => {
    const low = Number(min);
    const high = Number(max);
    if (!Number.isFinite(low) || !Number.isFinite(high)) throw new Error('用法: auto-brightness <最小> <最大> [--offset n]');
    const body = { min: low, max: high };
    if (flags.offset !== undefined) body.offset = Number(flags.offset);
    return request('POST', '/api/autoBrightness/enable', { body });
  },
  'auto-brightness-off': () => request('POST', '/api/autoBrightness/disable'),
  volume: async ([value]) => {
    if (value === undefined) return request('GET', '/api/volume');
    const number = Number(value);
    if (!Number.isFinite(number)) throw new Error('用法: volume [0-100]（不带参数则读取）');
    return request('POST', '/api/volume', { body: { value: number } });
  },
  beep: () => request('POST', '/api/audio/beep'),
  play: async ([url], flags) => {
    if (!url) throw new Error('用法: play <音频地址> [--loop] [--volume n]');
    const body = { url };
    if (flags.loop) body.loop = true;
    if (flags.volume !== undefined) body.volume = Number(flags.volume);
    return request('POST', '/api/audio/play', { body });
  },

  tts: async ([text], flags) => {
    if (!text) throw new Error('用法: tts <文本> [--lang zh-CN]');
    const body = { text };
    if (flags.lang) body.language = flags.lang;
    return request('POST', '/api/tts', { body });
  },
  toast: async ([text]) => {
    if (!text) throw new Error('用法: toast <文本>');
    return request('POST', '/api/toast', { body: { text } });
  },

  remote: async ([key]) => {
    const keys = ['up', 'down', 'left', 'right', 'select', 'back', 'home', 'menu', 'playpause'];
    if (!keys.includes(key)) throw new Error(`用法: remote <${keys.join('|')}>`);
    return request('POST', `/api/remote/${key}`);
  },
  key: async ([key]) => {
    if (!key) throw new Error('用法: key <按键名>');
    return request('POST', `/api/remote/keyboard/${encodeURIComponent(key)}`);
  },
  shortcut: async ([combo]) => {
    if (!combo) throw new Error('用法: shortcut <组合键>');
    return request('GET', '/api/remote/keyboard', { query: { map: combo } });
  },
  type: async ([text]) => {
    if (!text) throw new Error('用法: type <文本>');
    return request('POST', '/api/remote/text', { body: { text } });
  },

  lock: () => request('POST', '/api/lock'),
  reboot: () => request('POST', '/api/reboot'),
  'restart-ui': () => request('POST', '/api/restart-ui'),
  'open-settings': () => request('POST', '/api/open-settings'),

  raw: async ([method, path, body]) => {
    if (!method || !path) throw new Error('用法: raw <METHOD> <路径> [JSON 体]');
    const parsed = body ? JSON.parse(body) : undefined;
    return request(method.toUpperCase(), path.startsWith('/') ? path : `/api/${path}`, { body: parsed });
  },

  doctor: async () => {
    const report = { baseUrl, apiKey: apiKey ? '已配置' : '未配置', reachable: false };
    try {
      const health = await request('GET', '/api/health');
      report.reachable = true;
      report.health = health?.data ?? health;
    } catch (error) {
      report.error = error.message;
    }
    return report;
  },
};

async function main() {
  const argv = process.argv.slice(2);
  if (argv.length === 0 || argv[0] === '--help' || argv[0] === '-h' || argv[0] === 'help') {
    process.stdout.write(HELP);
    return;
  }

  const { flags, rest } = parseFlags(argv);
  const name = rest.shift();
  const handler = commands[name];
  if (!handler) throw new Error(`未知子命令 "${name}"。用 --help 查看可用命令。`);

  emit(await handler(rest, flags));
}

main().catch((error) => fail(error.message));
