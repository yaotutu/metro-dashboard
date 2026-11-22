'use client';

import { useId, useState, type ReactNode } from 'react';
import { ChartNoAxesColumn, Maximize2, Minimize2, Table2 } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { LiveValue, SlideFaces } from '@/components/metro';
import type { ContentBlock } from '@/lib/protocol/manifest';

const number = new Intl.NumberFormat('zh-CN');
const compact = new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 });

/** The `chart` content block: glance ticker, full axes, and a table view. */
export default function TrendPanel({ spec, motionControl }: { spec: Extract<ContentBlock, { block: 'chart' }>; motionControl?: ReactNode }) {
  const [view, setView] = useState<'glance' | 'chart' | 'table'>('glance');
  const hatch = useId();
  const { points, title, source, unit, valueLabel, latestSuffix } = spec;
  const unitText = unit ? ` ${unit}` : '';
  const split = Math.ceil(points.length / 2);
  const latest = points.at(-1);
  const peak = points.reduce<(typeof points)[number] | undefined>((max, point) => !max || point.value > max.value ? point : max, undefined);
  const latestValue = latest ? number.format(latest.value) : '';
  const peakValue = peak ? number.format(peak.value) : '';
  const glance = view === 'glance';
  const showTable = view === 'table';
  const ExpandIcon = glance ? Maximize2 : Minimize2;
  const DataIcon = showTable ? ChartNoAxesColumn : Table2;
  const detailsLabel = glance ? '展开趋势' : '收起趋势';
  const dataLabel = showTable ? '查看图表' : '查看数据';

  return (
    <section className="trend-content" aria-label={`${source} · ${title}${unit ? `（${unit}）` : ''}`} data-view={view}>
      {!glance && <h2 className="trend-detail-title">{title}{unit && <span> · {unit}</span>}</h2>}
      {glance && latest && peak && <SlideFaces className="trend-ticker"
        description={`${latest.label} ${latestValue}${unitText}，区间峰值 ${peakValue}${unitText}`}
        front={<><LiveValue value={latestValue} /><span>{latest.label}{latestSuffix && ` · ${latestSuffix}`}</span></>}
        back={latest.id !== peak.id ? <><LiveValue value={peakValue} /><span>{peak.label} · 区间峰值</span></> : undefined}
      />}
      {showTable ? (
        <>
          <div className="trend-tables">
            {[points.slice(0, split), points.slice(split)].filter((part) => part.length > 0).map((part, index) => (
              <table key={index}>
                <caption className="sr-only">{title}（第 {index + 1} 组）</caption>
                <thead><tr><th scope="col">时间</th><th scope="col">{valueLabel ?? '数值'}</th></tr></thead>
                <tbody>{part.map((point) => <tr key={point.id}><th scope="row">{point.label}</th><td>{number.format(point.value)}</td></tr>)}</tbody>
              </table>
            ))}
          </div>
          <div className="trend-table-wide" role="region" aria-label={title} tabIndex={0} data-horizontal-scroll data-no-tile-tilt>
            <table>
              <thead><tr><th scope="col">时间</th>{points.map((point) => <th scope="col" key={point.id}>{point.label}</th>)}</tr></thead>
              <tbody><tr><th scope="row">{valueLabel ?? '数值'}</th>{points.map((point) => <td key={point.id}>{number.format(point.value)}</td>)}</tr></tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="trend-chart" data-no-tile-tilt style={{ '--chart-hatch': `url(#${hatch})` } as React.CSSProperties}>
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <BarChart data={points} accessibilityLayer aria-label={title} margin={{ top: 5, right: 4, left: 0, bottom: 0 }}>
              <defs>
                <pattern id={hatch} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <path d="M0 0v4" className="chart-hatching" strokeWidth="2" />
                </pattern>
              </defs>
              {!glance && <CartesianGrid vertical={false} stroke="var(--line)" />}
              <XAxis dataKey="label" hide={glance} tickLine={false} axisLine={{ stroke: 'var(--line)' }} tick={{ fill: 'var(--chart-muted)', fontSize: 10 }} minTickGap={15} interval="preserveStartEnd" tickMargin={5} height={20} />
              <YAxis hide={glance} tickCount={4} tickLine={false} axisLine={false} width={35} tickFormatter={(value: number) => compact.format(value)} tick={{ fill: 'var(--chart-muted)', fontSize: 10 }} />
              <Tooltip isAnimationActive={false} cursor={{ fill: 'var(--chart-hover)' }} content={({ active, label, payload }) => {
                const value = payload?.[0]?.value;
                return active && typeof value === 'number' ? <div className="chart-tooltip" role="status">{label} · {number.format(value)}{unitText}</div> : null;
              }} />
              <Bar dataKey="value" name={valueLabel} maxBarSize={glance ? 20 : 24} radius={[4, 4, 0, 0]} fill="var(--series)" isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      <footer className="trend-footer">
        <div className="tile-caption-line">
          <p className="tile-caption trend-caption">{glance ? title : '趋势'}</p>
          {source && <span className="tile-caption-meta">{source}</span>}
        </div>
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
