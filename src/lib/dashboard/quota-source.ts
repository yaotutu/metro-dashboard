import type { QuotasResponse, UsageSeriesPoint } from '../types';
import { parseFeedWidgets } from './parse';
import { tileSizes, tileTones, type DashboardWidget, type TileIcon, type TileTone, type TrendPoint, type WidgetSource } from './widgets';

const number = new Intl.NumberFormat('zh-CN');
/** Pairwise-checked hues so the 2×2 cluster stays distinguishable; icons repeat the meaning. */
const statStyle: Partial<Record<string, { tone: TileTone; icon: TileIcon }>> = {
  '费用': { tone: 'orange', icon: 'cost' },
  '输入 tokens': { tone: 'accent', icon: 'download' },
  '输出 tokens': { tone: 'emerald', icon: 'upload' },
  '缓存读取': { tone: 'violet', icon: 'layers' },
};
/** Known platforms enter the hue rotation at a fixed offset so their accounts spread out. */
const platformToneOffset: Record<string, number> = { magpie: 0, google: 3 };

function toneOffsetFor(adapterId: string): number {
  const known = platformToneOffset[adapterId];
  if (known != null) return known;
  let hash = 5381;
  for (const char of adapterId) hash = (hash * 33 + char.charCodeAt(0)) >>> 0;
  return hash % tileTones.length;
}

function pointFor({ time, label, value }: UsageSeriesPoint): TrendPoint {
  const day = /^\d{4}-(\d{2})-(\d{2})/.exec(time);
  return { id: time, label: day ? `${Number(day[1])}/${Number(day[2])}` : label || time, value };
}

export function quotaWidgets({ platforms }: QuotasResponse): DashboardWidget[] {
  const quotas: DashboardWidget[] = [];
  const metrics: DashboardWidget[] = [];
  const trends: DashboardWidget[] = [];
  for (const platform of platforms) {
    const { adapterId, displayName, accounts, usage } = platform;
    const toneOffset = toneOffsetFor(adapterId);
    // Hue follows the account's original position, so a failed sibling never recolors survivors.
    for (const [index, account] of accounts.entries()) {
      if (account.status !== 'ok') continue;
      const windows = account.windows
        .filter((window) => Number.isFinite(window.remainingFraction))
        .map(({ id, label, remainingFraction, resetsAt }) => (
          resetsAt ? { id, label, remainingFraction, resetsAt } : { id, label, remainingFraction }
        ));
      const balance = account.balance?.trim();
      if (!windows.length && !balance) continue;
      quotas.push({
        kind: 'quota', id: `${adapterId}:quota:${account.id}`,
        span: windows.length > 2 ? tileSizes.wide : tileSizes.square,
        tone: tileTones[(toneOffset + index) % tileTones.length],
        title: account.name, source: displayName, windows, balance,
        icon: balance ? 'wallet' : adapterId === 'magpie' ? 'bird' : adapterId === 'google' ? 'sparkles' : 'gauge',
      });
    }
    if (!usage) continue;
    const points = (usage.series ?? []).filter(({ time, value }) => time && Number.isFinite(value)).map(pointFor);
    const latest = points.at(-1);
    const [first, ...rest] = usage.stats;
    if (first) {
      metrics.push({
        kind: 'metric', id: `${adapterId}:usage`, span: tileSizes.square, tone: 'magenta', variant: 'headline', title: first.label,
        primary: { value: first.value, label: usage.periodLabel, icon: 'activity' },
        alternate: latest && { value: number.format(latest.value), unit: '次', label: `${latest.label} · 最近一天`, icon: 'calendar' },
      });
    }
    if (rest.length) {
      metrics.push({
        kind: 'metric-group', id: `${adapterId}:stats`, span: { ...tileSizes.square, compact: { columns: 4, rows: 1 } },
        label: `${displayName} · ${usage.periodLabel}`, columns: 2, compactColumns: 4,
        items: rest.map(({ label, value }, index) => ({
          id: label, title: label, tone: statStyle[label]?.tone ?? tileTones[(3 + index) % tileTones.length],
          primary: { value, icon: statStyle[label]?.icon ?? 'gauge' },
        })),
      });
    }
    if (latest) {
      trends.push({
        kind: 'trend', id: `${adapterId}:trend`, span: { columns: 6, rows: 2 }, title: usage.seriesLabel ?? '每日调用次数',
        source: displayName, unit: '次', valueLabel: '调用次数', latestSuffix: '单日', points,
      });
    }
  }
  return [...quotas, ...metrics, ...trends];
}

export const quotaSource: WidgetSource = {
  id: 'quota',
  refreshMs: 60_000,
  async read(signal) {
    const response = await fetch('/api/feeds/llm-quotas', { cache: 'no-store', signal });
    if (!response.ok) throw new Error('Feed request failed');
    const feed = await response.json() as { degraded?: boolean; payload: QuotasResponse };
    // The server keeps serving the last good payload after an upstream failure;
    // flagging it keeps the wall's stale-data notice honest.
    if (feed.degraded) throw new Error('Feed data is stale');
    return parseFeedWidgets(quotaWidgets(feed.payload));
  },
};
