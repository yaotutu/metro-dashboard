import { scaledSizeOptions } from '@metro-dashboard/plugin-sdk';
import { tileSizes } from '@metro-dashboard/plugin-sdk';
import {
  DEFAULT_REFRESH_MS, MANIFEST_VERSION, MAX_TILES, MIN_REFRESH_MS, parseManifest, parseSupportedSizes,
  type FeedSnapshot, type MetroManifest, type TileSpec,
} from '@metro-dashboard/plugin-sdk';
import { validatePluginConfig, type CollectionPlugin, type RegisteredCollectionPlugin, appPayloadToManifest, type AppPayload, type AppPolicy } from '@metro-dashboard/plugin-sdk';
import { pluginLoaders, loaderRevision } from './loaders';

const DEFAULT_CACHE_MS = 30_000;
const DEFAULT_TIMEOUT_MS = 10_000;
const FEED_WAIT_MS = 3_000;

type PluginSnapshot = {
  fetchedAt: string;
  manifest: MetroManifest;
  appPayload?: AppPayload;
  priorities: ReadonlyMap<string, number>;
};
type Entry = {
  supportedSizes?: TileSpec['supportedSizes'];
  snapshot: PluginSnapshot | null;
  degraded: boolean;
  expiresAt: number;
  refreshing?: Promise<void>;
  // A plugin that ignores abort must settle before it can start another read.
  collecting?: Promise<PluginSnapshot>;
};
const entries = new Map<string, Entry>();
/** Viewers waiting for the next push of a plugin. */
const pluginListeners = new Map<string, Set<() => void>>();
/** The plugin's own push channel, opened once per plugin. */
const pluginUnsubscribes = new Map<string, () => void>();

function notifyPlugin(pluginId: string) {
  for (const listener of pluginListeners.get(pluginId) ?? []) listener();
}

/** Open the plugin's push channel (if it has one) and keep it open for later subscribers. */
const openingChannels = new Set<string>();

async function openPluginChannel(pluginId: string, key: string, config?: PluginConfig, instanceId?: string, singleTile = false) {
  if (pluginUnsubscribes.has(key) || openingChannels.has(key)) return;
  const load = pluginLoaders.get(pluginId);
  if (!load) return;
  openingChannels.add(key);
  try {
    const { default: plugin } = await load();
    if (!plugin.subscribe) return;
    const metadata = 'metadata' in plugin ? (plugin as RegisteredCollectionPlugin).metadata : undefined;
    if (singleTile) {
      const sizes = parseSupportedSizes(metadata?.supportedSizes);
      if (!sizes) throw new Error('invalid or missing plugin supportedSizes');
    }
    if (metadata) validatePluginConfig(metadata, config);
    const unsubscribe = plugin.subscribe(() => {
      // The upstream pushed: re-read, then tell the viewers.
      void refreshPlugin(pluginId, config, instanceId, singleTile).then(() => notifyPlugin(key));
    }, { config });
    // Nobody is watching any more (the page closed while we were loading):
    // do not leave an upstream connection open for nobody.
    if (!pluginListeners.get(key)?.size) {
      unsubscribe();
      return;
    }
    pluginUnsubscribes.set(key, unsubscribe);
  } catch {
    // A plugin without a push channel simply keeps polling.
  } finally {
    openingChannels.delete(key);
  }
}

/** Close the plugin's push channel — the last viewer left. */
function closePluginChannel(pluginId: string) {
  const unsubscribe = pluginUnsubscribes.get(pluginId);
  if (!unsubscribe) return;
  pluginUnsubscribes.delete(pluginId);
  try {
    unsubscribe();
  } catch {
    // The plugin's own cleanup failed; nothing left to do but drop it.
  }
}

/** Subscribe to a plugin's updates. Returns the unsubscribe function. */
export function subscribePlugin(pluginId: string, listener: () => void, config?: PluginConfig, instanceId?: string, singleTile = false): () => void {
  const key = pluginKey(pluginId, config, instanceId, singleTile);
  const listeners = pluginListeners.get(key) ?? new Set();
  listeners.add(listener);
  pluginListeners.set(key, listeners);
  void openPluginChannel(pluginId, key, config, instanceId, singleTile);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      pluginListeners.delete(key);
      closePluginChannel(key);
    }
  };
}

type PluginConfig = Parameters<CollectionPlugin['collect']>[0]['config'];

