import { crossTracks, tileDimensionsFor, type TileProfile } from './tile-sizing';
import { isSameSpan, parseTileDimensions, type MetroEntry, type TileSpan } from './types';

export type TilePlacement = { id: string; column: number; row: number };
export type WallOrientation = 'portrait' | 'landscape';
const MAX_GRID_LINE = 2400;
const ORIENTATIONS = ['portrait', 'landscape'] as const;

/** What the user rearranged, persisted locally. Older layouts can contain only order and spans. */
export type MetroLayout = {
  order: string[];
  spans: Record<string, TileSpan>;
  positions?: Partial<Record<WallOrientation, TilePlacement[]>>;
};
export const emptyMetroLayout: MetroLayout = { order: [], spans: {} };

/** Display list: saved order first (known ids only), new entries appended; span overrides must be a legal size. */
export function applyLayout<T extends MetroEntry>(entries: readonly T[], saved: MetroLayout): T[] {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const order = saved.order.filter((id) => byId.has(id));
  const seen = new Set(order);
  const arranged: T[] = [];
  for (const id of order) {
    const entry = byId.get(id);
    if (entry) arranged.push(entry);
  }
  arranged.push(...entries.filter((entry) => !seen.has(entry.id)));
  return arranged.map((entry) => {
    const span = saved.spans[entry.id];
    if (!span || (!entry.supportedSizes && !entry.sizeOptions?.some(option => isSameSpan(option.span, span)))) return entry;
    return { ...entry, span };
  });
}

/** Lands an entry on its final index, from either direction. */
export function moveId(order: string[], id: string, toIndex: number): string[] {
  const from = order.indexOf(id);
  if (from < 0) return order;
  const to = Math.max(0, Math.min(toIndex, order.length - 1));
  if (to === from) return order;
  const next = order.filter((entry) => entry !== id);
  next.splice(to, 0, id);
  return next;
}

export type TileFootprint = TilePlacement & { columns: number; rows: number };

export function readTileGrid(grid: HTMLElement) {
  const { columnGap, gridTemplateColumns } = getComputedStyle(grid);
  const gap = parseFloat(columnGap);
  const pitch = parseFloat(gridTemplateColumns) + gap;
  if (!Number.isFinite(pitch) || pitch <= 0) return null;

  const tiles: TileFootprint[] = [];
  for (const tile of grid.querySelectorAll<HTMLElement>(':scope > [data-tile-item][data-widget-id]')) {
    const { gridColumnEnd, gridRowEnd } = getComputedStyle(tile);
    const columns = Number(gridColumnEnd.split(' ')[1]);
    const rows = Number(gridRowEnd.split(' ')[1]);
    if (!tile.dataset.widgetId || !columns || !rows) continue;
    tiles.push({ id: tile.dataset.widgetId, columns, rows,
      column: Math.round(tile.offsetLeft / pitch) + 1,
      row: Math.round(tile.offsetTop / pitch) + 1 });
  }
  return { gap, pitch, tiles };
}

function footprint(position: TilePlacement, entry: MetroEntry, profile: TileProfile): TileFootprint {
  const size = tileDimensionsFor(entry.span, profile);
  const horizontal = profile === 'landscape';
  return {
    id: position.id,
    column: Math.min(position.column, horizontal ? MAX_GRID_LINE : crossTracks - size.columns + 1),
    row: Math.min(position.row, horizontal ? crossTracks - size.rows + 1 : MAX_GRID_LINE),
    ...size,
  };
}

function sharesRows(a: TileFootprint, b: TileFootprint) {
  return a.row < b.row + b.rows && b.row < a.row + a.rows;
}

function overlaps(a: TileFootprint, b: TileFootprint) {
  return a.column < b.column + b.columns && b.column < a.column + a.columns && sharesRows(a, b);
}

/** Close horizontal gaps across the tile's full height, preserving rows and placement priority. */
export function closeHorizontalGaps(tiles: readonly TileFootprint[]) {
  const packed = new Map<string, TileFootprint>();
  for (const tile of [...tiles].sort((a, b) => a.column - b.column)) {
    let column = 0;
    for (const left of packed.values()) {
      if (sharesRows(left, tile)) column = Math.max(column, left.column + left.columns);
    }
    packed.set(tile.id, column && column < tile.column ? { ...tile, column } : tile);
  }
  return tiles.map((tile) => packed.get(tile.id) ?? tile);
}

/** Explicit tiles reserve cells first. CSS Grid fits the rest using the configured packing policy. */
export function resolveTilePlacements(entries: readonly MetroEntry[], positions: readonly TilePlacement[], profile: TileProfile) {
  if (!positions.length) return [];
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const placed: TileFootprint[] = [];
  for (const position of positions) {
    const entry = byId.get(position.id);
    if (!entry) continue;
    const area = footprint(position, entry, profile);
    if (!placed.some((other) => other.id === area.id || overlaps(other, area))) placed.push(area);
  }
  return closeHorizontalGaps(placed);
}

/**
 * Saved positions describe one wall. A tile the arrangement never saw makes that geometry
 * stale: honouring it would push the new tile past the edge of the screen, so the wall
 * falls back to its configured order. Order and sizes survive.
 */
