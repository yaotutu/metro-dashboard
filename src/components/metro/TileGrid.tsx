import type { CSSProperties, ReactNode } from 'react';
import type { TileSpan } from './types';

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

export function TileGrid({ children, packing = 'dense' }: { children: ReactNode; packing?: 'dense' | 'ordered' }) {
  return <div className="start-wall"><div className="start-mosaic" data-packing={packing}>{children}</div></div>;
}

export function TileCluster({ children, id, span, label, columns = 2, compactColumns = columns }: {
  children: ReactNode;
  /** Widget identity: the wall addresses this cluster for rearranging. */
  id?: string;
  span: TileSpan;
  label: string;
  columns?: number;
  compactColumns?: number;
}) {
  return (
    <div className="tile-cluster" data-tile-item data-widget-id={id} role="group" aria-label={label} style={{
      ...tileSpanStyle(span), '--cluster-columns': cellCount(columns), '--cluster-compact-columns': cellCount(compactColumns),
    } as CSSProperties}>{children}</div>
  );
}
