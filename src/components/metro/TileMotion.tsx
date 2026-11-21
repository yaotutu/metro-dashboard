import type { CSSProperties, ReactNode } from 'react';

type MotionFaces = { front: ReactNode; back?: ReactNode; description: string; className?: string; pace?: number };

/** Each live tile keeps its own update schedule, like a real phone: paces vary per tile. */
function paceStyle(pace?: number): CSSProperties | undefined {
  return pace ? ({ '--flip-pace': `${pace}s`, '--slide-pace': `${pace}s` } as CSSProperties) : undefined;
}

/** Motion slots are presentational; the description exposes both faces without moving them for assistive tech. */
export function FlipFaces({ front, back, description, className, pace }: MotionFaces) {
  return (
    <div className={`flip-viewport${className ? ` ${className}` : ''}`} style={paceStyle(pace)}>
      <p className="sr-only">{description}</p>
      <div className="flip-card" data-live={back != null} aria-hidden="true">
        <div className="flip-face flip-front">{front}</div>
        {back != null && <div className="flip-face flip-back">{back}</div>}
      </div>
    </div>
  );
}

export function SlideFaces({ front, back, description, className, pace }: MotionFaces) {
  return (
    <div className={`slide-viewport${className ? ` ${className}` : ''}`} style={paceStyle(pace)}>
      <p className="sr-only">{description}</p>
      <div className="ticker-track" data-live={back != null} aria-hidden="true">
        <div className="slide-frame">{front}</div>
        {back != null && <><div className="slide-frame">{back}</div><div className="slide-frame">{front}</div></>}
      </div>
    </div>
  );
}
