import { tileSizes, type DashboardWidget, type TileSpan } from './widgets';

export type SizeId = keyof typeof tileSizes;
export const sizeLabels: Record<SizeId, string> = { small: '小', square: '中', tall: '高', wide: '宽', large: '大', xl: '巨' };

function size(id: SizeId) {
  return { id, label: sizeLabels[id], span: tileSizes[id] as TileSpan };
}

/**
 * Windows Phone offered only the sizes a tile supports. The wall's persistence only
 * accepts overrides found here (see metro/layout.ts).
 */
export function sizeOptionsFor(widget: DashboardWidget): { id: SizeId; label: string; span: TileSpan }[] {
  switch (widget.kind) {
    case 'quota':
      // Accounts with more windows breathe at 高/大.
      return [size('square'), size('wide'), size('tall'), size('large')];
    case 'notice':
      return [size('square'), size('wide')];
    case 'trend':
      // The trend tile keeps its own extra-wide span as 宽, plus a half-screen 巨.
      return [{ id: 'wide', label: sizeLabels.wide, span: widget.span }, size('large'), size('xl')];
    default:
      return [];
  }
}
