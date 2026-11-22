import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { tileSizes, tileTones } from '../../components/metro/types';

/**
 * The wall's source registry, server-side: what dashboard.config.json says the
 * player should display. The client never hardcodes sources — it asks
 * /api/sources, so composing the wall (adding a service's brick, swapping in a
 * whole different page) is done by editing one file, never the client.
 */

/** How one source joins the wall. */
export type SourceMode = 'page' | 'tile';

/** A resolved entry of dashboard.config.json. */
export type ConfigSource = {
  url: string;
  /** 'page' entries form the wall's base (in listed order); 'tile' entries append bricks after them. */
  mode: SourceMode;
  /** Stable across config edits (and URL moves, when `app` is set); keeps saved arrangements working. */
  id: string;
  /** json (default) or js — an ES module returning a manifest or app payload. */
  format: 'json' | 'js';
  /** Display name used by app-payload tiles for titles and source labels. */
  name?: string;
  /** Fixed hue for this app's tiles (app payload lane); omit for the wall rotation. */
  tone?: (typeof tileTones)[number];
  /** Default size for this app's tiles (app payload lane); ignored when the template lacks it. */
  size?: keyof typeof tileSizes;
};

export type DashboardConfig = {
  title: string;
  sources: readonly ConfigSource[];
};

export const MAX_CONFIG_SOURCES = 16;

export const DEFAULT_TITLE = '大模型额度仪表盘';
/** The LLM collector runs as its own service on this machine by default. */
export const DEFAULT_LLM_COLLECTOR_URL = 'http://127.0.0.1:17343/manifest';

const PLAYER_ORIGIN = 'http://127.0.0.1:17342';

export function resolveSourceUrl(url: string): URL {
  return new URL(url, PLAYER_ORIGIN);
}

function isSourceUrl(value: unknown): value is string {
  if (typeof value !== 'string' || !/^(https?:\/\/|\/(?![/\\]))/.test(value)) return false;
  try {
    const url = resolveSourceUrl(value);
    return !value.startsWith('/') || url.origin === PLAYER_ORIGIN;
  } catch {
    return false;
  }
}
const isAppId = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(v);

/** djb2 — a stable id per URL, so a source keeps its identity across config edits. */
function idForUrl(url: string): string {
  let hash = 5381;
  for (const char of url) hash = (hash * 33 + char.charCodeAt(0)) >>> 0;
  return `ext${hash.toString(36)}`;
}

const defaultConfig = (): DashboardConfig => ({
  title: DEFAULT_TITLE,
  // Keeps the historical source id 'quota' so already-saved arrangements survive.
  sources: [{ url: DEFAULT_LLM_COLLECTOR_URL, mode: 'page', id: 'quota', format: 'json' }],
});

/**
 * Resolve the server's registration list. An explicit empty array configures
 * a wall with no sources. A missing or invalid list uses the supplied fallback.
 */
export function resolveDashboardConfig(raw: unknown, fallback = defaultConfig()): DashboardConfig {
  if (typeof raw !== 'object' || raw === null) return fallback;
  const w = raw as Record<string, unknown>;
  if (!Array.isArray(w.sources)) return fallback;
  const title = typeof w.title === 'string' && w.title.trim() ? w.title : fallback.title;
  if (!w.sources.length) return { title, sources: [] };

  const seenUrls = new Set<string>();
  const seenIds = new Set<string>();
  const sources: ConfigSource[] = [];
  for (const entry of w.sources) {
    if (typeof entry !== 'object' || entry === null) continue;
    const { url, mode, app, name, tone, size } = entry as Record<string, unknown>;
    if (!isSourceUrl(url) || seenUrls.has(url)) continue;
    // The app id is platform-issued identity: register it once, keep it stable.
    if (app !== undefined && !isAppId(app)) continue;
    const id = typeof app === 'string' ? app : idForUrl(url);
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    seenUrls.add(url);
    sources.push({
      url,
      mode: mode === 'page' ? 'page' : 'tile',
      id,
      format: /\.(js|mjs)$/.test(resolveSourceUrl(url).pathname) ? 'js' : 'json',
      ...(typeof name === 'string' && name.trim() ? { name } : {}),
      ...(typeof tone === 'string' && (tileTones as readonly string[]).includes(tone) ? { tone: tone as ConfigSource['tone'] } : {}),
      ...(typeof size === 'string' && size in tileSizes ? { size: size as ConfigSource['size'] } : {}),
    });
    if (sources.length >= MAX_CONFIG_SOURCES) break;
  }
  if (!sources.length) return fallback;
  // Stable sort: the page sources (the wall's base) keep listed order, bricks follow.
  const rank = (m: SourceMode) => (m === 'page' ? 0 : 1);
  return { title, sources: sources.sort((a, b) => rank(a.mode) - rank(b.mode)) };
}

let cache: { file: string; mtimeMs: number; config: DashboardConfig } | null = null;

/**
 * Read dashboard.config.json from the project root. Re-reads only when the
 * file's mtime changes, so editing the config reaches open pages without a
 * restart; an unreadable file serves the last good (or default) config.
 */
export function readDashboardConfig(): DashboardConfig {
  const configPath = process.env.DASHBOARD_CONFIG;
  const file = configPath
    ? resolve(/* turbopackIgnore: true */ configPath)
    : resolve('dashboard.config.json');
  const previous = cache?.file === file ? cache : null;
  const fallback = previous?.config ?? (configPath ? { title: 'Metro Dashboard', sources: [] } : defaultConfig());
  try {
    const mtimeMs = statSync(file).mtimeMs;
    if (previous?.mtimeMs === mtimeMs) return previous.config;
    const config = resolveDashboardConfig(JSON.parse(readFileSync(file, 'utf8')), fallback);
    cache = { file, mtimeMs, config };
    return config;
  } catch {
    return fallback;
  }
}
