'use client';

import { ChevronDown } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { EditAppBar } from './EditAppBar';
import { StartBackdrop } from './StartBackdrop';
import { TileEditContext } from './TileEditContext';
import { TileGrid } from './TileGrid';
import { useMetroLayout } from './useMetroLayout';
import type { MetroEntry } from './types';

const LONG_PRESS_MS = 450;
/** The tile rides slightly above the finger while dragging, like the phone. */
const DRAG_LIFT = -10;
const INTERACTIVE = 'button, a, input, select, textarea, [data-no-tile-tilt]';

/**
 * The Start screen: parallax backdrop, tile wall with entrance cascade, WP8.1 rearrange
 * mode (long-press or right-click, drag with FLIP, resize picker, persistence) and the
 * overflow chevron. Content stays with the caller — children renders each entry and
 * receives its cascade order for the entrance stagger.
 */
export function MetroStart({ entries, storageKey = 'metro.start.layout.v1', packing, title, paused = false, status, empty, children }: {
  entries: readonly MetroEntry[];
  /** localStorage key for the saved arrangement; give each screen its own. */
  storageKey?: string;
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
  const { ordered, move, setSpan, reset } = useMetroLayout(entries, storageKey);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [wake, setWake] = useState(0);
  const editing = editingId != null;

  const screenRef = useRef<HTMLElement>(null);
  const wallRef = useRef<HTMLDivElement | null>(null);
  const press = useRef<{ id: string; x: number; y: number; timer: number } | null>(null);
  const drag = useRef<{ id: string; baseX: number; baseY: number } | null>(null);
  const flipBefore = useRef(new Map<string, { left: number; top: number; width: number; height: number }>());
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
      const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-horizontal-scroll]') : null;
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
  }, [entries, wake]);

  // Returning to the Start screen replayed the tile cascade, like coming back to the phone.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible') setWake((value) => value + 1);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const tileEl = useCallback((id: string) =>
    wallRef.current?.querySelector<HTMLElement>(`[data-widget-id="${CSS.escape(id)}"]`) ?? null, []);

  /** FLIP: remember where and how big every tile was before an arrangement change. */
  const captureFlip = useCallback(() => {
    const map = new Map<string, { left: number; top: number; width: number; height: number }>();
    wallRef.current?.querySelectorAll<HTMLElement>('[data-widget-id]').forEach((el) => {
      const id = el.getAttribute('data-widget-id');
      if (!id) return;
      const { left, top, width, height } = el.getBoundingClientRect();
      map.set(id, { left, top, width, height });
    });
    flipBefore.current = map;
  }, []);

  useLayoutEffect(() => {
    if (!flipTick) return;
    const before = flipBefore.current;
    flipBefore.current = new Map();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const el of wallRef.current?.querySelectorAll<HTMLElement>('[data-widget-id]') ?? []) {
      const id = el.getAttribute('data-widget-id');
      if (!id) continue;
      const prev = before.get(id);
      if (!prev || id === dragId) continue;
      const now = el.getBoundingClientRect();
      const dx = prev.left - now.left;
      const dy = prev.top - now.top;
      const sx = now.width > 0 ? prev.width / now.width : 1;
      const sy = now.height > 0 ? prev.height / now.height : 1;
      if (Math.abs(sx - 1) > .01 || Math.abs(sy - 1) > .01) {
        el.animate(
          [{ transformOrigin: 'top left', transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` }, { transformOrigin: 'top left', transform: 'none' }],
          { duration: 215, easing: 'cubic-bezier(.2, .8, .3, 1)' },
        );
      } else if (Math.abs(dx) >= 1 || Math.abs(dy) >= 1) {
        el.animate(
          [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }],
          { duration: 190, easing: 'cubic-bezier(.2, .8, .3, 1)' },
        );
      }
    }
  }, [flipTick, dragId]);

  const beginDrag = useCallback((id: string, x: number, y: number) => {
    const el = tileEl(id);
    if (!el) return;
    drag.current = { id, baseX: x, baseY: y };
    el.classList.add('tile-dragging');
    el.style.setProperty('--drag-x', '0px');
    el.style.setProperty('--drag-y', '0px');
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.animate(
        [{ transform: 'scale(1)' }, { transform: 'scale(1.035)', offset: .5 }, { transform: 'scale(1)' }],
        { duration: 180, easing: 'cubic-bezier(.2, .8, .3, 1)', composite: 'add' },
      );
    }
    setDragId(id);
  }, [tileEl]);

  const endDrag = useCallback(() => {
    const held = drag.current;
    if (!held) return;
    drag.current = null;
    setDragId(null);
    const el = tileEl(held.id);
    if (!el) return;
    const first = el.getBoundingClientRect();
    el.classList.remove('tile-dragging');
    el.style.removeProperty('--drag-x');
    el.style.removeProperty('--drag-y');
    const last = el.getBoundingClientRect();
    const dx = first.left - last.left;
    const dy = first.top - last.top;
    if ((Math.abs(dx) > 1 || Math.abs(dy) > 1) && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.animate(
        [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }],
        { duration: 190, easing: 'cubic-bezier(.2, .8, .3, 1)' },
      );
    }
  }, [tileEl]);

  const moveDrag = useCallback((x: number, y: number) => {
    const held = drag.current;
    if (!held) return;
    const el = tileEl(held.id);
    if (!el) return;
    el.style.setProperty('--drag-x', `${x - held.baseX}px`);
    el.style.setProperty('--drag-y', `${y - held.baseY}px`);
    // Aim by the lifted tile's centre; other tiles make room as it crosses them.
    const aimX = x;
    const aimY = y + DRAG_LIFT;
    let target: { id: string; rect: DOMRect } | null = null;
    for (const other of wallRef.current?.querySelectorAll<HTMLElement>('[data-widget-id]') ?? []) {
      if (other.getAttribute('data-widget-id') === held.id) continue;
      const rect = other.getBoundingClientRect();
      if (aimX >= rect.left && aimX <= rect.right && aimY >= rect.top && aimY <= rect.bottom) {
        target = { id: other.getAttribute('data-widget-id') ?? '', rect };
        break;
      }
    }
    if (!target) return;
    const ids = ordered.map((entry) => entry.id);
    const from = ids.indexOf(held.id);
    const at = ids.indexOf(target.id);
    if (from < 0 || at < 0) return;
    // Insertion position in full-array terms, converted to the dragged tile's final index.
    const after = aimX > target.rect.left + target.rect.width / 2;
    let to = after ? at + 1 : at;
    if (to > from) to -= 1;
    if (to === from) return;
    captureFlip();
    move(held.id, to);
    setFlipTick((tick) => tick + 1);
  }, [ordered, move, captureFlip, tileEl]);

  // Press-and-hold, drag, release — at window level so the pointer may leave the tiles.
  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const held = press.current;
      if (held && !drag.current) {
        if (Math.hypot(event.clientX - held.x, event.clientY - held.y) > 10) {
          window.clearTimeout(held.timer);
          press.current = null;
        }
        return;
      }
      if (drag.current) moveDrag(event.clientX, event.clientY);
    };
    const onUp = () => {
      if (press.current) {
        window.clearTimeout(press.current.timer);
        press.current = null;
      }
      endDrag();
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [moveDrag, endDrag]);

  const onWallPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const target = event.target as Element;
    if (target.closest(INTERACTIVE)) return;
    const tile = target.closest<HTMLElement>('[data-widget-id]');
    if (!tile) {
      // Tapping the empty background leaves edit mode.
      if (editing) {
        setEditingId(null);
        setPickerOpen(false);
      }
      return;
    }
    const id = tile.getAttribute('data-widget-id');
    if (!id) return;
    if (editing) {
      setEditingId(id);
      setPickerOpen(false);
      beginDrag(id, event.clientX, event.clientY);
      return;
    }
    const x = event.clientX;
    const y = event.clientY;
    press.current = {
      id, x, y,
      timer: window.setTimeout(() => {
        press.current = null;
        setEditingId(id);
        setPickerOpen(false);
        beginDrag(id, x, y);
      }, LONG_PRESS_MS),
    };
  };

  const onWallContextMenu = (event: ReactMouseEvent<HTMLDivElement>) => {
    const tile = (event.target as Element).closest<HTMLElement>('[data-widget-id]');
    if (!tile) return;
    event.preventDefault(); // Windows 8 Start used right-click for the tile menu.
    if (drag.current) return;
    setEditingId(tile.getAttribute('data-widget-id'));
    setPickerOpen(false);
  };

  useEffect(() => {
    if (!editing) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setEditingId(null);
        setPickerOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editing]);

  const editingEntry = ordered.find((entry) => entry.id === editingId);

  return (
    <>
      <main ref={screenRef} className="metro-screen" aria-label={title} tabIndex={0} data-paused={paused} data-editing={editing}>
        <StartBackdrop />
        <h1 className="sr-only">{title}</h1>
        {ordered.length ? (
          <>
            {status}
            <div ref={wallRef} onPointerDown={onWallPointerDown} onContextMenu={onWallContextMenu}>
              <TileEditContext.Provider value={editing}>
                <TileGrid key={wake} packing={packing}>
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
        {editing && (
          <EditAppBar
            options={editingEntry?.sizeOptions ?? []}
            activeSpan={editingEntry?.span}
            pickerOpen={pickerOpen}
            onTogglePicker={() => setPickerOpen((open) => !open)}
            onSize={(span) => {
              if (!editingId) return;
              captureFlip();
              setSpan(editingId, span);
              setFlipTick((tick) => tick + 1);
              setPickerOpen(false);
            }}
            onReset={() => {
              captureFlip();
              reset();
              setFlipTick((tick) => tick + 1);
              setPickerOpen(false);
            }}
            onDone={() => {
              setEditingId(null);
              setPickerOpen(false);
            }}
          />
        )}
      </main>
    </>
  );
}
