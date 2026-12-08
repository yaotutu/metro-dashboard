import type { FeedSnapshot } from '@metro-dashboard/plugin-sdk';
import { readDashboardConfig, resolveSourceUrl, type ConfigSource } from './dashboard-config';
import { getPluginSnapshot, subscribePlugin } from './plugin-feed';

const PROXY_TTL_MS = 5_000;
const UPSTREAM_TIMEOUT_MS = 10_000;

type UrlSource = Extract<ConfigSource, { kind: 'url' }>;
type UrlEntry = {
  url: string;
  snapshot: FeedSnapshot | null;
  expiresAt: number;
  refreshing?: Promise<void>;
};
const urlEntries = new Map<string, UrlEntry>();
let registeredSources: readonly ConfigSource[] | undefined;

/** Read an external JSON feed or trusted module through the dashboard server. */
async function readUpstream(source: UrlSource): Promise<unknown> {
  const response = await fetch(resolveSourceUrl(source.url).href, {
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS), cache: 'no-store',
  });
  if (!response.ok) throw new Error(`upstream ${response.status}`);
  if (source.format === 'js') return response.text();

  const body: unknown = await response.json();
  if (typeof body === 'object' && body !== null && 'payload' in body && !('tiles' in body)) {
    if ('degraded' in body && body.degraded) throw new Error('upstream is stale');
    return body.payload;
  }
  return body;
}

async function refreshUrl(entry: UrlEntry, source: UrlSource) {
  try {
    const payload = await readUpstream(source);
    entry.snapshot = { fetchedAt: new Date().toISOString(), degraded: false, payload };
  } catch {
    if (entry.snapshot) entry.snapshot = { ...entry.snapshot, degraded: true };
  } finally {
    entry.expiresAt = Date.now() + PROXY_TTL_MS;
    entry.refreshing = undefined;
  }
}

/** Resolve only registered plugins or URLs. An unavailable source with no snapshot returns null. */
export async function getSourceSnapshot(id: string, format: ConfigSource['format']): Promise<FeedSnapshot | null> {
  const { sources } = readDashboardConfig();
  if (registeredSources !== sources) {
    const urls = new Map(sources.map((source) => [source.id, source.url]));
    for (const [id, entry] of urlEntries) {
      if (urls.get(id) !== entry.url) urlEntries.delete(id);
    }
    registeredSources = sources;
  }
  const source = sources.find((entry) => entry.id === id && entry.format === format);
  if (!source) return null;
  if (source.kind === 'plugin') return getPluginSnapshot(source.plugins, source, source.config, source.id, true);

  const entry = urlEntries.get(id) ?? { url: source.url, snapshot: null, expiresAt: 0 };
  urlEntries.set(id, entry);
  if (entry.expiresAt <= Date.now()) {
    entry.refreshing ??= refreshUrl(entry, source);
    await entry.refreshing;
  }
  return entry.snapshot;
}

/**
 * Subscribe to a source's updates. Plugin sources can push (their upstream streams);
 * URL sources keep polling, so they simply never call the listener.
 */
export function subscribeSource(sourceId: string, listener: () => void): () => void {
  const { sources } = readDashboardConfig();
  const source = sources.find((entry) => entry.id === sourceId && entry.format === 'json');
  if (!source || source.kind !== 'plugin') return () => {};
  const offs = source.plugins.map((pluginId) => subscribePlugin(pluginId, listener, source.config, source.id, true));
  return () => { for (const off of offs) off(); };
}
