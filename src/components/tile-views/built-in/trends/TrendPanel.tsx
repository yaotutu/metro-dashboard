'use client';

import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ChartNoAxesColumn, Maximize2, Minimize2, Table2 } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { LiveValue, SlideFaces, type TileSpan } from '@/components/metro';
import { useTileDimensions } from '@/components/metro/useTileDimensions';
import type { ContentBlock } from '@metro-dashboard/plugin-sdk';

const number = new Intl.NumberFormat('zh-CN');
const compact = new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 });

/** The `chart` content block: latest reading, trend preview and expanded details. */
export default function TrendPanel({ spec, span, motionControl }: { spec: Extract<ContentBlock, { block: 'chart' }>; span: TileSpan; motionControl?: ReactNode }) {
  const [view, setView] = useState<'glance' | 'chart' | 'table'>('glance');
  const hatch = useId();
  const [cellSize, setCellSize] = useState(100);
  const scale = cellSize / 100;
  const { columns, rows } = useTileDimensions(span);
  const { points, title, source, unit, valueLabel, latestSuffix } = spec;
  const density = columns === 1 || rows === 1 ? 'summary'
    : points.length > 1 ? 'preview' : 'ticker';
  const flow = columns > rows ? 'wide' : rows > columns ? 'tall' : 'square';
  const unitText = unit ? ` ${unit}` : '';
  const split = Math.ceil(points.length / 2);
  const latest = points.at(-1);
  const latestValue = latest ? number.format(latest.value) : '';
  const glance = view === 'glance';
  const summary = glance && density === 'summary';
  const peak = glance && !summary
    ? points.reduce<(typeof points)[number] | undefined>((max, point) => !max || point.value > max.value ? point : max, undefined)
    : undefined;
  const showTable = view === 'table';
  const showChart = view === 'chart' || (glance && density === 'preview');
  const panel = useRef<HTMLElement>(null);
  const wasGlance = useRef(glance);
  useLayoutEffect(() => {
    if (wasGlance.current === glance) return;
    wasGlance.current = glance;
    // Repacking can move the tile when it gains or releases detail cells.
    panel.current?.closest('.trend-tile')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [glance]);
  const ExpandIcon = glance ? Maximize2 : Minimize2;
  const DataIcon = showTable ? ChartNoAxesColumn : Table2;
  const detailsLabel = glance ? '展开趋势' : '收起趋势';
  const dataLabel = showTable ? '查看图表' : '查看数据';
  const latestLabel = latestSuffix && latest ? `${latest.label} · ${latestSuffix}` : latest?.label;
  const latestReading = `${latestValue}${unitText}`;
  const peakValue = peak ? number.format(peak.value) : '';
  const readout = <LiveValue value={latestReading}>{latestValue}{unit && <small>{unitText}</small>}</LiveValue>;

  return (
    <section ref={panel} className="tile-view trend-content" aria-label={`${source} · ${title}${unit ? `（${unit}）` : ''}`} data-view={view} data-density={density} data-flow={flow}
      data-no-tile-tilt={!glance || undefined}>
      {!glance && <h2 className="trend-detail-title" title={`${title}${unitText}`}>{title}{unit && <span> · {unit}</span>}</h2>}
      {summary && <div className="trend-summary">
        <h2 className="tile-caption" title={title}>{title}</h2>
        {latest && <div title={`${latestLabel} · ${latestReading}`}><span className="sr-only">{latestLabel} </span>{readout}</div>}
      </div>}
      {glance && latest && peak && <SlideFaces className="trend-ticker"
        description={`${latestLabel} ${latestReading}，区间峰值 ${peakValue}${unitText}`}
        front={<>{readout}<span title={latestLabel}>{latestLabel}</span></>}
        back={latest !== peak ? <><LiveValue value={`${peakValue}${unitText}`}>{peakValue}{unit && <small>{unitText}</small>}</LiveValue><span title={`${peak.label} · 区间峰值`}>{peak.label} · 区间峰值</span></> : undefined}
      />}
      {showTable && (
        <>
          <div className="trend-tables" role="region" aria-label={title} tabIndex={0} data-no-tile-tilt>
            {[points.slice(0, split), points.slice(split)].filter((part) => part.length > 0).map((part, index) => (
              <table key={index}>
                <caption className="sr-only">{title}（第 {index + 1} 组）</caption>
                <thead><tr><th scope="col">时间</th><th scope="col" title={valueLabel}>{valueLabel ?? '数值'}</th></tr></thead>
                <tbody>{part.map((point) => {
                  const value = number.format(point.value);
                  return <tr key={point.id}><th scope="row" title={point.label}>{point.label}</th><td title={value}>{value}</td></tr>;
                })}</tbody>
              </table>
            ))}
          </div>
          <div className="trend-table-wide" role="region" aria-label={title} tabIndex={0} data-horizontal-scroll data-no-tile-tilt>
            <table>
              <thead><tr><th scope="col">时间</th>{points.map((point) => <th scope="col" key={point.id} title={point.label}>{point.label}</th>)}</tr></thead>
              <tbody><tr><th scope="row">{valueLabel ?? '数值'}</th>{points.map((point) => <td key={point.id}>{number.format(point.value)}</td>)}</tr></tbody>
            </table>
          </div>
        </>
      )}
      {showChart && (
        <div className="trend-chart" data-no-tile-tilt style={{ '--chart-hatch': `url(#${hatch})` } as React.CSSProperties}>
          <ResponsiveContainer width="100%" height="100%" minWidth={0} onResize={() => {
            const grid = panel.current?.closest('.start-mosaic');
            if (!grid) return;
            const size = Number.parseFloat(getComputedStyle(grid).gridAutoRows);
            const tile = panel.current?.closest('.metro-tile');
            const scale = tile ? Number(getComputedStyle(tile).getPropertyValue('--tile-layout-scale')) : 1;
            if (size > 0) setCellSize(size * (scale || 1));
          }}>
            <BarChart data={points} accessibilityLayer aria-label={title} margin={{ top: 5 * scale, right: 4 * scale, left: 0, bottom: 0 }}>
              <defs>
                <pattern id={hatch} width={4 * scale} height={4 * scale} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <path d={`M0 0v${4 * scale}`} className="chart-hatching" strokeWidth={2 * scale} />
                </pattern>
              </defs>
              {!glance && <CartesianGrid vertical={false} stroke="var(--line)" />}
              <XAxis dataKey="label" hide={glance} tickLine={false} axisLine={{ stroke: 'var(--line)' }} tick={{ fill: 'var(--chart-muted)', fontSize: 10 * scale }} minTickGap={15 * scale} interval="preserveStartEnd" tickMargin={5 * scale} height={20 * scale} />
              <YAxis hide={glance} tickCount={4} tickLine={false} axisLine={false} width={35 * scale} tickFormatter={(value: number) => compact.format(value)} tick={{ fill: 'var(--chart-muted)', fontSize: 10 * scale }} />
              <Tooltip isAnimationActive={false} cursor={{ fill: 'var(--chart-hover)' }} content={({ active, label, payload }) => {
                const value = payload?.[0]?.value;
                return active && typeof value === 'number' ? <div className="chart-tooltip" role="status">{label} · {number.format(value)}{unitText}</div> : null;
              }} />
              <Bar dataKey="value" name={valueLabel} maxBarSize={(glance ? 20 : 24) * scale} radius={[4 * scale, 4 * scale, 0, 0]} fill="var(--series)" isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      <footer className="trend-footer">
        {!summary && <div className="tile-caption-line trend-caption">
          {glance && <p className="tile-caption" title={title}>{title}</p>}
          {source && <span className="tile-caption-meta" title={source}>{source}</span>}
        </div>}
        <div className="trend-actions">
          {!glance && <button className="chart-toggle" type="button" onClick={() => setView(showTable ? 'chart' : 'table')} title={dataLabel} aria-label={dataLabel}>
            <DataIcon size={16} aria-hidden="true" />
          </button>}
          {motionControl}
          <button className="chart-toggle trend-expand" type="button" onClick={() => setView(glance ? 'chart' : 'glance')} aria-expanded={!glance} title={detailsLabel} aria-label={detailsLabel}>
            <ExpandIcon size={16} aria-hidden="true" />
          </button>
        </div>
      </footer>
    </section>
  );
}
