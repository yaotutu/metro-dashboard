'use client';

import { Children, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { closeHorizontalGaps, readTileGrid, type TileFootprint, type TilePlacement } from './layout';
import { clusterDimensions, crossTracks } from './tile-sizing';
import type { TileSpan } from './types';
import { useTileProfile } from './useTileDimensions';

function cellCount(value: number) {
  return Number.isFinite(value) ? Math.max(1, Math.floor(value)) : 1;
}

export function tileSpanStyle(span: TileSpan): CSSProperties {
  return {
    '--tile-columns': cellCount(span.columns),
    '--tile-rows': cellCount(span.rows),
    '--tile-compact-columns': cellCount(span.compact?.columns ?? span.columns),
    '--tile-compact-rows': cellCount(span.compact?.rows ?? span.rows),
  } as CSSProperties;
}

function setGridPosition(tile: HTMLElement, position?: TilePlacement) {
  if (position) {
    tile.style.setProperty('--tile-column-start', String(position.column));
    tile.style.setProperty('--tile-row-start', String(position.row));
  } else {
    tile.style.removeProperty('--tile-column-start');
    tile.style.removeProperty('--tile-row-start');
  }
}

export function TileGrid({ children, packing = 'dense', positions, selectedId, dropSlot }: {
  children: ReactNode;
  packing?: 'dense' | 'ordered';
  positions?: readonly TilePlacement[];
  selectedId?: string;
  dropSlot?: TileFootprint;
}) {
  const gridRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // Apply positions before the parent's FLIP measurement without rerendering tile content.
    const grid = gridRef.current;
    if (!grid) return;
    const tiles = grid.querySelectorAll<HTMLElement>(':scope > [data-widget-id]');
    const byId = new Map(positions?.map((position) => [position.id, position]));
    for (const tile of tiles) {
      const { widgetId } = tile.dataset;
      setGridPosition(tile, byId.get(widgetId ?? ''));
      tile.toggleAttribute('data-tile-selected', selectedId != null && widgetId === selectedId);
    }
    // Resizing or adding a tile can leave its position to CSS Grid. Include those tiles once placed.
    if (!byId.size || byId.size >= tiles.length) return;
    const board = readTileGrid(grid)?.tiles;
    if (!board || board.length !== tiles.length) return;
    const packed = closeHorizontalGaps(board);
    if (packed.every((position, index) => position === board[index])) return;
    for (const [index, tile] of tiles.entries()) setGridPosition(tile, packed[index]);
  }, [children, packing, positions, selectedId]);
  return (
    <div className="start-wall" style={{ '--cross-tracks': crossTracks } as CSSProperties}>
      <div ref={gridRef} className="start-mosaic" data-packing={packing}>
        {children}
        {dropSlot && <div className="tile-drop-slot" aria-hidden="true" style={{
          gridColumn: `${dropSlot.column} / span ${dropSlot.columns}`,
          gridRow: `${dropSlot.row} / span ${dropSlot.rows}`,
        }} />}
      </div>
    </div>
  );
}

export function TileCluster({ children, id, span, label, columns, compactColumns }: {
  children: ReactNode;
  /** Widget identity: the wall addresses this cluster for rearranging. */
  id?: string;
  span: TileSpan;
  label: string;
  columns?: number;
  compactColumns?: number;
}) {
  const profile = useTileProfile();
  const available = clusterDimensions(span, profile, columns, compactColumns);
  const visible = Children.toArray(children).slice(0, available.columns * available.rows);
  return (
    <div className="tile-cluster" data-tile-item data-widget-id={id} role="group" aria-label={label} style={{
      ...tileSpanStyle(span), '--cluster-columns': available.columns,
    } as CSSProperties}>{visible}</div>
  );
}
