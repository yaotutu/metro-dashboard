'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';

/** A readout can change without replacing its element or restarting its tile's motion. */
export function LiveValue({ value, children, as: Element = 'strong', className, hidden }: {
  value: string | number;
  children?: ReactNode;
  as?: 'strong' | 'span';
  className?: string;
  hidden?: boolean;
}) {
  const ref = useRef<HTMLElement>(null);
  const previous = useRef(value);

  useLayoutEffect(() => {
    if (Object.is(previous.current, value)) return;
    previous.current = value;
    const readout = ref.current;
    if (!readout || readout.hidden || document.hidden
      || window.matchMedia('(prefers-reduced-motion: reduce)').matches
      || readout.closest('.metro-screen:is([data-paused="true"], [data-editing="true"])')) return;

    const motion = readout.animate([
      { translate: '0 2px', opacity: .76 },
      { translate: 'none', opacity: 1 },
    ], { duration: 220, easing: 'cubic-bezier(.2, .75, .3, 1)' });
    return () => motion.cancel();
  }, [value]);

  return <Element ref={ref} className={className} data-live-value="" hidden={hidden}>{children ?? value}</Element>;
}
