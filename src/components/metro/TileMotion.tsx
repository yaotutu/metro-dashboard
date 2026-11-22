import type { CSSProperties, ReactNode } from 'react';

type MotionFaces = { front: ReactNode; back?: ReactNode; description: string; className?: string };

/** One plane per face. A full-tile flip owns the tile fill, including its edges. */
export function FlipFaces({ front, back, description, className, fullTile = false }: MotionFaces & { fullTile?: boolean }) {
  return (
    <div className={`flip-viewport${className ? ` ${className}` : ''}`} data-full-tile={fullTile || undefined}>
      <p className="sr-only">{description}</p>
      <div className="flip-card" data-live={back != null} aria-hidden="true">
        <div className="flip-face flip-front">{front}</div>
        {back != null && <div className="flip-face flip-back">{back}</div>}
      </div>
    </div>
  );
}

export function SlideFaces({ front, back, description, className, pace }: MotionFaces & { pace?: number }) {
  return (
    <div className={`slide-viewport${className ? ` ${className}` : ''}`} style={pace ? { '--slide-pace': `${pace}s` } as CSSProperties : undefined}>
      <p className="sr-only">{description}</p>
      <div className="ticker-track" data-live={back != null} aria-hidden="true">
        <div className="slide-frame">{front}</div>
        {back != null && <><div className="slide-frame">{back}</div><div className="slide-frame">{front}</div></>}
      </div>
    </div>
  );
}
