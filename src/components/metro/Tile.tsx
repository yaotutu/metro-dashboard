'use client';

import { useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { useTileEditing } from './TileEditContext';
import { tileSpanStyle } from './TileGrid';
import { tileSizes, type TileSpan, type TileTone } from './types';

type TileTilt = { rotateX: number; rotateY: number; depth: number };

function pressOffset(position: number, extent: number) {
  return Math.max(-1, Math.min(1, (position / extent - .5) * 2));
}

export function Tile({ children, id, span = tileSizes.square, order = 0, tone = 'accent', wallpaper = tone === 'accent', className = '', layoutScale = 1 }: {
  children: ReactNode;
  /** Widget identity: the wall addresses this tile for rearranging. */
  id?: string;
  span?: TileSpan;
  tone?: TileTone;
  /** Use the optional Start photo instead of the solid fill. */
  wallpaper?: boolean;
  order?: number;
  className?: string;
  layoutScale?: number;
}) {
  const [tilt, setTilt] = useState<TileTilt | null>(null);
  const editing = useTileEditing();
  const pressed = editing ? null : tilt;
  const clear = () => setTilt(null);

  function press(event: PointerEvent<HTMLDivElement>) {
    if (editing) return;
    if (!event.isPrimary || event.button !== 0 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (event.target instanceof Element && event.target.closest('button, a, input, select, textarea, [data-no-tile-tilt]')) return;
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    if (!width || !height) return;
    const x = pressOffset(event.clientX - left, width);
    const y = pressOffset(event.clientY - top, height);
    // Limit edge travel on wide and tall tiles. At the center only the depth changes.
    setTilt({
      rotateX: -y * Math.min(6, 800 / height),
      rotateY: x * Math.min(6, 800 / width),
      depth: -8 + 6 * Math.max(Math.abs(x), Math.abs(y)),
    });
  }

  // Stable phases keep the same tiles from turning together, even after reordering.
  const phase = id ? [...id].reduce((hash, char) => (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0, 0) % 20 : order % 20;
  return (
    <div className={`metro-tile${className ? ` ${className}` : ''}`} data-tile-item data-widget-id={id} data-tone={tone} data-photo-tile={wallpaper || undefined} data-pressed={!!pressed || undefined}
      style={{
        ...tileSpanStyle(span),
        '--tile-layout-scale': layoutScale,
        '--flip-delay': `${phase * 480}ms`,
        ...(pressed && {
          '--press-x': `${pressed.rotateX}deg`,
          '--press-y': `${pressed.rotateY}deg`,
          '--press-depth': `${pressed.depth}px`,
        }),
      } as CSSProperties}
      onPointerDown={press} onPointerUp={clear} onPointerCancel={clear} onPointerLeave={clear} onLostPointerCapture={clear} onContextMenu={clear}>
      {children}
    </div>
  );
}
