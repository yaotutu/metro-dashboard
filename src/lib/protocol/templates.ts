import { tileIcons, tileSizes, tileTones, type TileIcon, type TileTone } from '../../components/metro/types';
import { MANIFEST_VERSION, MAX_TILES, parsePhotoBlock, sanitizeRefreshMs, type ContentBlock, type MetroManifest, type TileSpan } from './manifest';

/**
 * The simplified producer contract: a business service states *what it has and
 * what it wants* — "I am a gauge, here are my values" — and the platform owns
 * everything visual (size, hue, size options, layout details). The full-manifest
 * lane stays available for platform-internal sources that want full control.
 */

/** Presentation policy the platform registers per app, in dashboard.config.json. */
export type AppPolicy = {
  /** Display name; tiles fall back to it for titles and source labels. */
  name?: string;
  /** Fixed hue for every tile of this app; omit for the wall rotation. */
  tone?: TileTone;
  /** Default size id; ignored when the template does not offer it. */
  size?: keyof typeof tileSizes;
};

/** Apply the same presentation rules to config entries and the public source list. */
export function parseAppPolicy({ name, tone, size }: Record<string, unknown>): AppPolicy {
  return {
    ...(typeof name === 'string' && name.trim() ? { name } : {}),
    ...(typeof tone === 'string' && (tileTones as readonly string[]).includes(tone) ? { tone: tone as TileTone } : {}),
    ...(typeof size === 'string' && Object.prototype.hasOwnProperty.call(tileSizes, size) ? { size: size as AppPolicy['size'] } : {}),
  };
}

/** Size picker labels, shared by the template resolver and the quota plugins. */
export const sizeLabels = { small: '小', square: '中', wide: '宽', tall: '高', large: '大', xl: '巨' } as const;

export type TileTemplateId = 'gauge' | 'stat' | 'stats' | 'chart' | 'note' | 'photo';

/**
 * The tile template catalog — the player's declared capabilities, and the single
 * source of truth for what a business can ask for. `.claude/skills/metro-tiles`
 * teaches it to humans and agents; a unit test keeps the two in sync.
 */
export const tileTemplateCatalog = [
  {
    id: 'gauge', block: 'meters', name: '量表卡',
    fits: '多项比例或余量（0..1）：额度窗口、存储分区、电池电量、配额消耗',
    motion: 'Flip 翻面——条目带 resetsAt 时自动翻到背面显示重置倒计时；余量跌破 lowAt 出角标并触发通知',
    sizes: ['square', 'wide', 'tall', 'large'] as const,
    data: '{ items: [{ id, label, value(0..1), lowAt?, resetsAt? }], balance? }',
  },
  {
    id: 'stat', block: 'value', name: '大数值卡',
    fits: '一个关键数字：今日调用、在线设备、CPU 温度、本月开销',
    motion: 'Flip 翻面——提供 flip 时两面轮播（如 实时值 / 峰值）',
    sizes: ['square', 'wide', 'tall', 'large'] as const,
    data: '{ value, unit?, label?, flip?: { value, label? } }',
  },
  {
    id: 'stats', block: 'cluster', name: '数值组卡',
    fits: '几个并列的小数字：费用、tokens 明细、CPU/内存/网络',
    motion: 'Iconic——一组静态小砖，各自带图标',
    sizes: ['square', 'wide'] as const,
    data: '{ items: [{ title, value, unit? }] }',
  },
  {
    id: 'chart', block: 'chart', name: '趋势卡',
    fits: '时间序列：每日调用量、温度曲线、销售额走势',
    motion: '数字轮播——简览滚动最新值/区间峰值，可展开完整坐标轴与数据表',
    sizes: ['wide', 'large', 'xl'] as const,
    data: '{ points: [{ id?, label, value }], unit?, valueLabel? }',
  },
  {
    id: 'note', block: 'text', name: '消息卡',
    fits: '一段文字：公告、值班表、状态说明',
    motion: '静态',
    sizes: ['square', 'wide'] as const,
    data: '{ text }',
  },
  {
    id: 'photo', block: 'photo', name: '照片卡',
    fits: '一张图片或有序照片集：相册精选、景色、静态监控快照',
    motion: 'Cycle 照片轮播——中砖和宽砖移动取景后换图，小砖用静态封面',
    sizes: ['square', 'small', 'wide'] as const,
    data: '{ images: [{ src, alt? }], cover?: { src, alt? } }',
  },
] as const satisfies readonly { id: TileTemplateId; block: ContentBlock['block']; name: string; fits: string; motion: string; sizes: readonly (keyof typeof tileSizes)[]; data: string }[];

export type TileTemplate = (typeof tileTemplateCatalog)[number];

const TEMPLATES: readonly TileTemplate[] = tileTemplateCatalog;
const ICONS = new Set<string>(tileIcons);

const isString = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const parseIcon = (v: unknown): TileIcon | undefined => (typeof v === 'string' && ICONS.has(v) ? v as TileIcon : undefined);

/** The chart template's "wide" is the extra-wide 6×2 band, like the trend tile it renders. */
const spanFor = (template: TileTemplate, size: string): TileSpan =>
  template.id === 'chart' && size === 'wide' ? { columns: 6, rows: 2 } : tileSizes[size as keyof typeof tileSizes] ?? tileSizes.square;

function sizeOptionsFor(template: TileTemplate) {
  return template.sizes.map((id) => ({ id, label: sizeLabels[id], span: spanFor(template, id) }));
}

type AppTile = { id: string; template: TileTemplateId; title?: string; icon?: TileIcon; data: Record<string, unknown> };

export type AppPayload = { refreshMs?: number; tiles: readonly AppTile[] };

