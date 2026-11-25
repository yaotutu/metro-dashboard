'use client';

import type { ReactNode } from 'react';
import { LiveValue } from './LiveValue';
import { FlipFaces } from './TileMotion';
import { TileGlyph } from './TileGlyph';
import { tileSizes, type MetroStatData, type MetroStatFace, type TileSpan } from './types';
import { useTileDimensions } from './useTileDimensions';

function reading({ value, unit }: MetroStatFace) {
  return unit ? `${value} ${unit}` : value;
}

function faceText(face: MetroStatFace) {
  return [face.label, reading(face)].filter(Boolean).join(' ');
}

/** The stock stat tile: icon + value, optionally flipping to a second face on its own schedule. */
export function MetroStat({ stat, span, variant = 'headline', controls }: {
  stat: MetroStatData;
  span?: TileSpan;
  variant?: 'iconic' | 'headline';
  controls?: ReactNode;
}) {
  const { title, primary, alternate } = stat;
  const { columns, rows } = useTileDimensions(span ?? tileSizes.square);
  const brief = columns === 1 || rows === 1;
  if (variant === 'iconic' && !alternate) {
    return (
      <div className="tile-view stat-content" title={`${title} · ${reading(primary)}`}>
        <span className="sr-only">{title}{primary.label ? ` · ${primary.label}` : ''}</span>
        <LiveValue className="stat-value" value={reading(primary)}>{primary.value}{primary.unit && <small> {primary.unit}</small>}</LiveValue>
        <div className="stat-caption" aria-hidden="true">
          <TileGlyph icon={primary.icon} className="tile-glyph" />
          <span className="stat-label">{title}</span>
        </div>
      </div>
    );
  }
  const description = `${title} ${faceText(primary)}${alternate ? `；${faceText(alternate)}` : ''}`;
  const content = (face: MetroStatFace, back = false) => {
    const value = reading(face);
    const caption = brief && back ? face.label ?? title : title;
    const label = !brief && face.label !== caption ? face.label : undefined;
    return (
      <>
        <div className="metric-readout">
          {!brief && <TileGlyph icon={face.icon} className="tile-glyph" />}
          <div className="metric-reading" title={value}>
            {back && label && <span title={label}>{label}</span>}
            <LiveValue value={value}>{face.value}{face.unit && <small> {face.unit}</small>}</LiveValue>
            {!back && label && <span title={label}>{label}</span>}
          </div>
        </div>
        <p className="tile-caption metric-caption" title={caption}>{caption}</p>
      </>
    );
  };
  return (
    <div className="tile-view metric-content" data-brief={brief} data-controls={controls != null}>
      <FlipFaces fullTile description={description} front={content(primary)} back={alternate && content(alternate, true)} />
      {controls && <div className="tile-motion-controls">{controls}</div>}
    </div>
  );
}
