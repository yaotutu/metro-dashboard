'use client';

import dynamic from 'next/dynamic';
import { Pause, Play } from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import AccountCard from '@/components/panels/AccountCard';
import { MetroPhoto, MetroStart, MetroStat, Tile, TileCluster, TileGlyph, ToastStack, WpProgress, tileSizes, type MetroEntry, type TileSpan } from '@/components/metro';
import { diffToastEvents, type ToastEvent } from '@/lib/dashboard/toasts';
import type { ContentBlock, TileSpec } from '@/lib/protocol/manifest';

const TrendPanel = dynamic(() => import('@/components/panels/TrendPanel'), {
  loading: () => <WpProgress label="正在加载趋势" />,
});

/**
 * Renders one manifest tile; the span comes from the entry so saved sizes win over defaults.
 * Memoized with tile-level identity reuse (mergeTiles): unchanged tiles skip re-rendering.
 */
const TileContent = memo(function TileContent({ tile, span, order, motionControl }: { tile: TileSpec; span: TileSpan; order: number; motionControl?: ReactNode }) {
  const { content } = tile;
  switch (content.block) {
    case 'cluster':
      return (
        <TileCluster id={tile.id} span={span} label={content.label} columns={content.columns} compactColumns={content.compactColumns}>
          {content.items.map((item, index) => (
            <Tile key={item.id} span={tileSizes.small} className="stat-tile" tone={item.tone ?? tile.tone} order={order + index}>
              <MetroStat variant="iconic" stat={{ title: item.title, primary: { value: item.value, unit: item.unit, icon: item.icon } }} />
            </Tile>
          ))}
        </TileCluster>
      );
    case 'meters':
      return (
        <Tile id={tile.id} span={span} tone={tile.tone} order={order} className="account-tile">
          <AccountCard spec={content} span={span} motionControl={motionControl} />
        </Tile>
      );
    case 'value': {
      const iconic = content.variant === 'iconic' && !content.flip;
      return (
        <Tile id={tile.id} span={span} tone={tile.tone} order={order} className={iconic ? 'stat-tile' : 'metric-tile'}>
          <MetroStat
            variant={content.variant ?? 'headline'}
            controls={motionControl}
            stat={{
              title: content.caption ?? content.label ?? content.value,
              primary: { value: content.value, unit: content.unit, label: content.label, icon: content.icon },
              ...(content.flip ? { alternate: content.flip } : {}),
            }}
          />
        </Tile>
      );
    }
    case 'chart':
      return (
        <Tile id={tile.id} span={span} tone={tile.tone} order={order} wallpaper={false} className="trend-tile">
          <TrendPanel spec={content} motionControl={motionControl} />
        </Tile>
      );
    case 'photo':
      return (
        <Tile id={tile.id} span={span} tone={tile.tone} order={order} wallpaper={false} className="photo-tile">
          <MetroPhoto title={content.title} images={content.images} cover={content.cover} span={span} controls={motionControl} />
        </Tile>
      );
    case 'text':
      return (
        <Tile id={tile.id} span={span} tone={tile.tone} order={order} className="notice-tile">
          <article className="notice-content">
            <TileGlyph icon={content.icon} className="tile-glyph" />
            <h2 className="tile-caption">{content.title}</h2>
            <p>{content.text}</p>
            {content.source && <small>{content.source}</small>}
          </article>
        </Tile>
      );
    default: {
      const unreachable: never = content;
      return unreachable;
    }
  }
});

/**
 * The player: turns manifest tiles into the Start wall. Everything Start-screen-
 * shaped (grid, edit mode, motion, backdrop) lives in MetroStart; this layer only
 * maps content blocks to panels and turns data events into Windows Phone toasts.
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

  // Data events raise Windows Phone toasts: meter items crossing into low or exhausted.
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

  // Prefer the chart's action bar when available, then an existing two-faced tile.
  const chart = tiles.find((tile) => tile.content.block === 'chart');
  const changingChart = tiles.find((tile) => tile.content.block === 'chart' && tile.content.points.length > 1);
  const changingValue = tiles.find((tile) => tile.content.block === 'value' && tile.content.flip);
  const changingQuota = tiles.find(({ content }) => content.block === 'meters'
    && content.items.some(({ resetsAt }) => resetsAt && Number.isFinite(Date.parse(resetsAt))));
  const changingPhoto = tiles.find(({ content }) => content.block === 'photo' && content.images.length > 1);
  const firstLiveTile = changingChart ?? changingValue ?? changingQuota ?? changingPhoto;
  const controlHost = firstLiveTile ? (chart ?? firstLiveTile).id : undefined;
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

export type { ContentBlock };
