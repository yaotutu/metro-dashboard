'use client';

import { useSyncExternalStore } from 'react';
import type { TileDimensions, TileSpan } from './types';

// Keep this in sync with the compact portrait grid rule in metro.css.
const COMPACT_PORTRAIT = '(max-width: 579px) and (orientation: portrait)';

function subscribe(listener: () => void) {
  const media = window.matchMedia(COMPACT_PORTRAIT);
  media.addEventListener('change', listener);
  return () => media.removeEventListener('change', listener);
}

const compactPortrait = () => window.matchMedia(COMPACT_PORTRAIT).matches;
const notCompact = () => false;

/** Select the span used by the current profile, before the grid's fixed-axis cap. */
export function useTileDimensions(span: TileSpan): TileDimensions {
  const compact = useSyncExternalStore(subscribe, compactPortrait, notCompact);
  return compact && span.compact ? span.compact : span;
}
