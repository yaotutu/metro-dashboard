import type { FeedSnapshot, ServerFeed } from './feed-types';

const FEED_TIMEOUT_MS = 30_000;

type Entry = {
  snapshot: FeedSnapshot | null;
  expiresAt: number;
  refreshing: Promise<void> | null;
};

/** Feed caches live for the life of the server process — one shared read per upstream. */
const entries = new Map<string, Entry>();

/**
 * Read-through cache with single-flight refresh:
 * - fresh snapshot → served immediately, no upstream call;
 * - expired with a snapshot → the stale payload is served at once and refreshed in
 *   the background (viewers never wait, upstream is called at most once per TTL);
 * - first read (or a read while nothing is cached) → awaits the upstream; a failure
 *   leaves the cache empty and the route answers 503.
 */
export async function getFeed(feed: ServerFeed<unknown>): Promise<FeedSnapshot | null> {
  let entry = entries.get(feed.id);
  if (!entry) {
    entry = { snapshot: null, expiresAt: 0, refreshing: null };
    entries.set(feed.id, entry);
  }

  if (entry.expiresAt <= Date.now() && !entry.refreshing) {
    entry.refreshing = (async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), FEED_TIMEOUT_MS);
      try {
        const payload = await feed.read(controller.signal);
        entry.snapshot = { fetchedAt: new Date().toISOString(), degraded: false, payload };
        entry.expiresAt = Date.now() + feed.refreshMs;
      } catch {
        // Keep serving the last good payload, flagged degraded; freshness TTL stays
        // expired so the next reader triggers another refresh attempt.
        if (entry.snapshot) entry.snapshot = { ...entry.snapshot, degraded: true };
        entry.expiresAt = Date.now() + Math.min(feed.refreshMs, 5_000);
      } finally {
        clearTimeout(timer);
        entry.refreshing = null;
      }
    })();
  }

  if (!entry.snapshot) {
    await entry.refreshing;
  }
  return entry.snapshot;
}

/** Test seam: forget cached snapshots. */
export function resetFeeds() {
  entries.clear();
}
