export const crossTracks = 4;

/** Sizes are expressed in grid cells, never pixels. The grid clamps width to the current profile. */
export type TileDimensions = { columns: number; rows: number };
export type TileSpan = TileDimensions & { compact?: TileDimensions };

export function parseTileDimensions(columns: unknown, rows: unknown): TileDimensions | null {
  if (typeof columns !== 'number' || typeof rows !== 'number') return null;
  return Number.isInteger(columns) && Number.isInteger(rows)
    && columns >= 1 && columns <= 12 && rows >= 1 && rows <= 12 ? { columns, rows } : null;
}

export const tileSizes = {
  small: { columns: 1, rows: 1 },
  square: { columns: 2, rows: 2 },
  tall: { columns: 2, rows: 4 },
  wide: { columns: 4, rows: 2 },
  large: { columns: 4, rows: 4 },
  xl: { columns: 6, rows: 4 },
} as const satisfies Record<string, TileSpan>;

/**
 * Tile background hues, in wall rotation order. Consecutive entries are checked for
 * color-vision separation; keep that property when editing. Tile captions always
 * repeat the identity in text, so hue is a secondary channel.
 */
export const tileTones = ['accent', 'emerald', 'violet', 'petrol', 'crimson', 'orange', 'magenta'] as const;
export type TileTone = (typeof tileTones)[number];

/** The icon set the kit can draw; extend the registry in TileGlyph. */
export const tileIcons = [
  'activity', 'calendar', 'cost', 'download', 'upload', 'layers',
  'gauge', 'wallet', 'bird', 'sparkles', 'alert', 'info', 'settings',
] as const;
export type TileIcon = (typeof tileIcons)[number];

export function isSameSpan(a: TileSpan, b: TileSpan): boolean {
  return a.columns === b.columns && a.rows === b.rows
    && a.compact?.columns === b.compact?.columns && a.compact?.rows === b.compact?.rows;
}

/** One size the resize picker may offer for a tile, drawn as the WP size glyphs. */
export type MetroSizeOption = { id: string; label: string; span: TileSpan };

/** One image in a photo tile, already resolved by the host application. */
export type MetroPhotoImage = { src: string; alt?: string };
