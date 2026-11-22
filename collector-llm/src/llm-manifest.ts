import { tileSizes, tileTones, type TileIcon, type TileTone } from '../../src/components/metro/types';
import { sizeLabels } from '../../src/lib/protocol/templates';
import type { TileSizeOption, TileSpec } from '../../src/lib/protocol/manifest';
import type { PlatformResult, UsageSeriesPoint } from './types';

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
const codexQuotaSpan = { ...tileSizes.wide, compact: tileSizes.square };
const geminiQuotaSpan = { columns: 3, rows: 2, compact: tileSizes.square };

type LlmSizeId = keyof typeof sizeLabels;

function sizeOptions(ids: readonly LlmSizeId[]): TileSizeOption[] {
  return ids.map((id) => ({ id, label: sizeLabels[id], span: tileSizes[id] }));
}

function toneOffsetFor(adapterId: string): number {
  const known = platformToneOffset[adapterId];
  if (known != null) return known;
  let hash = 5381;
  for (const char of adapterId) hash = (hash * 33 + char.charCodeAt(0)) >>> 0;
  return hash % tileTones.length;
}

function pointFor({ time, label, value }: UsageSeriesPoint) {
  const day = /^\d{4}-(\d{2})-(\d{2})/.exec(time);
  return { id: time, label: day ? `${Number(day[1])}/${Number(day[2])}` : label || time, value };
}

/**
 * Platform results → manifest tiles: the whole LLM dashboard as pure server-side
 * mapping, so any manifest-capable client renders it without knowing what an
 * LLM quota is. Hue follows the account's original position, so a failed sibling
 * never recolors survivors.
 */
export function llmManifestFor(platforms: readonly PlatformResult[]): TileSpec[] {
  const quotas: { tile: TileSpec; priority: number }[] = [];
  const values: TileSpec[] = [];
  const trends: TileSpec[] = [];
  for (const platform of platforms) {
    const { adapterId, displayName, accounts, usage } = platform;
    const toneOffset = toneOffsetFor(adapterId);
    let featuredGemini = false;
    for (const [index, account] of accounts.entries()) {
      if (account.status !== 'ok') continue;
      const items = account.windows
        .filter((window) => Number.isFinite(window.remainingFraction))
        .map(({ id, label, remainingFraction, resetsAt }) => (
          resetsAt ? { id, label, value: remainingFraction, resetsAt } : { id, label, value: remainingFraction }
        ));
      const balance = account.balance?.trim();
      if (!items.length && !balance) continue;
      const codex = adapterId === 'magpie' && account.id === 'magpie:codex';
      const gemini = adapterId === 'google' && /^Gemini\b/i.test(account.name);
      const minimax = adapterId === 'magpie' && /^magpie:minimax(?:-|$)/.test(account.id);
      const priority = codex ? 0 : gemini ? 1 : minimax ? 3 : 2;
      let span: TileSpec['span'] = items.length > 2 && !minimax ? tileSizes.wide : tileSizes.square;
      if (codex) span = codexQuotaSpan;
      if (gemini && !featuredGemini) {
        span = geminiQuotaSpan;
        featuredGemini = true;
      }
      quotas.push({
        priority,
        tile: {
          id: `${adapterId}:quota:${account.id}`,
          span,
          tone: tileTones[(toneOffset + index) % tileTones.length],
          sizeOptions: sizeOptions(['square', 'wide', 'tall', 'large']),
          content: {
            block: 'meters', title: account.name, source: displayName, items,
            icon: balance ? 'wallet' : adapterId === 'magpie' ? 'bird' : adapterId === 'google' ? 'sparkles' : 'gauge',
            ...(balance ? { balance } : {}),
          },
        },
      });
    }
    if (!usage) continue;
    const points = (usage.series ?? []).filter(({ time, value }) => time && Number.isFinite(value)).map(pointFor);
    const latest = points.at(-1);
    const [first, ...rest] = usage.stats;
    if (first) {
      values.push({
        id: `${adapterId}:usage`, span: tileSizes.square, tone: 'magenta',
        sizeOptions: sizeOptions(['square', 'wide']),
        content: {
          block: 'value', value: first.value, label: usage.periodLabel, icon: 'activity', caption: first.label,
          flip: latest && { value: number.format(latest.value), unit: '次', label: `${latest.label} · 最近一天`, icon: 'calendar' },
        },
      });
    }
    if (rest.length) {
      const squareCluster = adapterId === 'magpie' && rest.length === 4;
      values.push({
        id: `${adapterId}:stats`, span: squareCluster ? tileSizes.square : { ...tileSizes.square, compact: { columns: 4, rows: 1 } },
        content: {
          block: 'cluster', label: `${displayName} · ${usage.periodLabel}`, columns: 2, compactColumns: squareCluster ? 2 : 4,
          items: rest.map(({ label, value }, index) => ({
            id: label, title: label, value,
            tone: statStyle[label]?.tone ?? tileTones[(3 + index) % tileTones.length],
            icon: statStyle[label]?.icon ?? 'gauge',
          })),
        },
      });
    }
    if (latest) {
      trends.push({
        id: `${adapterId}:trend`,
        span: { columns: 6, rows: 2 },
        sizeOptions: [
          { id: 'wide', label: sizeLabels.wide, span: { columns: 6, rows: 2 } },
          ...sizeOptions(['large', 'xl']),
        ],
        content: {
          block: 'chart', title: usage.seriesLabel ?? '每日调用次数', source: displayName,
          unit: '次', valueLabel: '调用次数', latestSuffix: '单日', points,
        },
      });
    }
  }
  quotas.sort((a, b) => a.priority - b.priority);
  const tiles = quotas.map(({ tile }) => tile);
  const secondaryQuota = quotas.findIndex(({ priority }) => priority > 1);
  const summaryCluster = values.findIndex(({ id, content }) => id === 'magpie:stats' && content.block === 'cluster' && content.items.length === 4);
  if (secondaryQuota > 0 && summaryCluster >= 0) {
    const [summary] = values.splice(summaryCluster, 1);
    tiles.splice(secondaryQuota, 0, summary);
  }
  return [...tiles, ...values, ...trends];
}
