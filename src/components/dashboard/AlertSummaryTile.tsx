import { useId } from 'react';
import { Tile, TileGlyph, tileSizes } from '@/components/metro';
import { leadingAlert, severityLabels, type AlertSnapshot } from '@/lib/dashboard/alerts';
import './AlertTiles.css';

const timeOfDay = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

function elapsedTime(startedAt: number, now: number) {
  const seconds = Math.max(0, Math.floor((now - startedAt) / 1000));
  if (seconds < 60) return `${seconds} 秒`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} 分钟`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} 小时`;
  return `${Math.floor(seconds / 86400)} 天`;
}

export function AlertSummaryTile({ snapshot, now, preview = false }: {
  snapshot: AlertSnapshot;
  now: number;
  preview?: boolean;
}) {
  const headingId = useId();
  const alert = leadingAlert(snapshot.alerts);
  const state = snapshot.current ? alert?.severity ?? 'normal' : 'unknown';
  const title = snapshot.current ? alert?.title ?? '无当前告警' : '状态待确认';

  return (
    <Tile span={tileSizes.wide} wallpaper={false} className="alert-summary-tile">
      <section className="alert-summary" data-alert-state={state} aria-labelledby={headingId}>
        <header className="alert-tile-heading">
          <h2 id={headingId} className="tile-caption">告警</h2>
          {preview && <span>模拟数据</span>}
        </header>
        <div className="alert-tile-readout">
          <div className="alert-tile-total">
            <strong>{snapshot.current || alert ? snapshot.alerts.length : '—'}</strong>
            <span>{snapshot.current ? '项异常' : alert ? '项已知异常' : '异常数待确认'}</span>
          </div>
          <div className="alert-tile-message">
            <p className="alert-tile-level">
              <TileGlyph icon={state === 'normal' ? 'activity' : state === 'unknown' ? 'info' : 'alert'} />
              <span>{state === 'normal' ? '正常' : state === 'unknown' ? '更新暂缓' : severityLabels[state]}</span>
            </p>
            <p className="alert-tile-title">{title}</p>
          </div>
        </div>
        <footer className="alert-tile-detail">
          {snapshot.current && alert && <><span>{alert.source}</span><span>已持续 {elapsedTime(alert.startedAt, now)}</span></>}
          {!snapshot.current && <>
            {alert && <span>上次告警 · {alert.title}</span>}
            {snapshot.confirmedAt !== undefined && <span>最后确认 {timeOfDay.format(snapshot.confirmedAt)}</span>}
          </>}
        </footer>
      </section>
    </Tile>
  );
}
