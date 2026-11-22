import { readDashboardConfig, resolveSourceUrl, type ConfigSource } from './dashboard-config';

/**
 * Server-side feeds for every configured source: the player fetches the
 * upstream (URLs resolve here, on the server — 127.0.0.1 means this machine)
 * and the browser only ever talks to this origin. No CORS anywhere, and
 * viewers' phones never need reachability to the data services.
 *
 * Concurrent requests share a refresh when the snapshot expires. A failed
 * refresh keeps the last good payload and marks it as degraded.
 */

const PROXY_TTL_MS = 5_000;
const UPSTREAM_TIMEOUT_MS = 10_000;

type Snapshot = { fetchedAt: string; degraded: boolean; payload: unknown };

type Entry = { url: string; snapshot: Snapshot | null; expiresAt: number; refreshing: Promise<void> | null };
const entries = new Map<string, Entry>();
let registeredSources: readonly ConfigSource[] | undefined;

/** Fetch one JSON source: an upstream envelope is unwrapped, degraded rejected. */
async function readJson(url: string, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(url, { signal, cache: 'no-store' });
  if (!response.ok) throw new Error(`upstream ${response.status}`);
  const body: unknown = await response.json();
  if (typeof body === 'object' && body !== null && 'payload' in body && !('tiles' in body)) {
    const envelope = body as { degraded?: unknown; payload: unknown };
    if (envelope.degraded) throw new Error('upstream is stale');
    return envelope.payload;
  }
  return body;
}

/** Fetch one JS module source as text; the browser imports it same-origin. */
async function readText(url: string, signal: AbortSignal): Promise<string> {
  const response = await fetch(url, { signal, cache: 'no-store' });
  if (!response.ok) throw new Error(`upstream ${response.status}`);
  return response.text();
}

async function refresh(entry: Entry, source: ConfigSource) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const url = resolveSourceUrl(source.url).href;
    const payload = source.format === 'js'
      ? await readText(url, controller.signal)
      : await readJson(url, controller.signal);
    entry.snapshot = { fetchedAt: new Date().toISOString(), degraded: false, payload };
    entry.expiresAt = Date.now() + PROXY_TTL_MS;
  } catch {
    // Keep serving the last good payload, flagged degraded; retry soon.
    if (entry.snapshot) entry.snapshot = { ...entry.snapshot, degraded: true };
    entry.expiresAt = Date.now() + PROXY_TTL_MS;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The snapshot for a configured source, or null when it is unknown / has never
 * succeeded. The config is the allowlist: only registered URLs are fetched.
 */
export async function getProxiedSource(id: string, format: ConfigSource['format']): Promise<Snapshot | null> {
  const { sources } = readDashboardConfig();
  if (registeredSources !== sources) {
    const urls = new Map(sources.map((source) => [source.id, source.url]));
    for (const [key, entry] of entries) {
      if (urls.get(key) !== entry.url) entries.delete(key);
    }
    registeredSources = sources;
  }
  const source = sources.find((entry) => entry.id === id && entry.format === format);
  if (!source) return null;

  const entry = entries.get(id) ?? { url: source.url, snapshot: null, expiresAt: 0, refreshing: null };
  entries.set(id, entry);
  if (entry.expiresAt <= Date.now()) {
    entry.refreshing ??= refresh(entry, source).finally(() => { entry.refreshing = null; });
    await entry.refreshing;
  }
  return entry.snapshot;
}
