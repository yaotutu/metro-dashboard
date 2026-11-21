import { isSameSpan, type MetroEntry, type TileSpan } from './types';

/** What the user rearranged, persisted locally: tile order and size overrides. */
export type MetroLayout = { order: string[]; spans: Record<string, TileSpan> };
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
    if (!span || !entry.sizeOptions?.some((option) => isSameSpan(option.span, span))) return entry;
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

/** localStorage is untrusted input: keep only sane shapes. */
export function loadSaved(raw: string | null): MetroLayout {
  if (!raw) return emptyMetroLayout;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return emptyMetroLayout;
    const { order, spans } = parsed as { order?: unknown; spans?: unknown };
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
    return { order: cleanOrder, spans: cleanSpans };
  } catch {
    return emptyMetroLayout;
  }
}

function toSpan(value: unknown): TileSpan | null {
  if (typeof value !== 'object' || value === null) return null;
  const { columns, rows, compact } = value as Record<string, unknown>;
  const base = toDimensions(columns, rows);
  if (!base) return null;
  if (compact === undefined) return base;
  const small = toSpan(compact);
  return small ? { columns: base.columns, rows: base.rows, compact: { columns: small.columns, rows: small.rows } } : null;
}

function toDimensions(columns: unknown, rows: unknown): { columns: number; rows: number } | null {
  return Number.isInteger(columns) && Number.isInteger(rows)
    && (columns as number) >= 1 && (columns as number) <= 12 && (rows as number) >= 1 && (rows as number) <= 12
    ? { columns: columns as number, rows: rows as number }
    : null;
}