/** Validate one untrusted app tile record. */
function parseAppTile(v: unknown): AppTile | null {
  if (typeof v !== 'object' || v === null) return null;
  const { id, template, title, data, icon } = v as Record<string, unknown>;
  if (!isString(id) || !isString(template) || !TEMPLATES.some(({ id: known }) => known === template)) return null;
  if (typeof data !== 'object' || data === null) return null;
  const parsedIcon = parseIcon(icon);
  return {
    id, template: template as TileTemplateId, data: data as Record<string, unknown>,
    ...(isString(title) ? { title } : {}),
    ...(parsedIcon ? { icon: parsedIcon } : {}),
  };
}

/** Build the content block for a validated tile; null drops it. */
function contentFor(tile: AppTile, policy: AppPolicy): ContentBlock | null {
  const d = tile.data;
  const fallbackTitle = tile.title ?? policy.name;
  switch (tile.template) {
    case 'gauge': {
      if (!Array.isArray(d.items)) return null;
      const items = d.items.flatMap((raw): { id: string; label: string; value: number; lowAt?: number; resetsAt?: string }[] => {
        if (typeof raw !== 'object' || raw === null) return [];
        const { id, label, value, lowAt, resetsAt } = raw as Record<string, unknown>;
        if (!isString(label) || !isFiniteNumber(value)) return [];
        return [{
          id: isString(id) ? id : label, label, value,
          ...(isFiniteNumber(lowAt) ? { lowAt } : {}),
          ...(isString(resetsAt) ? { resetsAt } : {}),
        }];
      });
      const balance = isString(d.balance) ? d.balance : undefined;
      if (!items.length && !balance) return null;
      return {
        block: 'meters', title: fallbackTitle ?? '未命名', source: policy.name ?? '应用', items,
        icon: tile.icon ?? 'gauge',
        ...(balance ? { balance } : {}),
      };
    }
    case 'stat': {
      if (!isString(d.value)) return null;
      let flip: { value: string; label?: string } | undefined;
      if (typeof d.flip === 'object' && d.flip !== null && isString((d.flip as Record<string, unknown>).value)) {
        const label = (d.flip as Record<string, unknown>).label;
        flip = { value: (d.flip as Record<string, unknown>).value as string, ...(isString(label) ? { label } : {}) };
      }
      return {
        block: 'value', value: d.value,
        ...(isString(d.label) ? { label: d.label } : {}),
        ...(fallbackTitle ? { caption: fallbackTitle } : {}),
        ...(flip ? { flip } : {}),
        ...(tile.icon ? { icon: tile.icon } : {}),
      };
    }
    case 'stats': {
      if (!Array.isArray(d.items)) return null;
      const items = d.items.flatMap((raw) => {
        if (typeof raw !== 'object' || raw === null) return [];
        const { title, value, unit } = raw as Record<string, unknown>;
        return isString(title) && isString(value) ? [{ id: title, title, value, ...(isString(unit) ? { unit } : {}) }] : [];
      });
      if (!items.length) return null;
      return { block: 'cluster', label: fallbackTitle ?? '统计', items };
    }
    case 'chart': {
      if (!Array.isArray(d.points)) return null;
      const points = d.points.flatMap((raw) => {
        if (typeof raw !== 'object' || raw === null) return [];
        const { id, label, value } = raw as Record<string, unknown>;
        return isString(label) && isFiniteNumber(value) ? [{ id: isString(id) ? id : label, label, value }] : [];
      });
      if (!points.length) return null;
      return {
        block: 'chart', title: fallbackTitle ?? '趋势', source: policy.name ?? '应用', points,
        ...(isString(d.unit) ? { unit: d.unit } : {}),
        ...(isString(d.valueLabel) ? { valueLabel: d.valueLabel } : {}),
      };
    }
    case 'photo':
      return parsePhotoBlock(fallbackTitle ?? '照片', d.images, d.cover);
    case 'note': {
      if (!isString(d.text)) return null;
      return {
        block: 'text', title: fallbackTitle ?? '通知', text: d.text,
        ...(isString(d.source) ? { source: d.source } : policy.name ? { source: policy.name } : {}),
        ...(tile.icon ? { icon: tile.icon } : {}),
      };
    }
  }
}

/**
 * Resolve an app payload — `{ refreshMs?, tiles: [{ id, template, title?, data }] }` —
 * into a full manifest using the catalog's defaults plus the app's registered
 * policy. Returns null when the payload is not an app tile list at all.
 */
export function appPayloadToManifest(payload: unknown, policy: AppPolicy = {}): MetroManifest | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const w = payload as Record<string, unknown>;
  if (!Array.isArray(w.tiles) || w.tiles.length === 0) return null;
  const tiles = w.tiles.flatMap((raw, index) => {
    const tile = parseAppTile(raw);
    if (!tile) return [];
    const template = TEMPLATES.find(({ id }) => id === tile.template)!;
    const content = contentFor(tile, policy);
    if (!content) return [];
    const policySize = policy.size && (template.sizes as readonly string[]).includes(policy.size) ? policy.size : undefined;
    const defaultSize = tile.template === 'gauge' && content.block === 'meters' && content.items.length > 2
      ? 'wide'
      : template.sizes[0];
    return [{
      id: tile.id,
      span: spanFor(template, policySize ?? defaultSize),
      tone: policy.tone ?? tileTones[index % tileTones.length],
      sizeOptions: sizeOptionsFor(template),
      content,
    }];
  }).slice(0, MAX_TILES);
  const refreshMs = sanitizeRefreshMs(w.refreshMs);
  return {
    version: MANIFEST_VERSION,
    tiles,
    ...(refreshMs ? { refreshMs } : {}),
  };
}
