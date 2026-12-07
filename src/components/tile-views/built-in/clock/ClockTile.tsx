import { useEffect, useMemo, useState } from 'react';
import type { TileSpan } from '@/components/metro/types';
import { useTileDimensions } from '@/components/metro/useTileDimensions';
import type { Block } from '../../contracts';

export default function ClockTile({ spec, span }: { spec: Block<'clock'>; span: TileSpan }) {
  const { columns, rows } = useTileDimensions(span);
  const compact = columns === 1 && rows === 1;
  const [now, setNow] = useState<Date>();

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function tick() {
      const timestamp = Date.now();
      setNow(new Date(timestamp));
      timer = setTimeout(tick, 1000 - timestamp % 1000);
    }
    tick();
    return () => clearTimeout(timer);
  }, []);

  const time = useMemo(() => new Intl.DateTimeFormat('zh-CN', {
    timeZone: spec.timeZone, hourCycle: 'h23', hour: '2-digit', minute: '2-digit',
    second: compact ? undefined : '2-digit',
  }), [compact, spec.timeZone]);
  const date = useMemo(() => new Intl.DateTimeFormat('zh-CN', {
    timeZone: spec.timeZone, month: 'long', day: 'numeric', weekday: 'long',
  }), [spec.timeZone]);

  return (
    <article className="tile-view clock-content" data-compact={compact} title={spec.timeZone}>
      <h2 className="tile-caption">{spec.title}</h2>
      <time className="clock-reading" dateTime={now?.toISOString()}>
        {now ? time.format(now) : compact ? '--:--' : '--:--:--'}
      </time>
      {!compact && now && <p className="clock-date">{date.format(now)}</p>}
    </article>
  );
}
