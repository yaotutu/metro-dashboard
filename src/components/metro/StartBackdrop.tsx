'use client';

import { useEffect, useRef } from 'react';

/** Position one optional photo across eligible tiles. The screen and its gutters stay solid. */
export function StartBackdrop() {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const screen = ref.current?.closest<HTMLElement>('.metro-screen');
    const raw = new URLSearchParams(window.location.search).get('bg');
    if (!screen || !raw?.startsWith('/')) return;
    let url: URL;
    try { url = new URL(raw, window.location.href); } catch { return; }
    if (url.origin !== window.location.origin) return;

    const image = new Image();
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const selector = '.metro-tile[data-photo-tile="true"]';
    const landscape = window.matchMedia('(orientation: landscape)');
    let overscanX = 0;
    let overscanY = 0;
    let frame = 0;
    let tiles: HTMLElement[] = [];

    const positionPhoto = () => {
      frame = 0;
      const x = Math.max(0, screen.scrollLeft);
      const y = Math.max(0, screen.scrollTop);
      const fraction = reduced.matches ? 0 : .45;
      screen.style.setProperty('--photo-scroll-x', `${x - Math.min(x * fraction, overscanX)}px`);
      screen.style.setProperty('--photo-scroll-y', `${y - Math.min(y * fraction, overscanY)}px`);
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(positionPhoto); };
    const measure = () => {
      if (!image.naturalWidth || !image.naturalHeight) return;
      const w = screen.clientWidth;
      const h = screen.clientHeight;
      const scale = Math.max((landscape.matches ? w * 1.5 : w) / image.naturalWidth,
        (landscape.matches ? h : h * 1.5) / image.naturalHeight);
      const width = image.naturalWidth * scale;
      const height = image.naturalHeight * scale;
      overscanX = (width - w) / 2;
      overscanY = (height - h) / 2;
      screen.style.setProperty('--photo-size', `${width}px ${height}px`);
      screen.style.setProperty('--photo-x', `${-overscanX}px`);
      screen.style.setProperty('--photo-y', `${-overscanY}px`);
      for (const tile of tiles) {
        // Measure from the scroll viewport's origin in untransformed layout coordinates.
        let x = 0, y = 0;
        for (let node: HTMLElement | null = tile; node && node !== screen; node = node.offsetParent as HTMLElement | null) {
          x += node.offsetLeft;
          y += node.offsetTop;
        }
        tile.style.setProperty('--photo-tile-x', `${x}px`);
        tile.style.setProperty('--photo-tile-y', `${y}px`);
      }
      onScroll();
    };
    const resize = new ResizeObserver(measure);
    const observeTiles = () => {
      const next = [...screen.querySelectorAll<HTMLElement>(selector)];
      if (next.length === tiles.length && next.every((tile, index) => tile === tiles[index])) return;
      for (const tile of tiles) resize.unobserve(tile);
      tiles = next;
      for (const tile of tiles) resize.observe(tile);
      measure();
    };
    const mutations = new MutationObserver(observeTiles);
    image.onload = () => {
      screen.style.setProperty('--start-photo', `url(${JSON.stringify(url.href)})`);
      resize.observe(screen);
      mutations.observe(screen, { subtree: true, childList: true });
      observeTiles();
      measure();
      screen.dataset.wallpaper = 'true';
      window.addEventListener('resize', measure);
      screen.addEventListener('scroll', onScroll, { passive: true });
      reduced.addEventListener('change', onScroll);
    };
    image.src = url.href;

    return () => {
      image.onload = null;
      resize.disconnect();
      mutations.disconnect();
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('resize', measure);
      screen.removeEventListener('scroll', onScroll);
      reduced.removeEventListener('change', onScroll);
      delete screen.dataset.wallpaper;
    };
  }, []);

  return <span ref={ref} hidden />;
}