async function collectTilePayload(plugin: CollectionPlugin, signal: AbortSignal, config: PluginConfig, previous?: MetroManifest): Promise<AppPayload | MetroManifest> {
  if (!plugin.collectTile) throw new Error('plugin does not support a single tile');
  const content = await plugin.collectTile({ signal, config, previous });
  if (content && typeof content === 'object' && 'content' in content) {
    if (!content.content || (content.content as { block?: unknown }).block === 'cluster' || Object.keys(content).some(key => !['content', 'notification', 'refreshMs'].includes(key))) throw new Error('single-tile plugin must return content only');
    return { version: 1, refreshMs: content.refreshMs, tiles: [{ id: 'tile', span: tileSizes.square, content: content.content, notification: content.notification }] };
  }
  if (!content || typeof content !== 'object' || !('template' in content) || Object.keys(content).some(key => !['template', 'title', 'data'].includes(key))
      || !['gauge', 'stat', 'chart', 'note', 'photo'].includes(content.template)) {
    throw new Error('single-tile plugin must return content only');
  }
  return { tiles: [{ id: 'tile', template: content.template, title: content.title, data: content.data }] };
}

async function collectSnapshot(plugin: CollectionPlugin, signal: AbortSignal, config: PluginConfig, previous?: MetroManifest, singleTile = false): Promise<PluginSnapshot> {
  const payload = singleTile ? await collectTilePayload(plugin, signal, config, previous)
    : await plugin.collect({ signal, config, previous });
  const appPayload = 'version' in payload ? undefined : payload;
  const manifest = appPayload ? appPayloadToManifest(appPayload) : parseManifest(payload);
  if (!manifest || (payload.tiles.length > 0 && manifest.tiles.length === 0)) {
    throw new Error('invalid collection payload');
  }
  const priorities = new Map<string, number>();
  for (const tile of manifest.tiles) {
    const priority = singleTile ? undefined : plugin.tilePriority?.(tile);
    if (typeof priority === 'number' && Number.isFinite(priority)) priorities.set(tile.id, priority);
  }
  return { fetchedAt: new Date().toISOString(), manifest, appPayload, priorities };
}

async function refresh(id: string, entry: Entry, load: () => Promise<{ default: CollectionPlugin }>, config?: PluginConfig, singleTile = false) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const { default: plugin } = await load();
    const metadata = 'metadata' in plugin ? (plugin as RegisteredCollectionPlugin).metadata : undefined;
    if (singleTile) {
      const sizes = parseSupportedSizes(metadata?.supportedSizes);
      if (!sizes) throw new Error('invalid or missing plugin supportedSizes');
      entry.supportedSizes = sizes;
    }
    if (metadata) validatePluginConfig(metadata, config);
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error('collection timed out'));
      }, plugin.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    });
    const collecting = collectSnapshot(plugin, controller.signal, config, entry.snapshot?.manifest, singleTile);
    entry.collecting = collecting;
    const release = () => { entry.collecting = undefined; };
    void collecting.then(release, release);
    entry.snapshot = await Promise.race([collecting, deadline]);
    entry.degraded = false;
    entry.expiresAt = Date.now() + (plugin.cacheMs ?? DEFAULT_CACHE_MS);
  } catch {
    if (!entry.degraded) console.warn(`Collection plugin ${id} failed`);
    entry.degraded = true;
    entry.expiresAt = Date.now() + MIN_REFRESH_MS;
  } finally {
    clearTimeout(timer);
  }
}

function pluginKey(id: string, config?: PluginConfig, instanceId?: string, singleTile = false) {
  return JSON.stringify([id, loaderRevision(id), instanceId, config, singleTile]);
}

function startRead(id: string, config?: PluginConfig, instanceId?: string, force = false, singleTile = false): Entry | undefined {
  const load = pluginLoaders.get(id);
  if (!load) return undefined;
  const key = pluginKey(id, config, instanceId, singleTile);
  const entry = entries.get(key) ?? { snapshot: null, degraded: false, expiresAt: 0 };
  entries.set(key, entry);
  if (!entry.refreshing && !entry.collecting && (force || entry.expiresAt <= Date.now())) {
    entry.refreshing = refresh(id, entry, load, config, singleTile).finally(() => { entry.refreshing = undefined; });
  }
  return entry;
}

async function refreshPlugin(id: string, config?: PluginConfig, instanceId?: string, singleTile = false) {
  await startRead(id, config, instanceId, true, singleTile)?.refreshing;
}

