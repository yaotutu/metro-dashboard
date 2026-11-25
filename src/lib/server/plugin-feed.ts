import {
  DEFAULT_REFRESH_MS, MANIFEST_VERSION, MAX_TILES, MIN_REFRESH_MS, parseManifest,
  type FeedSnapshot, type MetroManifest, type TileSpec,
} from '../protocol/manifest';
import type { CollectionPlugin } from '../protocol/collection-plugin';
import { appPayloadToManifest, type AppPayload, type AppPolicy } from '../protocol/templates';
import { pluginLoaders } from './plugins.generated';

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
async function openPluginChannel(pluginId: string) {
  if (pluginUnsubscribes.has(pluginId)) return;
  const load = pluginLoaders.get(pluginId);
  if (!load) return;
  try {
    const { default: plugin } = await load();
    if (!plugin.subscribe) return;
    const unsubscribe = plugin.subscribe(() => {
      // The upstream pushed: re-read, then tell the viewers.
      void refreshPlugin(pluginId).then(() => notifyPlugin(pluginId));
    });
    // Nobody is watching any more (the page closed while we were loading):
    // do not leave an upstream connection open for nobody.
    if (!pluginListeners.get(pluginId)?.size) {
      unsubscribe();
      return;
    }
    pluginUnsubscribes.set(pluginId, unsubscribe);
  } catch {
    // A plugin without a push channel simply keeps polling.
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
export function subscribePlugin(pluginId: string, listener: () => void): () => void {
  const listeners = pluginListeners.get(pluginId) ?? new Set();
  listeners.add(listener);
  pluginListeners.set(pluginId, listeners);
  void openPluginChannel(pluginId);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) closePluginChannel(pluginId);
  };
}

async function collectSnapshot(plugin: CollectionPlugin, signal: AbortSignal): Promise<PluginSnapshot> {
  const payload = await plugin.collect({ signal });
  const appPayload = 'version' in payload ? undefined : payload;
  const manifest = appPayload ? appPayloadToManifest(appPayload) : parseManifest(payload);
  if (!manifest || (payload.tiles.length > 0 && manifest.tiles.length === 0)) {
    throw new Error('invalid collection payload');
  }
  const priorities = new Map<string, number>();
  for (const tile of manifest.tiles) {
    const priority = plugin.tilePriority?.(tile);
    if (typeof priority === 'number' && Number.isFinite(priority)) priorities.set(tile.id, priority);
  }
  return { fetchedAt: new Date().toISOString(), manifest, appPayload, priorities };
}

async function refresh(id: string, entry: Entry, load: () => Promise<{ default: CollectionPlugin }>) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const { default: plugin } = await load();
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error('collection timed out'));
      }, plugin.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    });
    const collecting = collectSnapshot(plugin, controller.signal);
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

function startRead(id: string): Entry | undefined {
  const load = pluginLoaders.get(id);
  if (!load) return undefined;
  const entry = entries.get(id) ?? { snapshot: null, degraded: false, expiresAt: 0 };
  entries.set(id, entry);
  if (!entry.refreshing && !entry.collecting && entry.expiresAt <= Date.now()) {
    entry.refreshing = refresh(id, entry, load).finally(() => { entry.refreshing = undefined; });
  }
  return entry;
}

/** Re-read one plugin on demand — used when the upstream pushes new data. */
async function refreshPlugin(pluginId: string): Promise<PluginSnapshot | null> {
  const load = pluginLoaders.get(pluginId);
  if (!load) return null;
  const entry = entries.get(pluginId) ?? { snapshot: null, degraded: false, expiresAt: 0 };
  entries.set(pluginId, entry);
  if (entry.refreshing) {
    await entry.refreshing;
    return entry.snapshot;
  }
  entry.refreshing = refresh(pluginId, entry, load).finally(() => { entry.refreshing = undefined; });
  await entry.refreshing;
  return entry.snapshot;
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

/** A group shares a wall ID while its members keep independent snapshots. */
export async function getPluginSnapshot(ids: readonly string[], policy: AppPolicy): Promise<FeedSnapshot<MetroManifest> | null> {
  const reads = ids.map(startRead);
  await waitForRefreshes(reads);

  const ordered: { tile: TileSpec; priority: number }[] = [];
  let fetchedAt: string | undefined;
  let refreshMs = Infinity;
  const applyPolicy = Boolean(policy.name || policy.tone || policy.size);
  for (const entry of reads) {
    const snapshot = entry?.snapshot;
    if (!snapshot) continue;
    const { manifest, appPayload, priorities } = snapshot;
    const selected = appPayload && applyPolicy ? appPayloadToManifest(appPayload, policy) ?? manifest : manifest;
    if (!fetchedAt || snapshot.fetchedAt < fetchedAt) fetchedAt = snapshot.fetchedAt;
    refreshMs = Math.min(refreshMs, selected.refreshMs ?? DEFAULT_REFRESH_MS);
    for (const tile of selected.tiles) ordered.push({ tile, priority: priorities.get(tile.id) ?? 0 });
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
