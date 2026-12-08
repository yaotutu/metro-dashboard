import { isSameSpan, parseTileDimensions, type MetroSizeOption, type TileDimensions, type TileSpan } from './types';

import { crossTracks } from '@metro-dashboard/plugin-sdk';

export { crossTracks };
export type TileProfile = 'portrait' | 'compact-portrait' | 'landscape';

export function tileDimensionsFor(span: TileSpan, profile: TileProfile): TileDimensions {
  const size = (profile === 'compact-portrait' ? span.compact : undefined) ?? span;
  if (profile === 'landscape') return { columns: size.columns, rows: Math.min(size.rows, crossTracks) };
  return { columns: Math.min(size.columns, crossTracks), rows: size.rows };
}

/** Prefer the closest declared layout when several bases fit the same footprint. */
export function tileLayoutFor(bases: readonly TileDimensions[] | undefined, size: TileDimensions) {
  if (!bases) return { base: size, scale: 1 };
  let match: { base: TileDimensions; scale: number } | undefined;
  for (const base of bases) {
    const scale = size.columns / base.columns;
    if (!Number.isInteger(scale) || scale < 1 || base.rows * scale !== size.rows) continue;
    if (!match || scale < match.scale) match = { base, scale };
  }
  return match;
}

export function supportsTileSize(bases: readonly TileDimensions[] | undefined, size: TileDimensions): boolean {
  return tileLayoutFor(bases, size) !== undefined;
}

export function scaledSizeOptions(bases: readonly TileDimensions[]): MetroSizeOption[] {
  const options = new Map<string, MetroSizeOption>();
  for (const base of bases) {
    for (let scale = 1; ; scale++) {
      const columns = base.columns * scale;
      const rows = base.rows * scale;
      if (Math.min(columns, rows) > crossTracks || !parseTileDimensions(columns, rows)) break;
      const label = `${columns}×${rows}`;
      options.set(label, { id: label, label, span: { columns, rows } });
    }
  }
  return [...options.values()].sort((a, b) => a.span.columns * a.span.rows - b.span.columns * b.span.rows
    || a.span.columns - b.span.columns);
}

export function sizeChoicesFor(options: readonly MetroSizeOption[], activeSpan: TileSpan | undefined, profile: TileProfile) {
  const choices = new Map<string, { option: MetroSizeOption; dimensions: TileDimensions; size: string; active: boolean; rank: number }>();
  const active = activeSpan && tileDimensionsFor(activeSpan, profile);
  for (const option of options) {
    const dimensions = tileDimensionsFor(option.span, profile);
    const { columns, rows } = dimensions;
    const size = `${columns}×${rows}`;
    const configured = profile === 'compact-portrait' ? option.span.compact ?? option.span : option.span;
    const fits = columns === configured.columns && rows === configured.rows;
    // Keep the original active span. Otherwise prefer a native shape over one clamped to the same footprint.
    const rank = activeSpan && isSameSpan(activeSpan, option.span) ? 2 : fits ? 1 : 0;
    if (rank <= (choices.get(size)?.rank ?? -1)) continue;
    choices.set(size, { option, dimensions, size, active: active?.columns === columns && active.rows === rows, rank });
  }
  return [...choices.values()];
}

export function clusterDimensions(span: TileSpan, profile: TileProfile, columns?: number, compactColumns?: number): TileDimensions {
  const available = tileDimensionsFor(span, profile);
  const preferred = profile === 'compact-portrait' ? compactColumns ?? columns : columns;
  return {
    columns: preferred != null && Number.isFinite(preferred)
      ? Math.min(available.columns, Math.max(1, Math.floor(preferred)))
      : available.columns,
    rows: available.rows,
  };
}
