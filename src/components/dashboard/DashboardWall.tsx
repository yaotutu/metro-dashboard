'use client';

import { Pause, Play } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MetroStart, ToastStack, WpProgress, type MetroEntry } from '@/components/metro';
import { diffToastEvents, type ToastEvent } from '@/lib/dashboard/toasts';
import { TileContent } from '@/components/tile-views/TileContent';
import type { TileSpec } from '@metro-dashboard/plugin-sdk';

/**
 * The player: turns manifest tiles into the Start wall. Everything Start-screen-
 * shaped (grid, edit mode, motion, backdrop) lives in MetroStart; this layer only
 * delegates tile rendering and turns data events into toasts.
 */
export function DashboardWall({ tiles, title, loading = false, failed = false, packing }: {
  tiles: readonly TileSpec[];
  title: string;
  loading?: boolean;
  failed?: boolean;
  packing?: 'dense' | 'ordered';
}) {
  const [paused, setPaused] = useState(false);
  const [toastQueue, setToastQueue] = useState<ToastEvent[]>([]);
  const toastSeq = useRef(0);

  const pushToasts = useCallback((events: ToastEvent[]) => {
    if (!events.length) return;
    setToastQueue((queue) => [...queue, ...events.map((event) => ({ ...event, id: `${event.id}#${++toastSeq.current}` }))]);
  }, []);

  // Tile notifications and meter threshold crossings share the same Toast queue.
  const prevTiles = useRef(tiles);
  useEffect(() => {
    pushToasts(diffToastEvents(prevTiles.current, tiles));
    prevTiles.current = tiles;
  }, [tiles, pushToasts]);

  const prevFailed = useRef(failed);
  useEffect(() => {
    if (failed && !prevFailed.current) {
      pushToasts([{ id: 'refresh-failed', icon: 'gauge', title: '数据刷新失败', text: '保留上次读取的数据，稍后自动重试' }]);
    }
    prevFailed.current = failed;
  }, [failed, pushToasts]);

  /** A tap "opened the app": scroll to the tile and give it a pulse. */
  const activateToast = useCallback((tileId?: string) => {
    if (!tileId) return;
    const el = document.querySelector(`[data-widget-id="${CSS.escape(tileId)}"]`);
    if (!(el instanceof HTMLElement)) return;
    el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    el.classList.remove('tile-pulse');
    void el.offsetWidth; // restart the pulse
    el.classList.add('tile-pulse');
    el.addEventListener('animationend', () => el.classList.remove('tile-pulse'), { once: true });
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToastQueue((queue) => queue.filter((toast) => toast.id !== id));
  }, []);

  const tileById = useMemo(() => new Map(tiles.map((tile) => [tile.id, tile])), [tiles]);

  // 路由舞台一直工作，不接受暂停；暂停键留给别的动态磁贴。
  const chart = tiles.find((tile) => tile.content.block === 'chart');
  const changingChart = tiles.find((tile) => tile.content.block === 'chart' && tile.content.points.length > 1);
  const changingValue = tiles.find((tile) => tile.content.block === 'value' && tile.content.flip);
  const changingQuota = tiles.find(({ content }) => content.block === 'meters'
    && content.items.some(({ resetsAt }) => resetsAt && Number.isFinite(Date.parse(resetsAt))));
  const changingPhoto = tiles.find(({ content }) => content.block === 'photo' && content.images.length > 1);
  const controlHost = (chart ?? changingChart ?? changingValue ?? changingQuota ?? changingPhoto)?.id;
  const MotionIcon = paused ? Play : Pause;
  const motionLabel = paused ? '继续动态磁贴' : '暂停动态磁贴';
  const motionControl = useMemo(() => (
    <button type="button" className="motion-toggle" onClick={() => setPaused((value) => !value)} title={motionLabel} aria-label={motionLabel}>
      <MotionIcon size={15} aria-hidden="true" />
    </button>
  ), [MotionIcon, motionLabel]);

  const renderTile = useCallback((entry: MetroEntry, order: number) => {
    const tile = tileById.get(entry.id);
    if (!tile) return null;
    return <TileContent key={tile.id} tile={tile} span={entry.span} order={order} motionControl={tile.id === controlHost ? motionControl : undefined} />;
  }, [tileById, controlHost, motionControl]);

  return (
    <>
      <ToastStack items={toastQueue} onDismiss={dismissToast} onActivate={activateToast} />
      <MetroStart
        entries={tiles}
        storageKey="dashboard.start.layout.v1"
        packing={packing}
        title={title}
        paused={paused}
        status={failed ? <p className="sr-only" role="status">部分数据刷新失败，保留上次读取的数据</p> : undefined}
        empty={loading ? <WpProgress label="正在读取数据" /> : <p className="empty-state" role="status">{failed ? '暂时无法读取数据' : '暂无可显示的数据'}</p>}
      >
        {renderTile}
      </MetroStart>
    </>
  );
}
