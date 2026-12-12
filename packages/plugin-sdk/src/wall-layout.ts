import { MAX_SOURCES, MAX_TILES } from './manifest';
import { parseTileDimensions, type TileSpan } from './tile-types';

export type WallLayout = {
  order: string[];
  spans: Record<string, TileSpan>;
};

export type WallLayoutSnapshot = WallLayout & { revision: string };
export const defaultWallLayout: WallLayoutSnapshot = { order: [], spans: {}, revision: '' };

function tileId(value: unknown): value is string {
  return typeof value === 'string' && value.includes(':') && value.length <= 512 && !/[\x00-\x1f]/.test(value);
}

function span(value: unknown): TileSpan | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as Record<string, unknown>;
  const base = parseTileDimensions(item.columns, item.rows);
  if (!base || item.compact === undefined) return base;
  if (!item.compact || typeof item.compact !== 'object') return null;
  const compact = item.compact as Record<string, unknown>;
  const dimensions = parseTileDimensions(compact.columns, compact.rows);
  return dimensions ? { ...base, compact: dimensions } : null;
}

/** Wall overrides use grid footprints and stable, source-prefixed tile IDs. */
export function parseWallLayout(value: unknown): WallLayout | null {
  if (!value || typeof value !== 'object') return null;
  const { order, spans } = value as Record<string, unknown>;
  if (!Array.isArray(order) || order.length > MAX_SOURCES * MAX_TILES || !order.every(tileId)
      || new Set(order).size !== order.length || !spans || typeof spans !== 'object' || Array.isArray(spans)) return null;
  const parsed: [string, TileSpan][] = [];
  for (const [id, raw] of Object.entries(spans)) {
    const size = span(raw);
    if (!tileId(id) || !size || parsed.length >= MAX_SOURCES * MAX_TILES) return null;
    parsed.push([id, size]);
  }
  return { order, spans: Object.fromEntries(parsed) };
}

export function parseWallLayoutSnapshot(value: unknown): WallLayoutSnapshot | null {
  const layout = parseWallLayout(value);
  const revision = (value as { revision?: unknown } | null)?.revision;
  return layout && typeof revision === 'string' ? { ...layout, revision } : null;
}
