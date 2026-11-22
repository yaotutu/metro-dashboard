/**
 * The Windows Phone Start-screen kit: tile wall, live-tile motion, rearrange mode,
 * toasts and progress. Depends on react and lucide-react only — nothing app-side.
 * See ./README.md for the API and the extraction path to a standalone package.
 */
export { MetroStart } from './MetroStart';
export { MetroPhoto } from './MetroPhoto';
export { MetroStat } from './MetroStat';
export type { MetroPhotoImage, MetroStatData, MetroStatFace } from './types';
export { EditAppBar } from './EditAppBar';
export { StartBackdrop } from './StartBackdrop';
export { Tile } from './Tile';
export { TileCluster, TileGrid, tileSpanStyle } from './TileGrid';
export { FlipFaces, SlideFaces } from './TileMotion';
export { LiveValue } from './LiveValue';
export { TileGlyph } from './TileGlyph';
export { TileEditContext, useTileEditing } from './TileEditContext';
export { ToastStack } from './ToastBanner';
export { WpProgress } from './WpProgress';
export { useMetroLayout } from './useMetroLayout';
export { applyLayout, emptyMetroLayout, loadSaved, moveId } from './layout';
export type { MetroLayout } from './layout';
export { isSameSpan, tileSizes, tileTones } from './types';
export type { MetroEntry, MetroSizeOption, TileDimensions, TileIcon, TileSpan, TileTone, ToastEvent } from './types';
