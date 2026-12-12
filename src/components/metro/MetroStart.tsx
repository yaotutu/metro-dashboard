'use client';

import { ChevronDown } from 'lucide-react';
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { EditAppBar } from './EditAppBar';
import { StartBackdrop } from './StartBackdrop';
import { TileEditContext } from './TileEditContext';
import { tileDimensionsFor } from './tile-sizing';
import { TileGrid } from './TileGrid';
import { resolveTilePlacements } from './layout';
import { noTilePlacements, useMetroLayout } from './useMetroLayout';
import { useStartEntrance } from './useStartEntrance';
import { useTileProfile } from './useTileDimensions';
import { layoutMotionId, useTileReorder } from './useTileReorder';
import { isSameSpan, type MetroEntry } from './types';

/**
 * The Start screen: parallax backdrop, tile wall with entrance cascade, rearrange
 * mode (long-press or right-click, drag with FLIP, resize picker, persistence) and the
 * overflow chevron. The caller renders each entry in the displayed order.
 */
export function MetroStart({ entries, storageKey = 'metro.start.layout.v1', packing, title, paused = false, status, empty, children }: {
  entries: readonly MetroEntry[];
  /** localStorage key for the saved arrangement; give each screen its own. Pass null to display the supplied arrangement read-only. */
  storageKey?: string | null;
  packing?: 'dense' | 'ordered';
  /** Screen name for assistive tech. */
  title: string;
  /** True while the caller paused live-tile motion. */
  paused?: boolean;
  /** Extra content inside the screen while tiles are shown, e.g. a failure note. */
  status?: ReactNode;
  /** Shown instead of the wall when there are no entries. */
  empty?: ReactNode;
  /** Renders one tile per entry; give the returned element a key of the entry id. */
  children: (entry: MetroEntry, order: number) => ReactNode;
}) {
  const [moreTiles, setMoreTiles] = useState(false);
  const { ordered, positions, place, setSpan, reset } = useMetroLayout(entries, storageKey);
  const profile = useTileProfile();
  const savedPositions = positions?.[profile === 'landscape' ? 'landscape' : 'portrait'] ?? noTilePlacements;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const editingEntry = storageKey === null ? undefined : ordered.find((entry) => entry.id === editingId);
  const editing = editingEntry !== undefined;

  const screenRef = useRef<HTMLElement>(null);
  const wallRef = useRef<HTMLDivElement>(null);
  useStartEntrance(screenRef, wallRef, ordered.length > 0);
  const flipBefore = useRef<Map<string, DOMRect> | null>(null);
  const [flipTick, setFlipTick] = useState(0);

  useEffect(() => {
    const screen = screenRef.current;
    if (!screen) return;
    const landscape = window.matchMedia('(orientation: landscape)');
    const check = () => setMoreTiles((landscape.matches
      ? screen.scrollWidth - screen.clientWidth - screen.scrollLeft
      : screen.scrollHeight - screen.clientHeight - screen.scrollTop) > 4);
    const wheel = (event: WheelEvent) => {
      if (!landscape.matches || event.ctrlKey || event.shiftKey || event.deltaX || !event.deltaY) return;
      const element = event.target instanceof Element ? event.target : null;
      if (element?.closest('.size-picker')) return;
      const target = element?.closest<HTMLElement>('[data-horizontal-scroll]');
      const canScrollTarget = target && (event.deltaY < 0
        ? target.scrollLeft > 0
        : target.scrollLeft + target.clientWidth < target.scrollWidth - 1);
      const viewport = canScrollTarget ? target : screen;
      if (!event.cancelable || viewport.scrollWidth <= viewport.clientWidth) return;
      event.preventDefault();
      const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16
        : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? viewport.clientWidth : 1;
      viewport.scrollLeft += event.deltaY * unit;
    };
    const resize = new ResizeObserver(check);
    const mosaic = wallRef.current?.querySelector('.start-mosaic');
    resize.observe(screen);
    if (mosaic) resize.observe(mosaic);
    check();
    landscape.addEventListener('change', check);
    screen.addEventListener('scroll', check, { passive: true });
    screen.addEventListener('wheel', wheel, { passive: false });
    return () => {
      resize.disconnect();
      landscape.removeEventListener('change', check);
      screen.removeEventListener('scroll', check);
      screen.removeEventListener('wheel', wheel);
    };
  }, [entries]);

  /** FLIP: capture the currently painted positions, including an interrupted transition. */
  const animateLayout = useCallback(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const grid = wallRef.current?.querySelector('.start-mosaic');
    if (!grid) return;
    const { left, top } = grid.getBoundingClientRect();
    const before = new Map<string, DOMRect>();
    for (const tile of grid.querySelectorAll<HTMLElement>(':scope > [data-widget-id]')) {
      if (!tile.dataset.widgetId) continue;
      const rect = tile.getBoundingClientRect();
      before.set(tile.dataset.widgetId, new DOMRect(rect.left - left, rect.top - top, rect.width, rect.height));
    }
    flipBefore.current = before;
    setFlipTick((tick) => tick + 1);
  }, []);

  useLayoutEffect(() => {
    const before = flipBefore.current;
    flipBefore.current = null;
    if (!before) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const grid = wallRef.current?.querySelector('.start-mosaic');
    if (!grid) return;
    const tiles = grid.querySelectorAll<HTMLElement>(':scope > [data-widget-id]');
    for (const tile of tiles) {
      for (const animation of tile.getAnimations()) {
        if (animation.id === layoutMotionId) animation.cancel();
      }
    }
    if (reduce) return;
    const { left, top } = grid.getBoundingClientRect();
    for (const tile of tiles) {
      const prev = before.get(tile.dataset.widgetId ?? '');
      if (!prev || tile.classList.contains('tile-dragging')) continue;
      const now = tile.getBoundingClientRect();
      const dx = prev.left - (now.left - left);
      const dy = prev.top - (now.top - top);
      const sx = now.width > 0 ? prev.width / now.width : 1;
      const sy = now.height > 0 ? prev.height / now.height : 1;
      const resized = Math.abs(sx - 1) > .01 || Math.abs(sy - 1) > .01;
      if (!resized && Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      tile.animate([
        { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`, transformOrigin: 'top left' },
        { transform: 'none', transformOrigin: 'top left' },
      ], { id: layoutMotionId, duration: resized ? 215 : 190, easing: 'cubic-bezier(.2, .8, .3, 1)' });
    }
  }, [flipTick]);

  const select = useCallback((id: string) => {
    setEditingId(id);
    setPickerOpen(false);
  }, []);
  const close = useCallback(() => {
    setEditingId(null);
    setPickerOpen(false);
  }, []);
  const reorder = useTileReorder({ place, screenRef, wallRef, selectedId: editingEntry?.id, select, close, animateLayout });
  const placements = useMemo(() => resolveTilePlacements(ordered, savedPositions, profile), [ordered, savedPositions, profile]);

  const exitEditing = useEffectEvent(() => {
    reorder.finish();
    close();
  });
  useEffect(() => {
    if (!editing) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') exitEditing();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editing]);

  return (
    <>
      <main ref={screenRef} className="metro-screen" aria-label={title} tabIndex={0} data-paused={paused} data-editing={editing}
        onPointerDown={storageKey === null ? undefined : reorder.onPointerDown}>
        <StartBackdrop />
        <h1 className="sr-only">{title}</h1>
        {ordered.length ? (
          <>
            {status}
            <div ref={wallRef} onContextMenu={storageKey === null ? undefined : reorder.onContextMenu} onLostPointerCapture={storageKey === null ? undefined : reorder.onLostPointerCapture}>
              <TileEditContext.Provider value={editing}>
                <TileGrid packing={packing} positions={reorder.preview?.positions ?? placements} selectedId={editingEntry?.id} dropSlot={reorder.preview?.dropSlot}>
                  {ordered.map((entry, index) => children(entry, index))}
                </TileGrid>
              </TileEditContext.Provider>
            </div>
            {moreTiles && !editing && (
              <div className="start-more" aria-hidden="true">
                <ChevronDown size={20} strokeWidth={1.6} />
              </div>
            )}
          </>
        ) : empty}
        {editingEntry && (
          <EditAppBar
            options={editingEntry.sizeOptions?.filter(option =>
              !editingEntry.supportedSizes || isSameSpan(option.span, tileDimensionsFor(option.span, profile))) ?? []}
            activeSpan={editingEntry.span}
            pickerOpen={pickerOpen}
            onTogglePicker={() => setPickerOpen((open) => !open)}
            onSize={(span) => {
              reorder.finish();
              animateLayout();
              setSpan(editingEntry.id, span);
              setPickerOpen(false);
            }}
            onReset={() => {
              reorder.finish();
              animateLayout();
              reset();
              setPickerOpen(false);
            }}
            onDone={() => {
              reorder.finish();
              close();
            }}
          />
        )}
      </main>
    </>
  );
}
