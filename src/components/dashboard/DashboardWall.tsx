'use client';

import dynamic from 'next/dynamic';
import { Pause, Play } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';import AccountCard from '@/components/panels/AccountCard';
import { MetroStart, MetroStat, Tile, TileCluster, TileGlyph, ToastStack, WpProgress, tileSizes, type MetroEntry, type TileSpan } from '@/components/metro';
import { sizeOptionsFor } from '@/lib/dashboard/start-layout';
import { diffToastEvents, type ToastEvent } from '@/lib/dashboard/toasts';
import type { DashboardWidget } from '@/lib/dashboard/widgets';

const TrendPanel = dynamic(() => import('@/components/panels/TrendPanel'), {
  loading: () => <WpProgress label="正在加载趋势" />,
});

/** Renders one widget inside the wall; the span comes from the entry so saved sizes win over defaults. */
function WidgetTile({ widget, span, order, motionControl }: { widget: DashboardWidget; span: TileSpan; order: number; motionControl?: ReactNode }) {
  if (widget.kind === 'metric-group') {
    return (
      <TileCluster id={widget.id} span={span} label={widget.label} columns={widget.columns} compactColumns={widget.compactColumns}>
        {widget.items.map((item, index) => (
          <Tile key={item.id} span={tileSizes.small} className="stat-tile" tone={item.tone ?? widget.tone} order={order + index}>
            <MetroStat stat={item} variant="iconic" />
          </Tile>
        ))}
      </TileCluster>
    );
  }

  let content: ReactNode;
  const props = { id: widget.id, span, tone: widget.tone, order };
  let className: string = widget.kind + '-tile';
  switch (widget.kind) {
    case 'quota':
      className = 'account-tile';
      content = <AccountCard widget={widget} order={order} />;
      break;
    case 'metric': {
      const iconic = widget.variant === 'iconic' && !widget.alternate;
      className = iconic ? 'stat-tile' : 'metric-tile';
      content = <MetroStat stat={widget} variant={widget.variant} controls={motionControl} />;
      break;
    }
    case 'trend':
      content = <TrendPanel widget={widget} motionControl={motionControl} />;
      break;
    case 'notice':
      content = (
        <article className="notice-content">
          <TileGlyph icon={widget.icon} />
          <h2 className="tile-caption">{widget.title}</h2>
          <p>{widget.text}</p>
          {widget.source && <small>{widget.source}</small>}
        </article>
      );
      break;
    default: {
      const unreachable: never = widget;
      return unreachable;
    }
  }
  return <Tile {...props} className={className}>{content}</Tile>;
}

/**
 * The dashboard on top of the Metro kit: maps widgets onto wall entries, picks each
 * tile's content, and turns data events into Windows Phone toasts. Everything
 * Start-screen-shaped (grid, edit mode, motion, backdrop) lives in MetroStart.
 */
export function DashboardWall({ widgets, title, loading = false, failed = false, packing }: {
  widgets: readonly DashboardWidget[];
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

  // Data events raise Windows Phone toasts: quota crossing into low or exhausted.
  const prevWidgets = useRef(widgets);
  useEffect(() => {
    pushToasts(diffToastEvents(prevWidgets.current, widgets));
    prevWidgets.current = widgets;
  }, [widgets, pushToasts]);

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
    el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    el.classList.remove('tile-pulse');
    void el.offsetWidth; // restart the pulse
    el.classList.add('tile-pulse');
    el.addEventListener('animationend', () => el.classList.remove('tile-pulse'), { once: true });
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToastQueue((queue) => queue.filter((toast) => toast.id !== id));
  }, []);

  // The wall works on Metro entries; the dashboard maps its widgets onto them.
  const entries = useMemo(() => widgets.map((widget) => ({ id: widget.id, span: widget.span, sizeOptions: sizeOptionsFor(widget) })), [widgets]);
  const widgetById = useMemo(() => new Map(widgets.map((widget) => [widget.id, widget])), [widgets]);

  const trend = widgets.find((widget) => widget.kind === 'trend');
  const changingTrend = widgets.some((widget) => widget.kind === 'trend' && widget.points.length > 1);
  const changingMetric = widgets.find((widget) => widget.kind === 'metric' && widget.alternate);
  const controlHost = changingTrend || changingMetric ? (trend ?? changingMetric)?.id : undefined;
  const MotionIcon = paused ? Play : Pause;
  const motionLabel = paused ? '继续动态磁贴' : '暂停动态磁贴';
  const motionControl = useMemo(() => (
    <button type="button" className="motion-toggle" onClick={() => setPaused((value) => !value)} title={motionLabel} aria-label={motionLabel}>
      <MotionIcon size={15} aria-hidden="true" />
    </button>
  ), [MotionIcon, motionLabel]);

  const renderTile = useCallback((entry: MetroEntry, order: number) => {
    const widget = widgetById.get(entry.id);
    if (!widget) return null;
    return <WidgetTile key={widget.id} widget={widget} span={entry.span} order={order} motionControl={widget.id === controlHost ? motionControl : undefined} />;
  }, [widgetById, controlHost, motionControl]);

  return (
    <>
      <ToastStack items={toastQueue} onDismiss={dismissToast} onActivate={activateToast} />
      <MetroStart
        entries={entries}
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
