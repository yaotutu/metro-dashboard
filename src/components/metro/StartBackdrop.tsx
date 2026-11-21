'use client';

import { useEffect, useRef } from 'react';

/**
 * Windows Phone 8.1 Start background: a photo behind the tiles that scrolls at roughly
 * half the tile speed. Replaced by putting any image at /public/start-background.*
 * or via ?bg=/path.jpg (same-origin paths only).
 */
export function StartBackdrop() {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const raw = new URLSearchParams(window.location.search).get('bg');
    const url = raw && /^\/[^\u0000-\u001f]*$/.test(raw) ? raw : '/start-background.svg';
    el.style.backgroundImage = `url("${url}")`;
    const image = new Image();
    image.onload = () => el.setAttribute('data-loaded', 'true');
    image.src = url;

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      const drift = Math.min(window.scrollY * 0.45, maxScroll * 0.45);
      el.style.transform = `translate3d(0, ${-drift}px, 0)`;
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return <div className="start-backdrop" ref={ref} aria-hidden="true" />;
}