async function waitForRefreshes(reads: readonly (Entry | undefined)[]) {
  const pending = reads.flatMap((entry) => entry?.refreshing ? [entry.refreshing] : []);
  if (!pending.length) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.all(pending),
      new Promise<void>((resolve) => { timer = setTimeout(resolve, FEED_WAIT_MS); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function sizePolicy(supportedSizes: TileSpec['supportedSizes']) {
  return {
    ...(supportedSizes ? { supportedSizes } : {}),
    sizeOptions: supportedSizes ? scaledSizeOptions(supportedSizes) : [],
  };
}

/** A group shares a wall ID while its members keep independent snapshots. */
export async function getPluginSnapshot(ids: readonly string[], policy: AppPolicy, config?: PluginConfig, instanceId?: string, singleTile = false): Promise<FeedSnapshot<MetroManifest> | null> {
  if (singleTile && ids.length !== 1) throw new Error('a single tile requires exactly one plugin');
  if (singleTile) policy = { ...policy, size: policy.size ?? 'square' };
  const reads = ids.map(id => startRead(id, config, instanceId, false, singleTile));
  await waitForRefreshes(reads);

  const ordered: { tile: TileSpec; priority: number }[] = [];
  let fetchedAt: string | undefined;
  let refreshMs = Infinity;
  const applyPolicy = Boolean(policy.name || policy.tone || policy.size);
  for (const entry of reads) {
    const snapshot = entry?.snapshot;
    if (!entry || !snapshot) continue;
    const { manifest, appPayload, priorities } = snapshot;
    const selected = appPayload && applyPolicy ? appPayloadToManifest(appPayload, policy) ?? manifest : manifest;
    if (!fetchedAt || snapshot.fetchedAt < fetchedAt) fetchedAt = snapshot.fetchedAt;
    refreshMs = Math.min(refreshMs, selected.refreshMs ?? DEFAULT_REFRESH_MS);
    for (const tile of selected.tiles) {
      const span = singleTile ? tileSizes[policy.size ?? 'square'] : tile.span;
      ordered.push({
        tile: singleTile ? { ...tile, span, ...sizePolicy(entry.supportedSizes), ...(policy.tone ? { tone: policy.tone } : {}) } : tile,
        priority: priorities.get(tile.id) ?? 0,
      });
    }
  }
  if (!fetchedAt && singleTile) {
    const fallback = appPayloadToManifest({ tiles: [{ id: 'tile', template: 'note', data: { text: '磁贴内容暂不可用' } }] }, policy)!;
    const tiles = fallback.tiles.map(tile => ({ ...tile, ...sizePolicy(reads[0]?.supportedSizes) }));
    return { fetchedAt: new Date().toISOString(), degraded: true, payload: { ...fallback, tiles, refreshMs: MIN_REFRESH_MS } };
  }
  if (!fetchedAt) return null;

  ordered.sort((a, b) => a.priority - b.priority);
  const tiles = new Map<string, TileSpec>();
  for (const { tile } of ordered) {
    if (!tiles.has(tile.id)) tiles.set(tile.id, tile);
    if (tiles.size >= MAX_TILES) break;
  }
  const degraded = reads.some((entry) => !entry?.snapshot || entry.degraded);
  return {
    fetchedAt,
    degraded,
    payload: { version: MANIFEST_VERSION, refreshMs: degraded ? MIN_REFRESH_MS : refreshMs, tiles: [...tiles.values()] },
  };
}

/** Collect and validate a draft without storing it in the published feed cache. */
export async function previewPluginTile(id: string, config: Record<string, unknown>, policy: AppPolicy, signal: AbortSignal) {
  const load = pluginLoaders.get(id);
  if (!load) throw new Error('请先安装插件');
  const { default: plugin } = await load();
  const metadata = (plugin as RegisteredCollectionPlugin).metadata;
  validatePluginConfig(metadata, config);
  const snapshot = await collectSnapshot(plugin, AbortSignal.any([signal, AbortSignal.timeout(plugin.timeoutMs ?? DEFAULT_TIMEOUT_MS)]), config, undefined, true);
  const tile = snapshot.manifest.tiles[0];
  if (!tile) throw new Error('插件未返回可预览的内容');
  const span = tileSizes[policy.size ?? 'square'];
  const supportedSizes = metadata.supportedSizes;
  if (!supportedSizes.some(base => {
    const scale = span.columns / base.columns;
    return Number.isInteger(scale) && scale >= 1 && base.rows * scale === span.rows;
  })) throw new Error('当前插件不支持这个尺寸');
  return { ...tile, span, supportedSizes, ...(policy.tone ? { tone: policy.tone } : {}) };
}
