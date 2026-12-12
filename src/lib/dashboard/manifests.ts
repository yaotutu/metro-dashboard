import { appPayloadToManifest, MAX_SOURCES, sameJson, unwrapManifestPayload, type MetroManifest, type TileSpec } from '@metro-dashboard/plugin-sdk';
import { applyTileLayout, parseSourcePresentation, parseWallLayoutSnapshot, type WallLayoutSnapshot, type SourcePresentation } from '@metro-dashboard/plugin-sdk';

/** Public source metadata. The server keeps plugin IDs and upstream URLs private. */
export type ManifestSource = {
  /** Stable prefix for tile ids; keeps saved arrangements stable across refreshes. */
  id: string;
  revision?: string;
  /** json (default) or js — an ES module whose default export (or export function) returns a manifest or app payload. */
  format?: 'json' | 'js';
} & SourcePresentation;

/**
 * Validate what /api/sources served — same rules the server applies, for
 * defense in depth. The upstream url is dropped on purpose: product sources are
 * fetched server-side, and the browser must not be handed a direct line to them.
 */
export function parseSourcesPayload(raw: unknown): { title?: string; sources: readonly ManifestSource[]; layout?: WallLayoutSnapshot } | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const w = raw as Record<string, unknown>;
  if (!Array.isArray(w.sources)) return null;
  const sources: ManifestSource[] = [];
  for (const entry of w.sources) {
    if (typeof entry !== 'object' || entry === null) continue;
    const source = entry as Record<string, unknown>;
    const { id, format, revision } = source;
    if (typeof id !== 'string' || !id) continue;
    sources.push({ id, format: format === 'js' ? 'js' : 'json', ...(typeof revision === 'string' ? { revision } : {}), ...parseSourcePresentation(source) });
    if (sources.length >= MAX_SOURCES) break;
  }
  if (!sources.length && w.sources.length) return null;
  const layout = parseWallLayoutSnapshot(w.layout);
  return { ...(layout ? { layout } : {}), ...(typeof w.title === 'string' && w.title ? { title: w.title } : {}), sources };
}

/**
 * Two payload lanes share one pipeline:
 * - a full manifest (version declared, or the feed envelope) — the advanced lane;
 * - an app payload (`tiles: [{ id, template, data }]`) — the business lane; the
 *   template catalog and the app's registered policy fill in everything visual.
 */
export function payloadToManifest(payload: unknown, source: ManifestSource): MetroManifest {
  const isManifest = typeof payload === 'object' && payload !== null && ('version' in payload || 'payload' in payload);
  const manifest = isManifest ? unwrapManifestPayload(payload) : appPayloadToManifest(payload, source);
  if (!manifest) throw new Error('payload is neither a manifest nor an app tile list');
  return applyTileLayout(manifest, source.tiles);
}

/**
 * Prefix fresh tiles with the source id, reusing the previous tile objects
 * wherever the content is structurally unchanged. React (with memoized tile
 * components) then re-renders only the tiles that actually changed.
 */
export function mergeTiles(sourceId: string, previous: readonly TileSpec[] | undefined, next: readonly TileSpec[]): readonly TileSpec[] {
  const previousById = previous && new Map(previous.map((tile) => [tile.id, tile]));
  return next.map((tile) => {
    const fresh = { ...tile, id: `${sourceId}:${tile.id}` };
    const oldTile = previousById?.get(fresh.id);
    return oldTile && sameJson(fresh, oldTile) ? oldTile : fresh;
  });
}

export async function loadManifest(source: ManifestSource, signal?: AbortSignal): Promise<{ manifest: MetroManifest; failed: boolean }> {
  if (source.format === 'js') return { manifest: await importManifestModule(source), failed: false };
  const response = await fetch(`/api/feed/${encodeURIComponent(source.id)}`, { cache: 'no-store', signal });
  if (!response.ok) throw new Error(`feed request failed (${response.status})`);
  return manifestFromEnvelope(await response.json(), source);
}

/** Turn a feed envelope into a manifest. The pushed stream sends the same envelope. */
export function manifestFromEnvelope(envelope: unknown, source: ManifestSource): { manifest: MetroManifest; failed: boolean } {
  if (typeof envelope !== 'object' || envelope === null) throw new Error('invalid feed envelope');
  const { payload, degraded } = envelope as { payload?: unknown; degraded?: unknown };
  return { manifest: payloadToManifest(payload, source), failed: degraded === true };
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
