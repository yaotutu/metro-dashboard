'use client';

import { useSyncExternalStore } from 'react';
import { crossTracks, tileDimensionsFor, type TileProfile } from './tile-sizing';
import type { TileSpan } from './types';

// Keep these in sync with the grid's media rules in metro.css.
const COMPACT_PORTRAIT = '(max-width: 579px) and (orientation: portrait)';
const LANDSCAPE = '(orientation: landscape)';

function subscribe(listener: () => void) {
  const queries = [COMPACT_PORTRAIT, LANDSCAPE].map((query) => window.matchMedia(query));
  for (const query of queries) query.addEventListener('change', listener);
  return () => { for (const query of queries) query.removeEventListener('change', listener); };
}

const portrait = (): TileProfile => 'portrait';
const noSubscription = () => () => {};

function currentProfile(): TileProfile {
  if (window.matchMedia(LANDSCAPE).matches) return 'landscape';
  return window.matchMedia(COMPACT_PORTRAIT).matches ? 'compact-portrait' : 'portrait';
}

export function useTileProfile(responsive = true) {
  return useSyncExternalStore(responsive ? subscribe : noSubscription, responsive ? currentProfile : portrait, portrait);
}

/** Select the number of cells occupied in the current grid. */
export function useTileDimensions(span: TileSpan) {
  const profile = useTileProfile(!!span.compact || span.columns > crossTracks || span.rows > crossTracks);
  return tileDimensionsFor(span, profile);
}
