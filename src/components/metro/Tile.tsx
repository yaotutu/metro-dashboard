'use client';

import { useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { useTileEditing } from './TileEditContext';
import { tileSpanStyle } from './TileGrid';
import { tileSizes, type TileSpan, type TileTone } from './types';

type Edge = 'left' | 'right' | 'top' | 'bottom';

export function Tile({ children, id, span = tileSizes.square, order = 0, tone = 'accent', className = '' }: {
  children: ReactNode;
  /** Widget identity: the wall addresses this tile for rearranging. */
  id?: string;
  span?: TileSpan;
  tone?: TileTone;
  order?: number;
  className?: string;
}) {
  const [edge, setEdge] = useState<Edge | null>(null);
  const editing = useTileEditing();
  const clear = () => setEdge(null);

  function press(event: PointerEvent<HTMLDivElement>) {
    if (editing) return;
    if (!event.isPrimary || event.button !== 0 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (event.target instanceof Element && event.target.closest('button, a, input, select, textarea, [data-no-tile-tilt]')) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    setEdge(x < 1 / 3 ? 'left' : x > 2 / 3 ? 'right' : y < 0.5 ? 'top' : 'bottom');
  }

  return (
    <div className={`metro-tile${className ? ` ${className}` : ''}`} data-tile-item data-widget-id={id} data-tone={tone} data-wide={span.columns >= 4} data-edge={edge ?? undefined}
      style={{ ...tileSpanStyle(span), '--tile-delay': `${Math.min(order, 9) * 26}ms` } as CSSProperties}
      onPointerDown={press} onPointerUp={clear} onPointerCancel={clear} onPointerLeave={clear}>
      {children}
    </div>
  );
}
