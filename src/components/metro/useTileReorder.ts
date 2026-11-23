'use client';

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { planTileDrop, readTileGrid, type TileFootprint, type TilePlacement, type WallOrientation } from './layout';
import { crossTracks } from './tile-sizing';

const LONG_PRESS_MS = 450;
const DRAG_SLOP = 10;
const PREVIEW_DELAY_MS = 85;
const MAX_SCROLL_SPEED = 720;
export const layoutMotionId = 'metro-layout';
const INTERACTIVE = 'button, a, input, select, textarea, [data-no-tile-tilt]';
const WIDGET = '[data-tile-item][data-widget-id]';

type Point = { x: number; y: number };
type Cell = Pick<TilePlacement, 'column' | 'row'>;
type DropPlan = ReturnType<typeof planTileDrop>;
type Drag = {
  grab: Point;
  pitch: number;
  origin: TileFootprint;
  board: TileFootprint[];
  limit: Cell;
  horizontal: boolean;
  candidate: Cell;
  shown: Cell;
  shownPlan: DropPlan | null;
  stableAt: number;
  lastFrame: number;
  velocity: number;
  remainder: number;
};
type Gesture = {
  id: string;
  pointerId: number;
  pointerType: string;
  wall: HTMLDivElement;
  tile: HTMLElement;
  grid: HTMLElement;
  start: Point;
  point: Point;
  dismissOnTap: boolean;
  timer?: number;
  drag?: Drag;
};

function snapCell(offset: number, pitch: number, current: number, limit: number) {
  const index = offset / pitch + 1;
  if (Math.abs(index - current) < .58) return current;
  return Math.max(1, Math.min(limit, Math.round(index)));
}

function relativePosition(held: Gesture, drag: Drag) {
  const grid = held.grid.getBoundingClientRect();
  return { x: held.point.x - grid.left - drag.grab.x, y: held.point.y - grid.top - drag.grab.y };
}

function candidateAt(drag: Drag, { x, y }: Point) {
  const column = snapCell(x, drag.pitch, drag.candidate.column, drag.limit.column);
  const row = snapCell(y, drag.pitch, drag.candidate.row, drag.limit.row);
  if (column === drag.candidate.column && row === drag.candidate.row) return drag.candidate;
  return column === drag.origin.column && row === drag.origin.row ? drag.origin : { column, row };
}

function translateTile(tile: HTMLElement, { x, y }: Point) {
  const dx = x - tile.offsetLeft;
  const dy = y - tile.offsetTop;
  tile.style.setProperty('--drag-x', `${dx}px`);
  tile.style.setProperty('--drag-y', `${dy}px`);
}

function clearGesture(gesture: Gesture) {
  window.clearTimeout(gesture.timer);
  const { wall, pointerId, tile } = gesture;
  if (wall.hasPointerCapture(pointerId)) wall.releasePointerCapture(pointerId);
  if (!gesture.drag) return;
  tile.classList.remove('tile-dragging');
  tile.style.removeProperty('--drag-x');
  tile.style.removeProperty('--drag-y');
  tile.style.removeProperty('--grab-x');
  tile.style.removeProperty('--grab-y');
}

function scrollAtEdge(held: Gesture, drag: Drag, screen: HTMLElement, elapsed: number) {
  const { horizontal } = drag;
  const rect = screen.getBoundingClientRect();
  const start = horizontal ? rect.left : rect.top;
  const end = horizontal ? rect.right : rect.bottom;
  const coordinate = horizontal ? held.point.x : held.point.y;
  const edge = Math.min(56, (end - start) / 4);
  const strength = Math.min(1, (coordinate - start) / edge, (end - coordinate) / edge);
  if (strength >= 1) {
    drag.velocity = 0;
    drag.remainder = 0;
    return false;
  }
  const direction = coordinate < (start + end) / 2 ? -1 : 1;
  const target = direction * MAX_SCROLL_SPEED * (1 - Math.max(0, strength)) ** 2;
  const before = horizontal ? screen.scrollLeft : screen.scrollTop;
  const grid = held.grid.getBoundingClientRect();
  const style = getComputedStyle(screen);
  const padding = parseFloat(horizontal ? style.paddingRight : style.paddingBottom);
  // The held tile can extend scrollable overflow beyond the last actual grid track.
  const limit = before + (horizontal ? grid.right : grid.bottom) + padding - end;
  if (direction < 0 ? before <= 0 : limit - before < 1) {
    drag.velocity = 0;
    drag.remainder = 0;
    return false;
  }
  drag.velocity += (target - drag.velocity) * (1 - Math.exp(-elapsed / 95));
  drag.remainder += drag.velocity * elapsed / 1000;
  const step = Math.trunc(drag.remainder);
  drag.remainder -= step;
  const next = Math.max(0, Math.min(limit, before + step));
  if (horizontal) screen.scrollLeft = next;
  else screen.scrollTop = next;
  return true;
}

