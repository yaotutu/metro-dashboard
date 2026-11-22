import { tileSizes, tileTones } from '../../components/metro/types';
import { appPayloadToManifest, type AppPolicy } from '../protocol/templates';
import { sameJson, unwrapManifestPayload, type MetroManifest, type TileSpec } from '../protocol/manifest';

/** Where the player reads manifests from: any HTTP server qualifies. */
export type ManifestSource = {
  /** Stable prefix for tile ids; keeps saved arrangements stable across refreshes. */
  id: string;
  /** json (default) or js — an ES module whose default export (or export function) returns a manifest or app payload. */
  format?: 'json' | 'js';
  /** Fallback refresh cadence when the payload itself doesn't say. */
  refreshMs?: number;
} & AppPolicy;

export const DEFAULT_REFRESH_MS = 60_000;
/**
 * Validate what /api/sources served — same rules the server applies, for
 * defense in depth. The upstream url is dropped on purpose: product sources are
 * fetched server-side, and the browser must not be handed a direct line to them.
 */
export function parseSourcesPayload(raw: unknown): { title?: string; sources: readonly ManifestSource[] } | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const w = raw as Record<string, unknown>;
  if (!Array.isArray(w.sources)) return null;
  const sources: ManifestSource[] = [];
  for (const entry of w.sources) {
    if (typeof entry !== 'object' || entry === null) continue;
    const { id, format, name, tone, size } = entry as Record<string, unknown>;
    if (typeof id !== 'string' || !id) continue;
    sources.push({
      id,
      format: format === 'js' ? 'js' : 'json',
      refreshMs: DEFAULT_REFRESH_MS,
      ...(typeof name === 'string' && name ? { name } : {}),
      ...(typeof tone === 'string' && (tileTones as readonly string[]).includes(tone) ? { tone: tone as AppPolicy['tone'] } : {}),
      ...(typeof size === 'string' && size in tileSizes ? { size: size as AppPolicy['size'] } : {}),
    });
    if (sources.length >= 16) break;
  }
  if (!sources.length && w.sources.length) return null;
  return { ...(typeof w.title === 'string' && w.title ? { title: w.title } : {}), sources };
}

/**
 * Two payload lanes share one pipeline:
 * - a full manifest (version declared, or the feed envelope) — the advanced lane;
 * - an app payload (`tiles: [{ id, template, data }]`) — the business lane; the
 *   template catalog and the app's registered policy fill in everything visual.
 */
export function payloadToManifest(payload: unknown, source: ManifestSource): MetroManifest {
  if (typeof payload === 'object' && payload !== null && ('version' in payload || 'payload' in payload)) {
    return unwrapManifestPayload(payload);
  }
  const app = appPayloadToManifest(payload, source);
  if (!app) throw new Error('payload is neither a manifest nor an app tile list');
  return app;
}

/**
 * Prefix fresh tiles with the source id, reusing the previous tile objects
 * wherever the content is structurally unchanged. React (with memoized tile
 * components) then re-renders only the tiles that actually changed.
 */
export function mergeTiles(sourceId: string, previous: readonly TileSpec[] | undefined, next: readonly TileSpec[]): readonly TileSpec[] {
  const fresh = next.map((tile) => ({ ...tile, id: `${sourceId}:${tile.id}` }));
  if (!previous) return fresh;
  const previousById = new Map(previous.map((tile) => [tile.id, tile]));
  return fresh.map((tile) => {
    const oldTile = previousById.get(tile.id);
    return oldTile && sameJson(tile, oldTile) ? oldTile : tile;
  });
}

export async function loadManifest(source: ManifestSource, signal?: AbortSignal): Promise<MetroManifest> {
  if (source.format === 'js') return importManifestModule(source);
  const response = await fetch(`/api/feed/${encodeURIComponent(source.id)}`, { cache: 'no-store', signal });
  if (!response.ok) throw new Error(`feed request failed (${response.status})`);
  const envelope = await response.json();
  if (typeof envelope !== 'object' || envelope === null || envelope.degraded) throw new Error('feed data is stale');
  return payloadToManifest(envelope.payload, source);
}

/**
 * A JS source is an ES module that default-exports a manifest/app payload, a
 * function returning one, or a payload whose `tiles` is a function — code may
 * compute the data, but the contract stays data-only. The browser imports the
 * module from the player's own endpoint.
 */
async function importManifestModule(source: ManifestSource): Promise<MetroManifest> {
  const url = `/api/module/${encodeURIComponent(source.id)}?_ts=${Date.now()}`;
  // Native import keeps the configured module out of the player's build.
  const mod: { default?: unknown } = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url);
  const exported = mod.default;
  const resolved = typeof exported === 'function' ? await exported() : exported;
  if (typeof resolved !== 'object' || resolved === null) {
    throw new Error('module must default-export a payload or a function returning one');
  }
  const tiles = (resolved as { tiles?: unknown }).tiles;
  const payload = typeof tiles === 'function' ? { ...resolved, tiles: await tiles() } : resolved;
  return payloadToManifest(payload, source);
}
