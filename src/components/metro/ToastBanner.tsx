'use client';

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { TileGlyph } from './TileGlyph';
import type { ToastEvent } from './types';

/** The phone showed one toast at a time, for about seven seconds. */
const SHOW_MS = 7000;
const DISMISS_DRAG = 36;

function ToastBanner({ toast, onDismiss, onActivate }: {
  toast: ToastEvent;
  onDismiss(id: string): void;
  onActivate?(tileId?: string): void;
}) {
  const [leaving, setLeaving] = useState(false);
  const [drag, setDrag] = useState(0);
  const moved = useRef(false);
  const pointer = useRef<{ id: number; y: number } | null>(null);

  // The banner leaves on its own after the phone's ~7 seconds.
  useEffect(() => {
    const timer = window.setTimeout(() => setLeaving(true), SHOW_MS);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => onDismiss(toast.id), 280);
    return () => window.clearTimeout(timer);
  }, [leaving, toast.id, onDismiss]);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary || event.button !== 0) return;
    pointer.current = { id: event.pointerId, y: event.clientY };
    moved.current = false;
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const held = pointer.current;
    if (!held || held.id !== event.pointerId) return;
    const dy = event.clientY - held.y;
    if (dy < -6) moved.current = true;
    setDrag(Math.min(0, dy));
  };
  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const held = pointer.current;
    if (!held || held.id !== event.pointerId) return;
    pointer.current = null;
    if (event.clientY - held.y < -DISMISS_DRAG) setLeaving(true);
    else setDrag(0);
  };

  return (
    <div
      className={`toast${leaving ? ' toast-out' : ''}`}
      role={toast.severity === 'critical' ? 'alert' : 'status'}
      data-severity={toast.severity}
      data-passive={onActivate ? undefined : true}
      style={drag ? { transform: `translateY(${drag}px)` } : undefined}
      onPointerDown={onActivate && onPointerDown}
      onPointerMove={onActivate && onPointerMove}
      onPointerUp={onActivate && onPointerUp}
      onPointerCancel={onActivate && onPointerUp}
      onClick={onActivate && (() => {
        if (!moved.current) onActivate(toast.tileId);
      })}
    >
      <TileGlyph icon={toast.icon} className="toast-icon" aria-hidden="true" />
      <p className="toast-body">
        <strong>{toast.title}</strong>
        <span>{toast.text}</span>
      </p>
    </div>
  );
}

/** One Windows Phone toast at a time: slides down from the top, swipe up to dismiss. */
export function ToastStack({ items, onDismiss, onActivate }: {
  items: readonly ToastEvent[];
  onDismiss(id: string): void;
  onActivate?(tileId?: string): void;
}) {
  const active = items[0];
  if (!active) return null;
  return <ToastBanner key={active.id} toast={active} onDismiss={onDismiss} onActivate={active.passive ? undefined : onActivate} />;
}
