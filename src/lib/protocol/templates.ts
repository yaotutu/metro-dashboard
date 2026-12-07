import { crossTracks } from '../../components/metro/tile-sizing';
import { isSameSpan, tileIcons, tileSizes, tileTones, type MetroSizeOption, type TileIcon, type TileTone } from '../../components/metro/types';
import { MANIFEST_VERSION, MAX_TILES, parseMetersBlock, parsePhotoBlock, parseTileNotification, sanitizeRefreshMs, type ContentBlock, type MetroManifest, type TileNotification, type TileSpan } from './manifest';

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

/** Every shape within the four-track grid, plus six-track shapes along the scrolling axis. */
const templateSizes = Array.from({ length: crossTracks }, (_, row) =>
  Array.from({ length: crossTracks }, (_, column) => ({ columns: column + 1, rows: row + 1 })),
).flat().concat({ columns: 6, rows: 2 }, tileSizes.xl, { columns: 2, rows: 6 }, { columns: 4, rows: 6 });

const templateOptions: readonly MetroSizeOption[] = templateSizes.map((span) => ({
  id: `${span.columns}x${span.rows}`,
  label: `${span.columns}×${span.rows}`,
  span,
}));

/** Preserve a producer or dashboard default that uses a custom span. */
export function withDefaultSize(options: readonly MetroSizeOption[], span: TileSpan): MetroSizeOption[] {
  if (options.some((option) => isSameSpan(option.span, span))) return [...options];
  const id = options.some((option) => option.id === 'default') ? 'configured-default' : 'default';
  return [...options, { id, label: '默认', span }];
}

export function templateSizeOptions(span: TileSpan): MetroSizeOption[] {
  return withDefaultSize(templateOptions, span);
}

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
    defaultSize: 'square',
    data: '{ items: [{ id, label, value(0..1), lowAt?, resetsAt? }], balance? }',
  },
  {
    id: 'stat', block: 'value', name: '大数值卡',
    fits: '一个关键数字：今日调用、在线设备、CPU 温度、本月开销',
    motion: 'Flip 翻面——提供 flip 时两面轮播（如 实时值 / 峰值）',
    defaultSize: 'square',
    data: '{ value, unit?, label?, flip?: { value, label? } }',
  },
  {
    id: 'stats', block: 'cluster', name: '数值组卡',
    fits: '几个并列的小数字：费用、tokens 明细、CPU/内存/网络',
    motion: 'Iconic——一组静态小砖，各自带图标',
    defaultSize: 'square',
    data: '{ items: [{ title, value, unit? }] }',
  },
  {
    id: 'chart', block: 'chart', name: '趋势卡',
    fits: '时间序列：每日调用量、温度曲线、销售额走势',
    motion: '小砖显示最新值，中砖及以上轮播最新值/区间峰值，可展开完整图表与数据表',
    defaultSize: 'wide',
    data: '{ points: [{ id?, label, value }], unit?, valueLabel? }',
  },
  {
    id: 'note', block: 'text', name: '消息卡',
    fits: '一段文字：公告、值班表、状态说明',
    motion: '静态',
    defaultSize: 'square',
    data: '{ text }',
  },
  {
    id: 'photo', block: 'photo', name: '照片卡',
    fits: '一张图片或有序照片集：相册精选、景色、静态监控快照',
    motion: 'Cycle 照片轮播——多格磁贴移动取景后换图，1×1 用静态封面',
    defaultSize: 'square',
    data: '{ images: [{ src, alt? }], cover?: { src, alt? } }',
  },
] as const satisfies readonly { id: TileTemplateId; block: ContentBlock['block']; name: string; fits: string; motion: string; defaultSize: keyof typeof tileSizes; data: string }[];

export type TileTemplate = (typeof tileTemplateCatalog)[number];

const TEMPLATES: readonly TileTemplate[] = tileTemplateCatalog;
const ICONS = new Set<string>(tileIcons);

const isString = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const parseIcon = (v: unknown): TileIcon | undefined => (typeof v === 'string' && ICONS.has(v) ? v as TileIcon : undefined);

/** The chart template's "wide" is the extra-wide 6×2 band, like the trend tile it renders. */
const spanFor = (template: TileTemplate, size: keyof typeof tileSizes): TileSpan =>
  template.id === 'chart' && size === 'wide' ? { columns: 6, rows: 2 } : tileSizes[size];

type AppTile = { id: string; template: TileTemplateId; title?: string; icon?: TileIcon; data: Record<string, unknown>; notification?: TileNotification };

export type AppPayload = { refreshMs?: number; tiles: readonly AppTile[] };

/** Validate one untrusted app tile record. */
function parseAppTile(v: unknown): AppTile | null {
  if (typeof v !== 'object' || v === null) return null;
  const { id, template, title, data, icon, notification } = v as Record<string, unknown>;
  if (!isString(id) || !isString(template) || !TEMPLATES.some(({ id: known }) => known === template)) return null;
  if (typeof data !== 'object' || data === null) return null;
  const parsedIcon = parseIcon(icon);
  const parsedNotification = parseTileNotification(notification);
  return {
    id, template: template as TileTemplateId, data: data as Record<string, unknown>,
    ...(isString(title) ? { title } : {}),
    ...(parsedIcon ? { icon: parsedIcon } : {}),
    ...(parsedNotification ? { notification: parsedNotification } : {}),
  };
}

/** Build the content block for a validated tile; null drops it. */
function contentFor(tile: AppTile, policy: AppPolicy): ContentBlock | null {
  const d = tile.data;
  const fallbackTitle = tile.title ?? policy.name;
  switch (tile.template) {
    case 'gauge':
      return parseMetersBlock({
        title: fallbackTitle ?? '未命名', source: policy.name ?? '应用',
        items: d.items, groups: d.groups, balance: d.balance, note: d.note, icon: tile.icon ?? 'gauge',
      }, true);
    case 'stat': {
      if (!isString(d.value)) return null;
      let flip: { value: string; label?: string } | undefined;
      if (typeof d.flip === 'object' && d.flip !== null && isString((d.flip as Record<string, unknown>).value)) {
        const label = (d.flip as Record<string, unknown>).label;
        flip = { value: (d.flip as Record<string, unknown>).value as string, ...(isString(label) ? { label } : {}) };
      }
      return {
        block: 'value', value: d.value,
        ...(isString(d.unit) ? { unit: d.unit } : {}),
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
    const defaultSize = tile.template === 'gauge' && content.block === 'meters' && content.items.length > 2
      ? 'wide'
      : template.defaultSize;
    const span = spanFor(template, policy.size ?? defaultSize);
    return [{
      id: tile.id,
      span,
      tone: policy.tone ?? tileTones[index % tileTones.length],
      sizeOptions: templateSizeOptions(span),
      ...(tile.notification ? { notification: tile.notification } : {}),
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
