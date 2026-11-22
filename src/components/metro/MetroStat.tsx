import type { ReactNode } from 'react';
import { LiveValue } from './LiveValue';
import { FlipFaces } from './TileMotion';
import { TileGlyph } from './TileGlyph';
import type { MetroStatData, MetroStatFace } from './types';

function reading({ value, unit }: MetroStatFace) {
  return unit ? `${value} ${unit}` : value;
}

function faceText(face: MetroStatFace) {
  return [face.label, reading(face)].filter(Boolean).join(' ');
}

/** The stock stat tile: icon + value, optionally flipping to a second face on its own schedule. */
export function MetroStat({ stat, variant = 'headline', controls }: {
  stat: MetroStatData;
  variant?: 'iconic' | 'headline';
  controls?: ReactNode;
}) {
  const { title, primary, alternate } = stat;
  if (variant === 'iconic' && !alternate) {
    return (
      <div className="stat-content" title={title}>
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
  const content = (face: MetroStatFace, back = false) => (
    <>
      <div className="metric-readout">
        <TileGlyph icon={face.icon} className="tile-glyph" />
        <div className="metric-reading">
          {back && face.label && <span>{face.label}</span>}
          <LiveValue value={reading(face)}>{face.value}{face.unit && <small> {face.unit}</small>}</LiveValue>
          {!back && face.label && <span>{face.label}</span>}
        </div>
      </div>
      <p className="tile-caption metric-caption">{title}</p>
    </>
  );
  return (
    <div className="metric-content" data-controls={controls != null}>
      <FlipFaces fullTile description={description} front={content(primary)} back={alternate && content(alternate, true)} />
      {controls && <div className="tile-motion-controls">{controls}</div>}
    </div>
  );
}
