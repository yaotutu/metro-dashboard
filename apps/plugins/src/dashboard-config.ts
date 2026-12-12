import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { MAX_SOURCES, pluginIdPattern } from '@metro-dashboard/plugin-sdk';
import { parseSourcePresentation, type SourcePresentation } from '@metro-dashboard/plugin-sdk';

type SourceMode = 'page' | 'tile';

type SourceInput =
  | { kind: 'url'; url: string; plugins?: undefined; format: 'json' | 'js' }
  | { kind: 'plugin'; url?: undefined; plugins: readonly string[]; format: 'json'; config?: Readonly<Record<string, unknown>> };

/** The server's resolved source config. Only public fields reach /api/sources. */
export type ConfigSource = SourceInput & SourcePresentation & {
  /** 'page' entries form the base; 'tile' entries append to it. */
  mode: SourceMode;
  /** Stable source ID used as the prefix for saved tile IDs. */
  id: string;
};

export type DashboardConfig = {
  title: string;
  sources: readonly ConfigSource[];
};

const EMPTY_CONFIG: DashboardConfig = { title: '大模型额度仪表盘', sources: [] };
const isPluginId = (v: unknown): v is string => typeof v === 'string' && pluginIdPattern.test(v);

const playerOrigin = () => process.env.METRO_DASHBOARD_ORIGIN ?? 'http://127.0.0.1:17342';

export function resolveSourceUrl(url: string): URL {
  return new URL(url, playerOrigin());
}

function isSourceUrl(value: unknown): value is string {
  if (typeof value !== 'string' || !/^(https?:\/\/|\/(?![/\\]))/.test(value)) return false;
  try {
    const url = resolveSourceUrl(value);
    return !value.startsWith('/') || url.origin === playerOrigin();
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

function resolveInput({ url, plugin, plugins, config, tile, tiles }: Record<string, unknown>): SourceInput | null {
  if (tile !== undefined || plugins !== undefined || (plugin !== undefined && tiles !== undefined)) return null;
  if (config !== undefined && (typeof plugin !== 'string' || typeof config !== 'object' || config === null || Array.isArray(config))) return null;
  if (plugin === undefined) {
    if (!isSourceUrl(url)) return null;
    const format = /\.(js|mjs)$/.test(resolveSourceUrl(url).pathname) ? 'js' : 'json';
    return { kind: 'url', url, format };
  }
  if (url !== undefined || !isPluginId(plugin)) return null;
  return { kind: 'plugin', plugins: [plugin], format: 'json', ...(config === undefined ? {} : { config: config as Record<string, unknown> }) };
}

/**
 * Resolve the server's registration list. An explicit empty array configures
 * a wall with no sources. A missing or invalid list uses the supplied fallback.
 */
export function resolveDashboardConfig(raw: unknown, fallback = EMPTY_CONFIG): DashboardConfig {
  if (typeof raw !== 'object' || raw === null) return fallback;
  const w = raw as Record<string, unknown>;
  if (!Array.isArray(w.sources)) return fallback;
  const title = typeof w.title === 'string' && w.title.trim() ? w.title : fallback.title;
  if (!w.sources.length) return { title, sources: [] };

  const seenInputs = new Set<string>();
  const seenIds = new Set<string>();
  const sources: ConfigSource[] = [];
  for (const entry of w.sources) {
    if (typeof entry !== 'object' || entry === null) continue;
    const source = entry as Record<string, unknown>;
    const { app, mode } = source;
    const input = resolveInput(source);
    if (!input) continue;
    // Keep a group's layout stable when its membership changes.
    if (app !== undefined && !isAppId(app)) continue;
    const id = typeof app === 'string' ? app : input.kind === 'url' ? idForUrl(input.url) : input.plugins[0];
    const inputKey = input.kind === 'url' ? input.url : `plugins:${input.plugins.join(',')}:${JSON.stringify(input.config) ?? ''}`;
    if (seenIds.has(id) || (input.kind === 'url' && seenInputs.has(inputKey))) continue;
    seenIds.add(id);
    if (input.kind === 'url') seenInputs.add(inputKey);
    sources.push({ ...input, ...parseSourcePresentation(source), id, mode: mode === 'page' ? 'page' : 'tile' });
    if (sources.length >= MAX_SOURCES) break;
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
 * restart; an unreadable file serves the last good config, or an empty wall on first read.
 */
export function readDashboardConfig(): DashboardConfig {
  const configPath = process.env.DASHBOARD_CONFIG;
  const file = configPath
    ? resolve(/* turbopackIgnore: true */ configPath)
    : resolve('dashboard.config.json');
  const previous = cache?.file === file ? cache : null;
  const fallback = previous?.config ?? EMPTY_CONFIG;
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
