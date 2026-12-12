import { crossTracks, parseTileDimensions, type TileDimensions, type MetroSizeOption } from './tile-types';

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
