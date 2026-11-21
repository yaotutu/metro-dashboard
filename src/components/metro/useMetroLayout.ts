'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { applyLayout, emptyMetroLayout, loadSaved, moveId, type MetroLayout } from './layout';
import type { MetroEntry, TileSpan } from './types';

/** The Start screen arrangement a user edits by hand: order and sizes, persisted per browser under storageKey. */
export function useMetroLayout(entries: readonly MetroEntry[], storageKey: string) {
  const [saved, setSaved] = useState<MetroLayout>(() => loadSaved(typeof window === 'undefined' ? null : window.localStorage.getItem(storageKey)));

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(saved));
    } catch {
      // Private browsing or storage disabled: keep this session's arrangement in memory.
    }
  }, [saved, storageKey]);

  const ordered = useMemo(() => applyLayout(entries, saved), [entries, saved]);

  const move = useCallback((id: string, toIndex: number) => setSaved((prev) => {
    const ids = applyLayout(entries, prev).map((entry) => entry.id);
    const order = moveId(ids, id, toIndex);
    return order === ids ? prev : { ...prev, order };
  }), [entries]);

  const setSpan = useCallback((id: string, span: TileSpan) => setSaved((prev) => ({ ...prev, spans: { ...prev.spans, [id]: span } })), []);

  const reset = useCallback(() => setSaved(emptyMetroLayout), []);

  return { ordered, move, setSpan, reset };
}
