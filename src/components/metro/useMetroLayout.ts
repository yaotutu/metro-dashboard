'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { applyLayout, emptyMetroLayout, loadSaved, moveId, pruneStalePositions, type MetroLayout, type TilePlacement, type WallOrientation } from './layout';
import type { MetroEntry, TileSpan } from './types';

export const noTilePlacements: readonly TilePlacement[] = [];

/** The Start screen arrangement a user edits by hand: order and sizes, persisted per browser under storageKey. */
export function useMetroLayout(entries: readonly MetroEntry[], storageKey: string | null) {
  const [saved, setSaved] = useState<MetroLayout>(() => loadSaved(typeof window === 'undefined' || storageKey === null ? null : window.localStorage.getItem(storageKey)));

  // A wall that gained a tile outgrows the arrangement the user made by hand.
  const layout = useMemo(() => pruneStalePositions(saved, entries), [saved, entries]);

  useEffect(() => {
    if (storageKey === null) return;
    try {
      const next = JSON.stringify(layout);
      if (window.localStorage.getItem(storageKey) !== next) window.localStorage.setItem(storageKey, next);
    } catch {
      // Private browsing or storage disabled: keep this session's arrangement in memory.
    }
  }, [layout, storageKey]);

  const ordered = useMemo(() => storageKey === null ? entries : applyLayout(entries, layout), [entries, layout, storageKey]);

  const move = useCallback((id: string, toIndex: number) => setSaved((prev) => {
    const ids = applyLayout(entries, prev).map((entry) => entry.id);
    const order = moveId(ids, id, toIndex);
    return order === ids ? prev : { ...prev, order };
  }), [entries]);

  const setSpan = useCallback((id: string, span: TileSpan) => setSaved((prev) => {
    const next = { ...prev, spans: { ...prev.spans, [id]: span } };
    if (!prev.positions) return next;
    const positions = { ...prev.positions };
    for (const axis of ['portrait', 'landscape'] as const) {
      const list = positions[axis];
      const index = list?.findIndex((placement) => placement.id === id) ?? -1;
      // The resized tile keeps its slot if its larger footprint now overlaps another tile.
      if (list && index > 0) positions[axis] = [list[index], ...list.slice(0, index), ...list.slice(index + 1)];
    }
    return { ...next, positions };
  }), []);

  const place = useCallback((placements: readonly TilePlacement[], axis: WallOrientation) => setSaved((prev) => {
    const ids = new Set(placements.map(({ id }) => id));
    const previous = prev.positions?.[axis] ?? noTilePlacements;
    const next = placements.map(({ id, column, row }) => ({ id, column, row }));
    next.push(...previous.filter(({ id }) => !ids.has(id)));
    return { ...prev, positions: { ...prev.positions, [axis]: next.slice(0, 200) } };
  }), []);

  const reset = useCallback(() => setSaved(emptyMetroLayout), []);

  return { ordered, move, setSpan, positions: layout.positions, place, reset };
}
