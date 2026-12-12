import { MAX_TILES, parseSpan, type MetroManifest, type TileSpan, type TileSpec } from './manifest';
import { parseAppPolicy, withDefaultSize, type AppPolicy } from './templates';

type TilePlacement = ({ id: string } | { title: string }) & { span?: TileSpan };
type TileLayout = readonly TilePlacement[];
export type SourcePresentation = AppPolicy & { tiles?: TileLayout };

function parseTileLayout(raw: unknown): TileLayout | undefined {
  if (!Array.isArray(raw)) return undefined;
  return raw.slice(0, MAX_TILES).flatMap((entry): TilePlacement[] => {
    if (typeof entry !== 'object' || entry === null) return [];
    const { id, title, span } = entry as Record<string, unknown>;
    const selector = typeof id === 'string' && id.trim() && title === undefined ? { id }
      : typeof title === 'string' && title.trim() && id === undefined ? { title }
        : null;
    if (!selector) return [];
    const dimensions = parseSpan(span);
    return [dimensions ? { ...selector, span: dimensions } : selector];
  });
}

/** Keep config parsing and the browser's source-list validation in sync. */
export function parseSourcePresentation(source: Record<string, unknown>): SourcePresentation {
  const policy = parseAppPolicy(source);
  const tiles = parseTileLayout(source.tiles);
  return tiles === undefined ? policy : { ...policy, tiles };
}

export function applyTileLayout(manifest: MetroManifest, layout: TileLayout | undefined): MetroManifest {
  if (layout === undefined) return manifest;
  const selected = new Map<string, TileSpec>();
  for (const placement of layout) {
    const tile = manifest.tiles.find(({ id, content }) => 'id' in placement
      ? id === placement.id
      : 'title' in content && content.title === placement.title);
    if (!tile || selected.has(tile.id)) continue;
    const { span } = placement;
    if (!span) {
      selected.set(tile.id, tile);
      continue;
    }
    const sizeOptions = tile.sizeOptions && tile.sizeOptions.length > 1 ? withDefaultSize(tile.sizeOptions, span) : tile.sizeOptions;
    selected.set(tile.id, { ...tile, span, ...(sizeOptions ? { sizeOptions } : {}) });
  }
  return { ...manifest, tiles: [...selected.values()] };
}