export function useTileReorder({ place, screenRef, wallRef, selectedId, select, close, animateLayout }: {
  place(positions: readonly TilePlacement[], orientation: WallOrientation): void;
  screenRef: RefObject<HTMLElement | null>;
  wallRef: RefObject<HTMLDivElement | null>;
  selectedId?: string;
  select(id: string): void;
  close(): void;
  animateLayout(): void;
}) {
  const gesture = useRef<Gesture | null>(null);
  const frame = useRef(0);
  const [preview, setPreview] = useState<DropPlan | null>(null);

  function finish(commit = false) {
    const held = gesture.current;
    if (!held) return;
    gesture.current = null;
    window.cancelAnimationFrame(frame.current);
    frame.current = 0;
    const drag = held.drag;
    if (drag) animateLayout();
    clearGesture(held);
    if (!drag) return;
    if (commit && drag.candidate !== drag.origin) {
      const drop = planTileDrop(drag.board, drag.origin, { id: held.id, ...drag.candidate }, drag.horizontal);
      place(drop.positions, drag.horizontal ? 'landscape' : 'portrait');
    }
    setPreview(null);
  }

  function paintDrag(time: number) {
    frame.current = 0;
    const held = gesture.current;
    const screen = screenRef.current;
    const drag = held?.drag;
    if (!held || !drag || !screen) return;
    if (!held.grid.contains(held.tile)) {
      finish();
      return;
    }
    const elapsed = drag.lastFrame ? Math.min(32, Math.max(0, time - drag.lastFrame)) : 16;
    drag.lastFrame = time;
    const scrolling = scrollAtEdge(held, drag, screen, elapsed);
    const position = relativePosition(held, drag);
    translateTile(held.tile, position);
    const candidate = candidateAt(drag, position);
    if (candidate !== drag.candidate) {
      drag.candidate = candidate;
      drag.stableAt = time + PREVIEW_DELAY_MS;
    }
    if (drag.candidate !== drag.shown && time >= drag.stableAt) {
      drag.shown = drag.candidate;
      const plan = drag.shown === drag.origin ? null
        : planTileDrop(drag.board, drag.origin, { id: held.id, ...drag.shown }, drag.horizontal);
      const previous = drag.shownPlan;
      // Crossing into the neighbour's exact slot can resolve to the same swap as the halfway cell.
      const samePlan = plan && previous && plan.positions.every(({ id, column, row }, index) => {
        const tile = previous.positions[index];
        return tile.id === id && tile.column === column && tile.row === row;
      });
      if (!samePlan && plan !== previous) {
        animateLayout();
        drag.shownPlan = plan;
        setPreview(plan);
      }
    }
    if (scrolling || drag.candidate !== drag.shown) schedulePaint();
    else drag.lastFrame = 0;
  }

  function schedulePaint() {
    if (!frame.current) frame.current = window.requestAnimationFrame(paintDrag);
  }

  function beginDrag(held: Gesture) {
    const { wall, tile, pointerId, start } = held;
    if (!wall.contains(tile)) {
      finish();
      return;
    }
    // Touch and pen already have implicit capture; transfer it to the stable wall before moving the tile.
    if (held.pointerType !== 'mouse') {
      try {
        wall.setPointerCapture(pointerId);
      } catch {
        finish();
        return;
      }
    }
    const geometry = readTileGrid(held.grid);
    const origin = geometry?.tiles.find(({ id }) => id === held.id);
    if (!geometry || !origin) {
      finish();
      return;
    }
    const { gap, pitch, tiles: board } = geometry;
    const grid = held.grid.getBoundingClientRect();
    const horizontal = window.matchMedia('(orientation: landscape)').matches;
    // Allow one extra band beyond the current wall. Keep the limit fixed throughout the gesture.
    const limit = {
      column: horizontal ? Math.round((grid.width + gap) / pitch) + 1 : crossTracks - origin.columns + 1,
      row: horizontal ? crossTracks - origin.rows + 1 : Math.round((grid.height + gap) / pitch) + 1,
    };
    const painted = tile.getBoundingClientRect();
    const grab = { x: start.x - painted.left, y: start.y - painted.top };
    const drag: Drag = { grab, pitch, origin, board, limit, horizontal, candidate: origin, shown: origin,
      shownPlan: null, stableAt: 0, lastFrame: 0, velocity: 0, remainder: 0 };
    held.drag = drag;
    for (const animation of tile.getAnimations()) {
      if (animation.id === layoutMotionId) animation.cancel();
    }
    tile.style.setProperty('--grab-x', `${grab.x}px`);
    tile.style.setProperty('--grab-y', `${grab.y}px`);
    tile.classList.add('tile-dragging');
    translateTile(tile, relativePosition(held, drag));
    select(held.id);
  }

  const onMove = useEffectEvent((event: PointerEvent) => {
    const held = gesture.current;
    if (!held || event.pointerId !== held.pointerId) return;
    if (!(event.buttons & 1)) {
      finish();
      return;
    }
    held.point = { x: event.clientX, y: event.clientY };
    if (!held.drag && Math.hypot(held.point.x - held.start.x, held.point.y - held.start.y) > DRAG_SLOP) {
      if (held.timer !== undefined) finish();
      else beginDrag(held);
    }
    if (held.drag) schedulePaint();
  });
  const onRelease = useEffectEvent((event: PointerEvent) => {
    const held = gesture.current;
    if (!held || event.pointerId !== held.pointerId) return;
    const commit = event.type === 'pointerup';
    const dismiss = commit && !held.drag && held.dismissOnTap
      && Math.hypot(event.clientX - held.start.x, event.clientY - held.start.y) <= DRAG_SLOP;
    if (commit && held.drag) {
      held.point = { x: event.clientX, y: event.clientY };
      held.drag.candidate = candidateAt(held.drag, relativePosition(held, held.drag));
    }
    finish(commit);
    if (dismiss) close();
  });
  const onInterrupt = useEffectEvent(() => finish());
  const onScroll = useEffectEvent(() => {
    const held = gesture.current;
    if (!held) return;
    if (held.drag) schedulePaint();
    else finish();
  });
  const preventTouchScroll = useEffectEvent((event: TouchEvent) => {
    // Browsers decide touch-action when the pointer first goes down, before a long press can enter edit mode.
    if (gesture.current?.drag && event.cancelable) event.preventDefault();
  });
  const cancelOnAdditionalTouch = useEffectEvent((event: PointerEvent) => {
    if (event.pointerType === 'touch' && !event.isPrimary) finish();
  });

  useEffect(() => {
    const screen = screenRef.current;
    const orientation = window.matchMedia('(orientation: landscape)');
    const onHidden = () => { if (document.hidden) onInterrupt(); };
    window.addEventListener('pointerdown', cancelOnAdditionalTouch);
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onRelease);
    window.addEventListener('pointercancel', onRelease);
    window.addEventListener('blur', onInterrupt);
    document.addEventListener('visibilitychange', onHidden);
    orientation.addEventListener('change', onInterrupt);
    screen?.addEventListener('scroll', onScroll, { passive: true });
    screen?.addEventListener('touchmove', preventTouchScroll, { passive: false });
    return () => {
      window.removeEventListener('pointerdown', cancelOnAdditionalTouch);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onRelease);
      window.removeEventListener('pointercancel', onRelease);
      window.removeEventListener('blur', onInterrupt);
      document.removeEventListener('visibilitychange', onHidden);
      orientation.removeEventListener('change', onInterrupt);
      screen?.removeEventListener('scroll', onScroll);
      screen?.removeEventListener('touchmove', preventTouchScroll);
      window.cancelAnimationFrame(frame.current);
      if (gesture.current) clearGesture(gesture.current);
      gesture.current = null;
    };
  }, [screenRef]);

  useLayoutEffect(() => {
    // Rebase the translation before paint whenever the preview or a feed update moves the tile's grid slot.
    const held = gesture.current;
    if (held?.drag) translateTile(held.tile, relativePosition(held, held.drag));
  });

  function onPointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (gesture.current || !event.isPrimary || event.button !== 0 || !(event.target instanceof Element)) return;
    if (event.target.closest(INTERACTIVE)) return;
    const wall = wallRef.current;
    const tile = event.target.closest<HTMLElement>(WIDGET);
    const grid = tile?.parentElement;
    const id = tile?.dataset.widgetId;
    if (!wall || !tile || !grid || !id || !wall.contains(tile)) {
      if (selectedId != null && !event.target.closest('.start-appbar')) close();
      return;
    }
    const point = { x: event.clientX, y: event.clientY };
    const held: Gesture = {
      id, pointerId: event.pointerId, pointerType: event.pointerType, wall, tile, grid, start: point, point,
      dismissOnTap: selectedId === id,
    };
    gesture.current = held;
    if (selectedId != null) select(id);
    else held.timer = window.setTimeout(() => beginDrag(held), LONG_PRESS_MS);
  }

  function onContextMenu(event: ReactMouseEvent<HTMLDivElement>) {
    const target = event.target;
    if (!(target instanceof Element) || target.closest(INTERACTIVE)) return;
    const id = target.closest<HTMLElement>(WIDGET)?.dataset.widgetId;
    if (!id) return;
    event.preventDefault();
    const native = event.nativeEvent;
    if (gesture.current || native instanceof PointerEvent && native.pointerType === 'touch') return;
    select(id);
  }

  function onLostPointerCapture(event: ReactPointerEvent<HTMLDivElement>) {
    // Transferring implicit touch capture from a tile to the wall also emits a lost-capture event.
    if (event.target === event.currentTarget && event.pointerId === gesture.current?.pointerId) finish();
  }

  return { preview, finish, onPointerDown, onContextMenu, onLostPointerCapture };
}