export function pruneStalePositions(layout: MetroLayout, entries: readonly MetroEntry[]): MetroLayout {
  const positions = layout.positions;
  if (!positions) return layout;
  const ids = entries.map((entry) => entry.id);
  let changed = false;
  const kept: NonNullable<MetroLayout['positions']> = {};
  for (const orientation of ORIENTATIONS) {
    const list = positions[orientation];
    if (!list?.length) continue;
    const covered = new Set(list.map(({ id }) => id));
    if (ids.every((id) => covered.has(id))) { kept[orientation] = list; continue; }
    changed = true;
  }
  return changed ? { ...layout, positions: kept } : layout;
}

function nearestFreeCell(tile: TileFootprint, occupied: readonly TileFootprint[], horizontal: boolean) {
  const along = horizontal ? 'column' : 'row';
  const across = horizontal ? 'row' : 'column';
  const length = horizontal ? 'columns' : 'rows';
  const depth = horizontal ? 'rows' : 'columns';
  const end = occupied.reduce((last, other) => Math.max(last, other[along] + other[length]), 1);
  let nearest = { ...tile, [along]: end };
  let distance = Math.abs(end - tile[along]) + 1;
  for (let step = 0; step < distance; step++) {
    const starts = step === 0 ? [tile[along]] : [tile[along] - step, tile[along] + step];
    for (const start of starts) {
      if (start < 1 || start > end) continue;
      for (let cross = 1; cross <= crossTracks - tile[depth] + 1; cross++) {
        const offset = step + Math.abs(cross - tile[across]);
        if (offset >= distance) continue;
        const candidate = { ...tile, [along]: start, [across]: cross };
        if (occupied.some((other) => overlaps(candidate, other))) continue;
        nearest = candidate;
        distance = offset;
      }
    }
  }
  return nearest;
}

/** Resolve overlaps with the drop before closing horizontal gaps. */
export function planTileDrop(board: readonly TileFootprint[], origin: TileFootprint, position: TilePlacement, horizontal: boolean) {
  const dropSlot = { ...origin, ...position };
  const positions = [dropSlot];
  const displaced: TileFootprint[] = [];
  for (const tile of board) {
    if (tile.id === origin.id) continue;
    (overlaps(tile, dropSlot) ? displaced : positions).push(tile);
  }
  displaced.sort((a, b) => b.columns * b.rows - a.columns * a.rows);
  for (const tile of displaced) positions.push(nearestFreeCell(tile, positions, horizontal));

  const [neighbour] = displaced;
  // Halfway between two equal tiles, prefer a local swap to sending the neighbour down the wall.
  if (displaced.length === 1 && neighbour.columns === origin.columns && neighbour.rows === origin.rows
    && overlaps(dropSlot, origin)) {
    const shifted = positions[positions.length - 1];
    const distance = (a: TilePlacement, b: TilePlacement) => Math.abs(a.column - b.column) + Math.abs(a.row - b.row);
    if (distance(neighbour, shifted) >= distance(neighbour, origin)) {
      positions[0] = { ...neighbour, id: origin.id };
      positions[positions.length - 1] = { ...origin, id: neighbour.id };
    }
  }
  const packed = closeHorizontalGaps(positions);
  return { positions: packed, dropSlot: packed[0] };
}

/** localStorage is untrusted input: keep only sane shapes. */
export function loadSaved(raw: string | null): MetroLayout {
  if (!raw) return emptyMetroLayout;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return emptyMetroLayout;
    const { order, spans, positions } = parsed as { order?: unknown; spans?: unknown; positions?: unknown };
    const cleanOrder = Array.isArray(order)
      ? order.filter((id): id is string => typeof id === 'string').slice(0, 200)
      : [];
    const cleanSpans: Record<string, TileSpan> = {};
    if (typeof spans === 'object' && spans !== null) {
      for (const [id, value] of Object.entries(spans as Record<string, unknown>)) {
        const span = toSpan(value);
        if (span) cleanSpans[id] = span;
      }
    }
    const cleanPositions: MetroLayout['positions'] = {};
    if (positions && typeof positions === 'object') {
      for (const orientation of ORIENTATIONS) {
        const list = (positions as Record<string, unknown>)[orientation];
        if (!Array.isArray(list)) continue;
        cleanPositions[orientation] = list.slice(0, 200).filter(isPlacement);
      }
    }
    return {
      order: cleanOrder,
      spans: cleanSpans,
      ...(Object.keys(cleanPositions).length ? { positions: cleanPositions } : {}),
    };
  } catch {
    return emptyMetroLayout;
  }
}

function isPlacement(value: unknown): value is TilePlacement {
  if (typeof value !== 'object' || value === null) return false;
  const { id, column, row } = value as Partial<TilePlacement>;
  const isLine = (line: unknown) => typeof line === 'number' && Number.isInteger(line) && line >= 1 && line <= MAX_GRID_LINE;
  return typeof id === 'string' && id.length > 0 && isLine(column) && isLine(row);
}

function toSpan(value: unknown): TileSpan | null {
  if (typeof value !== 'object' || value === null) return null;
  const { columns, rows, compact } = value as Record<string, unknown>;
  const base = parseTileDimensions(columns, rows);
  if (!base) return null;
  if (compact === undefined) return base;
  const small = toSpan(compact);
  return small ? { columns: base.columns, rows: base.rows, compact: { columns: small.columns, rows: small.rows } } : null;
}
