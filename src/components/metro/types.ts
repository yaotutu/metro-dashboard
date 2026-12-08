import type { MetroSizeOption, TileDimensions, TileIcon, TileSpan } from '@metro-dashboard/plugin-sdk';

export {
  isSameSpan, parseTileDimensions, tileIcons, tileSizes, tileTones,
  type MetroPhotoImage, type MetroSizeOption, type TileDimensions, type TileIcon, type TileSpan, type TileTone,
} from '@metro-dashboard/plugin-sdk';

/** One face of a stat tile: a value with optional unit, label and icon. */
export type MetroStatFace = { value: string; label?: string; unit?: string; icon?: TileIcon };
export type MetroStatData = { title: string; primary: MetroStatFace; alternate?: MetroStatFace };

/** What the wall needs to arrange a tile: identity, size, and the sizes it may become. */
export type MetroEntry = {
  /** Stable across refreshes; arrangement and toasts key on it. */
  id: string;
  span: TileSpan;
  /** Offered in the resize picker; leave out (or empty) for tiles that cannot resize. */
  sizeOptions?: readonly MetroSizeOption[];
  /** Base layouts supported by this content, before integer scaling. */
  supportedSizes?: readonly TileDimensions[];
};

/** A Windows Phone toast: one banner, one message, raised by a data event. */
export type ToastEvent = {
  /** The queue dedupes and keys on this; callers make it unique per occurrence. */
  id: string;
  icon: TileIcon;
  title: string;
  text: string;
  severity?: 'warning' | 'critical';
  /** Display on signage without taking pointer input. */
  passive?: boolean;
  /** Tile to pulse when the toast is activated, the way a tap opened the app. */
  tileId?: string;
};
