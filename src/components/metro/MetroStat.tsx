import type { ReactNode } from 'react';
import { FlipFaces } from './TileMotion';
import { TileGlyph } from './TileGlyph';
import type { MetroStatData, MetroStatFace } from './types';

function faceText({ value, unit, label }: MetroStatFace) {
  return [label, `${value}${unit ? ` ${unit}` : ''}`].filter(Boolean).join(' ');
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
        <TileGlyph icon={primary.icon} strokeWidth={2} />
        <span className="sr-only">{title}{primary.label ? ` · ${primary.label}` : ''}</span>
        <strong key={primary.value} className="live-value">{primary.value}{primary.unit && ` ${primary.unit}`}</strong>
      </div>
    );
  }
  const description = `${title} ${faceText(primary)}${alternate ? `；${faceText(alternate)}` : ''}`;
  return (
    <div className="metric-content">
      <FlipFaces description={description} front={(
        <>
          <TileGlyph icon={primary.icon} />
          <strong className="live-value" key={primary.value}>{primary.value}{primary.unit && <small> {primary.unit}</small>}</strong>
          {primary.label && <span>{primary.label}</span>}
        </>
      )} back={alternate && (
        <>
          <TileGlyph icon={alternate.icon} />
          {alternate.label && <span className="notice-date">{alternate.label}</span>}
          <strong>{alternate.value}{alternate.unit && <small> {alternate.unit}</small>}</strong>
        </>
      )} />
      <footer className="metric-footer"><p className="tile-caption">{title}</p>{controls}</footer>
    </div>
  );
}
