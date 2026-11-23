'use client';

import { useLayoutEffect, type RefObject } from 'react';

const ENTER = [
  { transformOrigin: 'right center', transform: 'perspective(900px) rotateY(-74deg)', opacity: 0 },
  { opacity: 1, offset: .18 },
  { transformOrigin: 'right center', transform: 'perspective(900px) rotateY(0deg)', opacity: 1 },
];

/** Replay the visible wall in spatial order without remounting any tile content. */
export function useStartEntrance(screenRef: RefObject<HTMLElement | null>, wallRef: RefObject<HTMLDivElement | null>, hasEntries: boolean) {
  useLayoutEffect(() => {
    const screen = screenRef.current;
    const wall = wallRef.current;
    if (!hasEntries || !screen || !wall) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const landscape = window.matchMedia('(orientation: landscape)');
    let running: Animation[] = [];
    const cancel = () => {
      for (const animation of running) animation.cancel();
      running = [];
    };

    const play = (returning: boolean) => {
      cancel();
      if (document.hidden || reduced.matches || screen.dataset.editing === 'true') return;

      const viewport = screen.getBoundingClientRect();
      const horizontal = landscape.matches;
      const tiles = Array.from(wall.querySelectorAll<HTMLElement>('.metro-tile')).flatMap((element) => {
        const rect = element.getBoundingClientRect();
        if (rect.bottom <= viewport.top || rect.top >= viewport.bottom || rect.right <= viewport.left || rect.left >= viewport.right) return [];
        const right = Math.min(viewport.left + screen.clientWidth, rect.right);
        const bottom = Math.min(viewport.top + screen.clientHeight, rect.bottom);
        return [{ element, end: horizontal ? right : bottom, crossEnd: horizontal ? bottom : right }];
      });
      const last = Math.max(...tiles.map((tile) => tile.end));
      const crossLast = Math.max(...tiles.map((tile) => tile.crossEnd));
      const distance = Math.max(1, horizontal ? screen.clientWidth : screen.clientHeight);
      const crossDistance = Math.max(1, horizontal ? screen.clientHeight : screen.clientWidth);

      running = tiles.map(({ element, end, crossEnd }) => {
        const delay = (last - end) * (returning ? 740 : 200) / distance + (crossLast - crossEnd) * 60 / crossDistance;
        const animation = element.animate(ENTER, {
          delay,
          duration: returning ? 360 : 260,
          easing: 'cubic-bezier(.24, .65, .28, 1)',
          fill: 'backwards',
        });
        animation.id = 'metro-start-entrance';
        return animation;
      });
    };

    const onVisibility = () => { if (document.hidden) cancel(); else play(true); };
    play(false);
    document.addEventListener('visibilitychange', onVisibility);
    reduced.addEventListener('change', cancel);
    screen.addEventListener('pointerdown', cancel, true);
    screen.addEventListener('contextmenu', cancel, true);
    screen.addEventListener('keydown', cancel, true);
    screen.addEventListener('wheel', cancel, { passive: true });
    return () => {
      cancel();
      document.removeEventListener('visibilitychange', onVisibility);
      reduced.removeEventListener('change', cancel);
      screen.removeEventListener('pointerdown', cancel, true);
      screen.removeEventListener('contextmenu', cancel, true);
      screen.removeEventListener('keydown', cancel, true);
      screen.removeEventListener('wheel', cancel);
    };
  }, [screenRef, wallRef, hasEntries]);
}
