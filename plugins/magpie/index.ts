import { tileSizes, tileTones, type TileIcon, type TileTone, defineCollectionPlugin, type MetroManifest, type TileSpec, templateSizeOptions } from '@metro-dashboard/plugin-sdk';
import { quotaTiles, type QuotaAccount } from '@metro-dashboard/quota-data';
import { discoverMagpieChoices, readMagpie, readMagpieSelection, type UsageSummary } from './upstream';

const statStyle: Partial<Record<string, { tone: TileTone; icon: TileIcon }>> = {
  '费用': { tone: 'orange', icon: 'cost' },
  '输入 tokens': { tone: 'accent', icon: 'download' },
  '输出 tokens': { tone: 'emerald', icon: 'upload' },
  '缓存读取': { tone: 'violet', icon: 'layers' },
};
const codexId = 'magpie:codex';
const miniMaxPattern = /^magpie:minimax(?:-|$)/;
const kimiPattern = /^magpie:kimi(?:-|$)/;
const isMiniMax = (accountId: string) => miniMaxPattern.test(accountId);
const isKimi = (accountId: string) => kimiPattern.test(accountId);

/**
 * Fixed hues for the accounts the wall shows. Pinning them keeps a tile's colour
 * stable when Magpie adds or removes an account, and keeps it apart from the
 * Google plugin's palette (Gemini is petrol).
 */
const accountTones: [RegExp, TileTone][] = [
  [/^magpie:codex$/, 'accent'],
  [miniMaxPattern, 'violet'],
  [kimiPattern, 'orange'],
];
const toneFor = (accountId: string): TileTone | undefined =>
  accountTones.find(([pattern]) => pattern.test(accountId))?.[1];

const number = new Intl.NumberFormat('zh-CN');
const wideChart = { columns: 6, rows: 2 };

export function magpieManifest(accounts: readonly QuotaAccount[], usage: UsageSummary | null): MetroManifest {
  const tiles = quotaTiles(accounts, {
    id: 'magpie', name: 'Magpie', toneOffset: 0, icon: 'bird',
    span: (account, count) => account.id === codexId
      ? { ...tileSizes.wide, compact: tileSizes.square }
      : count > 2 ? tileSizes.wide : tileSizes.square,
    tone: (account) => toneFor(account.id),
  });
  if (usage) tiles.push(...usageTiles(usage));
  return { version: 1, tiles };
}

function usageTiles({ stats, series, periodLabel }: UsageSummary): TileSpec[] {
  const points = series.filter(({ time, value }) => time && Number.isFinite(value)).map(({ time, label, value }) => {
    const day = /^\d{4}-(\d{2})-(\d{2})/.exec(time);
    return { id: time, label: day ? `${Number(day[1])}/${Number(day[2])}` : label || time, value };
  });
  const latest = points.at(-1);
  const [first, ...rest] = stats;
  const tiles: TileSpec[] = [];
  if (first) tiles.push({
    id: 'magpie:usage', span: tileSizes.square, tone: 'magenta', sizeOptions: templateSizeOptions(tileSizes.square),
    content: {
      block: 'value', value: first.value, label: periodLabel, icon: 'activity', caption: first.label,
      flip: latest && { value: number.format(latest.value), unit: '次', label: `${latest.label} · 最近一天`, icon: 'calendar' },
    },
  });
  if (rest.length) {
    const square = rest.length === 4;
    const span = square ? tileSizes.square : { ...tileSizes.square, compact: { columns: 4, rows: 1 } };
    tiles.push({
      id: 'magpie:stats', span, sizeOptions: templateSizeOptions(span),
      content: {
        block: 'cluster', label: `Magpie · ${periodLabel}`, columns: 2, compactColumns: square ? 2 : 4,
        items: rest.map(({ label, value }, index) => ({
          id: label, title: label, value,
          tone: statStyle[label]?.tone ?? tileTones[(3 + index) % tileTones.length],
          icon: statStyle[label]?.icon ?? 'gauge',
        })),
      },
    });
  }
  if (latest) tiles.push({
    id: 'magpie:trend', span: wideChart,
    sizeOptions: templateSizeOptions(wideChart),
    content: {
      block: 'chart', title: '每日调用次数（近 14 天）', source: 'Magpie',
      unit: '次', valueLabel: '调用次数', latestSuffix: '单日', points,
    },
  });
  return tiles;
}

export default defineCollectionPlugin({
  metadata: {
    supportedSizes: [{ columns: 2, rows: 2 }, { columns: 4, rows: 2 }],
    id: 'magpie', title: 'Magpie Quotas', description: 'Read account quotas from a Magpie gateway.', kind: 'integration', config: {
      modelId: { label: '模型 ID', modeLabel: '按模型', description: '查看模型所用提供方的账号额度。', discoverable: true },
      accountId: { label: '账号 ID', modeLabel: '按账号', description: '查看指定账号的额度。', discoverable: true },
    }, chooseOne: ['modelId', 'accountId'], environment: ['MAGPIE_URL'],
  },
  async discoverChoices({ field, signal }) {
    return discoverMagpieChoices(field, signal);
  },
  async collectTile({ signal, config }) {
    const modelId = typeof config?.modelId === 'string' ? config.modelId.trim() : undefined;
    const accountId = typeof config?.accountId === 'string' ? config.accountId.trim() : undefined;
    if (!modelId && !accountId) return { template: 'gauge', data: { note: '请填写 modelId 或 accountId' } };
    const entries = await readMagpieSelection({ modelId, accountId }, signal);
    const items = entries.flatMap(({ account, accountId: key }, index) => !account || account.error ? [] : account.windows.map(window => ({
      id: `${key ?? index}:${window.id}`,
      label: window.label,
      ...(entries.length > 1 ? { groupId: String(index) } : {}),
      value: window.remainingFraction,
      resetsAt: window.resetsAt ?? undefined,
    })));
    const groups = entries.map(({ account, error }, index) => ({
      id: String(index), label: `账号 ${index + 1}`,
      detail: error ?? account?.error ?? account?.balance ?? (!account?.windows.length ? '额度暂不可用' : undefined),
    }));
    return { template: 'gauge', title: modelId ?? entries[0]?.account?.name ?? accountId, data: {
      items,
      groups: groups.length > 1 ? groups : undefined,
      note: [modelId ? '账号共享额度' : undefined, groups.length === 1 ? groups[0].detail : undefined].filter(Boolean).join('；'),
    } };
  },
  async collect({ signal }) {
    const { accounts, usage } = await readMagpie(signal);
    return magpieManifest(accounts, usage);
  },
  tilePriority({ id, content }) {
    if (id === `magpie:quota:${codexId}`) return -40;
    const account = id.replace(/^magpie:quota:/, '');
    if (isMiniMax(account) || isKimi(account)) return 10;
    if (content.block === 'cluster' && content.items.length === 4) return -20;
    if (content.block === 'value' || content.block === 'cluster') return 20;
    if (content.block === 'chart') return 30;
    return 0;
  },
});
