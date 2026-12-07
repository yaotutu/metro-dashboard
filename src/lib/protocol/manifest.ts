/**
 * The Metro manifest protocol (v1): what a server pushes to render a wall of tiles.
 *
 * A manifest is pure data — tiles with size, hue, icon and one content block each.
 * The client owns rendering; the server owns what to show. A source may serve the
 * manifest as JSON, or as an ES module whose default export (or default-exported
 * function) returns the same shape — handy when the server wants code to compute it.
 *
 * Everything crossing this boundary is untrusted: use parseManifest(), which keeps
 * only well-formed tiles so one malformed entry can never break the wall.
 */
import { parseTileDimensions, tileIcons, tileSizes, tileTones, type TileDimensions, type MetroPhotoImage, type TileIcon, type TileSpan, type TileTone } from '../../components/metro/types';

export type { TileIcon, TileSpan, TileTone };

export const MANIFEST_VERSION = 1;
export const MAX_SOURCES = 16;
export const DEFAULT_REFRESH_MS = 60_000;
export const MIN_REFRESH_MS = 5_000;

/** Defaults for meters blocks and the generic low-quota toasts. */
export const LOW_THRESHOLD = 0.25;
export const EXHAUSTED_THRESHOLD = 0.02;
/** A hostile or buggy source should not be able to flood the wall. */
export const MAX_TILES = 60;

export type TileSizeId = keyof typeof tileSizes;

/** One face of a value block. */
export type ValueFace = { value: string; label?: string; unit?: string; icon?: TileIcon };

/** One node on the left of a routing stage: the agent that sent a request. */
export type RoutingAgent = { id: string; name: string };
/** One node on the right of a routing stage: the model that answered. */
export type RoutingTarget = { id: string; name: string; provider: string };
/** One routed request: the hop a bird flies when it happens. */
export type RoutingHop = {
  id: string;
  /** Monotonic counter from the source; lets the client spot new hops. */
  seq?: number;
  agent: string;
  target: string;
  status: number;
  ms: number;
  at: string;
};

export type ContentBlock =
  | { block: 'value'; value: string; label?: string; unit?: string; icon?: TileIcon; flip?: ValueFace; caption?: string; variant?: 'iconic' | 'headline' }
  | { block: 'meters'; title: string; source: string; icon?: TileIcon; balance?: string;
      /** 读不到额度时写清原因（例如账号已停用），磁砖别凭空消失。 */
      note?: string;
      groups?: { id: string; label: string; detail?: string }[];
      items: { id: string; label: string; value: number; lowAt?: number; resetsAt?: string; groupId?: string }[] }
  | { block: 'cluster'; label: string; columns?: number; compactColumns?: number;
      items: { id: string; title: string; value: string; unit?: string; icon?: TileIcon; tone?: TileTone }[] }
  | { block: 'chart'; title: string; source: string; unit?: string; valueLabel?: string; latestSuffix?: string;
      points: { id: string; label: string; value: number }[] }
  | { block: 'text'; title: string; text: string; source?: string; icon?: TileIcon }
  | { block: 'clock'; title: string; timeZone: string }
  | { block: 'routing'; title: string; source: string;
      agents: RoutingAgent[]; targets: RoutingTarget[]; hops: RoutingHop[];
      totals?: { requests: number; errors: number; rerouted: number } }
  | { block: 'photo'; title: string; images: MetroPhotoImage[]; cover?: MetroPhotoImage };

export type TileSizeOption = { id: string; label: string; span: TileSpan };

export type TileNotification = {
  /** Stable across reads. Use a new id for each occurrence. */
  id: string;
  kind: 'info' | 'warning' | 'critical' | 'recovered';
  title: string;
  text?: string;
};

/** One tile in a manifest: identity, size, hue, and the content block to render. */
export type TileSpec = {
  /** Unique within the manifest; the client prefixes it with the source id. */
  id: string;
  span: TileSpan;
  tone?: TileTone;
  /** Sizes the resize picker may offer; omit for tiles that cannot resize. */
  sizeOptions?: TileSizeOption[];
  supportedSizes?: readonly TileDimensions[];
  notification?: TileNotification;
  content: ContentBlock;
};

export type MetroManifest = {
  version: typeof MANIFEST_VERSION;
  /** Screen name for assistive tech when this source is shown alone. */
  title?: string;
  /** How often the client should re-read this manifest, in ms (default 60s). */
  refreshMs?: number;
  tiles: TileSpec[];
};

/** A feed can return the last available payload even after a refresh fails. */
export type FeedSnapshot<T = unknown> = {
  fetchedAt: string;
  degraded: boolean;
  payload: T;
};

// ── parsing ──────────────────────────────────────────────────────────────────

const TONES = new Set<string>(tileTones);
const ICONS = new Set<string>(tileIcons);
const SIZE_IDS = new Set<string>(Object.keys(tileSizes));

const isString = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Accept a producer-declared refresh cadence between 5 seconds and 1 hour. */
export function sanitizeRefreshMs(v: unknown): number | undefined {
  return isFiniteNumber(v) && v >= MIN_REFRESH_MS && v <= 3_600_000 ? v : undefined;
}

export function parseSpan(v: unknown): TileSpan | null {
  if (typeof v === 'string' && SIZE_IDS.has(v)) return tileSizes[v as TileSizeId];
  if (typeof v !== 'object' || v === null) return null;
  const dims = (o: unknown) => {
    if (typeof o !== 'object' || o === null) return null;
    const { columns, rows } = o as Record<string, unknown>;
    return parseTileDimensions(columns, rows);
  };
  const base = dims(v);
  if (!base) return null;
  const compact = dims((v as Record<string, unknown>).compact);
  return compact ? { ...base, compact } : base;
}

export function parseTileNotification(raw: unknown): TileNotification | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const { id, kind, title, text } = raw as Record<string, unknown>;
  if (!isString(id) || !id.trim() || !isString(title) || !title.trim()) return undefined;
  if (kind !== 'info' && kind !== 'warning' && kind !== 'critical' && kind !== 'recovered') return undefined;
  if (text !== undefined && typeof text !== 'string') return undefined;
  return { id, kind, title, ...(isString(text) ? { text } : {}) };
}

const parseIcon = (v: unknown): TileIcon | undefined => (typeof v === 'string' && ICONS.has(v) ? v as TileIcon : undefined);
const parseTone = (v: unknown): TileTone | undefined => (typeof v === 'string' && TONES.has(v) ? v as TileTone : undefined);

function parseFace(v: unknown): ValueFace | null {
  if (typeof v !== 'object' || v === null) return null;
  const { value, label, unit } = v as Record<string, unknown>;
  if (!isString(value)) return null;
  return { value, ...(isString(label) ? { label } : {}), ...(isString(unit) ? { unit } : {}), ...iconField(v as Record<string, unknown>) };
}
function iconField(v: Record<string, unknown>) {
  const icon = parseIcon(v.icon);
  return icon ? { icon } : {};
}

export function parseSupportedSizes(value: unknown): TileDimensions[] | null {
  if (!Array.isArray(value) || !value.length) return null;
  const sizes = new Map<string, TileDimensions>();
  for (const item of value) {
    if (!item || typeof item !== 'object') return null;
    const size = parseTileDimensions(item.columns, item.rows);
    if (!size) return null;
    const key = `${size.columns}×${size.rows}`;
    if (sizes.has(key)) return null;
    sizes.set(key, size);
  }
  return [...sizes.values()];
}

function parseSizeOptions(v: unknown): TileSizeOption[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const options = v.flatMap((raw): TileSizeOption[] => {
    if (typeof raw !== 'object' || raw === null) return [];
    const { id, label, span } = raw as Record<string, unknown>;
    const parsed = parseSpan(span);
    return isString(id) && isString(label) && parsed ? [{ id, label, span: parsed }] : [];
  });
  return options.length ? options : undefined;
}

function parsePhotoImage(v: unknown): MetroPhotoImage | null {
  if (typeof v !== 'object' || v === null) return null;
  const { src, alt } = v as Record<string, unknown>;
  if (!isString(src) || !src.startsWith('/photos/') || src.length > 2048 || /[\s\\]|%(?:00|2f|5c)/i.test(src)) return null;
  const url = new URL(src, 'http://player.invalid');
  if (!url.pathname.startsWith('/photos/') || !/\.(?:avif|jpe?g|png|webp)$/i.test(url.pathname)) return null;
  return { src: url.pathname + url.search, ...(isString(alt) ? { alt } : {}) };
}

/** Both source modes must resolve photos to the player's static image namespace. */
export function parsePhotoBlock(title: unknown, images: unknown, cover: unknown): Extract<ContentBlock, { block: 'photo' }> | null {
  if (!isString(title) || !Array.isArray(images)) return null;
  const photos = new Map<string, MetroPhotoImage>();
  for (const raw of images) {
    const photo = parsePhotoImage(raw);
    if (photo && !photos.has(photo.src)) photos.set(photo.src, photo);
    if (photos.size === 9) break;
  }
  if (!photos.size) return null;
  const smallCover = parsePhotoImage(cover);
  return { block: 'photo', title, images: [...photos.values()], ...(smallCover ? { cover: smallCover } : {}) };
}

/** Normalize meter data for both app payloads and full manifests. */
export function parseMetersBlock(raw: Record<string, unknown>, labelAsId = false): Extract<ContentBlock, { block: 'meters' }> | null {
  const { title, source, items, balance } = raw;
  if (!isString(title) || !isString(source)) return null;
  const readings = (Array.isArray(items) ? items : []).flatMap((entry): Extract<ContentBlock, { block: 'meters' }>['items'] => {
    if (typeof entry !== 'object' || entry === null) return [];
    const { id, label, value, lowAt, resetsAt, groupId } = entry as Record<string, unknown>;
    const itemId = isString(id) ? id : labelAsId ? label : undefined;
    if (!isString(itemId) || !isString(label) || !isFiniteNumber(value)) return [];
    return [{
      id: itemId, label, value: Math.max(0, Math.min(1, value)),
      ...(isFiniteNumber(lowAt) ? { lowAt } : {}),
      ...(isString(resetsAt) ? { resetsAt } : {}),
      ...(isString(groupId) ? { groupId } : {}),
    }];
  });
  const amount = typeof balance === 'string' ? balance.trim() : '';
  const reason = typeof raw.note === 'string' ? raw.note.trim() : '';
  const groups = (Array.isArray(raw.groups) ? raw.groups.slice(0, 60) : []).flatMap(g => {
    if (!g || typeof g !== 'object' || !isString(g.id) || !isString(g.label)) return [];
    return [{ id: g.id, label: g.label, ...(isString(g.detail) ? { detail: g.detail } : {}) }];
  });
  if (!readings.length && !amount && !reason) return null;
  return {
    block: 'meters', title, source, items: readings, ...(groups.length ? { groups } : {}), ...iconField(raw),
    ...(amount ? { balance: amount } : {}), ...(reason ? { note: reason } : {}),
  };
}

/** A routing stage keeps a handful of nodes on each side and a short tail of hops. */
const MAX_ROUTING_NODES = 8;
const MAX_ROUTING_HOPS = 120;

/**
 * Normalize a routing stage: agents on the left, models on the right, and the
 * requests that linked them. Hops that point at an unknown node are dropped.
 */
export function parseRoutingBlock(raw: Record<string, unknown>): Extract<ContentBlock, { block: 'routing' }> | null {
  const { title, source } = raw;
  if (!isString(title) || !isString(source)) return null;
  const agents = (Array.isArray(raw.agents) ? raw.agents : []).flatMap((entry): RoutingAgent[] => {
    if (typeof entry !== 'object' || entry === null) return [];
    const { id, name } = entry as Record<string, unknown>;
    return isString(id) && isString(name) ? [{ id, name }] : [];
  }).slice(0, MAX_ROUTING_NODES);
  const targets = (Array.isArray(raw.targets) ? raw.targets : []).flatMap((entry): RoutingTarget[] => {
    if (typeof entry !== 'object' || entry === null) return [];
    const { id, name, provider } = entry as Record<string, unknown>;
    return isString(id) && isString(name) ? [{ id, name, provider: isString(provider) ? provider : '' }] : [];
  }).slice(0, MAX_ROUTING_NODES);
  if (!agents.length || !targets.length) return null;
  const agentIds = new Set(agents.map(({ id }) => id));
  const targetIds = new Set(targets.map(({ id }) => id));
  const hops = (Array.isArray(raw.hops) ? raw.hops : []).flatMap((entry): RoutingHop[] => {
    if (typeof entry !== 'object' || entry === null) return [];
    const { id, seq, agent, target, status, ms, at } = entry as Record<string, unknown>;
    if (!isString(id) || !isString(agent) || !isString(target)) return [];
    if (!agentIds.has(agent) || !targetIds.has(target)) return [];
    return [{
      id, agent, target,
      ...(isFiniteNumber(seq) ? { seq } : {}),
      status: isFiniteNumber(status) ? status : 0,
      ms: isFiniteNumber(ms) ? ms : 0,
      at: isString(at) ? at : '',
    }];
  }).slice(-MAX_ROUTING_HOPS);
  const totals = (() => {
    const raw2 = raw.totals;
    if (typeof raw2 !== 'object' || raw2 === null) return undefined;
    const { requests, errors, rerouted } = raw2 as Record<string, unknown>;
    if (!isFiniteNumber(requests) && !isFiniteNumber(errors) && !isFiniteNumber(rerouted)) return undefined;
    return {
      requests: isFiniteNumber(requests) ? requests : 0,
      errors: isFiniteNumber(errors) ? errors : 0,
      rerouted: isFiniteNumber(rerouted) ? rerouted : 0,
    };
  })();
  return {
    block: 'routing', title, source, agents, targets, hops,
    ...(totals ? { totals } : {}),
  };
}

export function parseClockBlock(raw: Record<string, unknown>): Extract<ContentBlock, { block: 'clock' }> | null {
  const { title, timeZone } = raw;
  if (!isString(title) || !title.trim() || !isString(timeZone) || !timeZone.trim()) return null;
  try {
    new Intl.DateTimeFormat('zh-CN', { timeZone });
    return { block: 'clock', title, timeZone };
  } catch {
    return null;
  }
}

function parseContent(v: unknown): ContentBlock | null {
  if (typeof v !== 'object' || v === null) return null;
  const w = v as Record<string, unknown>;
  switch (w.block) {
    case 'value': {
      const primary = parseFace(w);
      const flip = parseFace(w.flip);
      if (!primary) return null;
      return {
        block: 'value', ...primary,
        ...(flip ? { flip } : {}),
        ...(isString(w.caption) ? { caption: w.caption } : {}),
        ...(w.variant === 'iconic' || w.variant === 'headline' ? { variant: w.variant } : {}),
      };
    }
    case 'meters':
      return parseMetersBlock(w);
    case 'cluster': {
      if (!isString(w.label) || !Array.isArray(w.items)) return null;
      const items = w.items.flatMap((raw) => {
        if (typeof raw !== 'object' || raw === null) return [];
        const { id, title, value, unit } = raw as Record<string, unknown>;
        const icon = parseIcon((raw as Record<string, unknown>).icon);
        const tone = parseTone((raw as Record<string, unknown>).tone);
        if (!isString(id) || !isString(title) || !isString(value)) return [];
        return [{
          id, title, value,
          ...(isString(unit) ? { unit } : {}),
          ...(icon ? { icon } : {}),
          ...(tone ? { tone } : {}),
        }];
      });
      if (!items.length) return null;
      const columns = w.columns, compactColumns = w.compactColumns;
      return {
        block: 'cluster', label: w.label, items,
        ...(Number.isInteger(columns) ? { columns: columns as number } : {}),
        ...(Number.isInteger(compactColumns) ? { compactColumns: compactColumns as number } : {}),
      };
    }
    case 'chart': {
      if (!isString(w.title) || !isString(w.source) || !Array.isArray(w.points)) return null;
      const points = w.points.flatMap((raw) => {
        if (typeof raw !== 'object' || raw === null) return [];
        const { id, label, value } = raw as Record<string, unknown>;
        return isString(id) && isString(label) && isFiniteNumber(value) ? [{ id, label, value }] : [];
      });
      if (!points.length) return null;
      return {
        block: 'chart', title: w.title, source: w.source, points,
        ...(isString(w.unit) ? { unit: w.unit } : {}),
        ...(isString(w.valueLabel) ? { valueLabel: w.valueLabel } : {}),
        ...(isString(w.latestSuffix) ? { latestSuffix: w.latestSuffix } : {}),
      };
    }
    case 'photo':
      return parsePhotoBlock(w.title, w.images, w.cover);
    case 'clock':
      return parseClockBlock(w);
    case 'routing':
      return parseRoutingBlock(w);
    case 'text': {
      if (!isString(w.title) || !isString(w.text)) return null;
      return { block: 'text', title: w.title, text: w.text, ...(isString(w.source) ? { source: w.source } : {}), ...iconField(w) };
    }
    default:
      return null;
  }
}

/**
 * Validate an untrusted payload into a manifest. Returns null when the payload is
 * not a manifest at all; malformed tiles are dropped, never fatal.
 */
export function parseManifest(payload: unknown): MetroManifest | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const w = payload as Record<string, unknown>;
  if (w.version !== MANIFEST_VERSION || !Array.isArray(w.tiles)) return null;
  const tiles = w.tiles.flatMap((raw): TileSpec[] => {
    if (typeof raw !== 'object' || raw === null) return [];
    const { id, span, tone, sizeOptions, supportedSizes, content, notification } = raw as Record<string, unknown>;
    const parsedSpan = parseSpan(span);
    const parsedContent = parseContent(content);
    const parsedTone = parseTone(tone);
    const parsedOptions = parseSizeOptions(sizeOptions);
    const parsedNotification = parseTileNotification(notification);
    const supported = parseSupportedSizes(supportedSizes);
    if (!isString(id) || !parsedSpan || !parsedContent || (supportedSizes !== undefined && !supported)) return [];
    return [{
      id, span: parsedSpan, content: parsedContent,
      ...(parsedTone ? { tone: parsedTone } : {}),
      ...(parsedOptions ? { sizeOptions: parsedOptions } : {}),
      ...(supported ? { supportedSizes: supported } : {}),
      ...(parsedNotification ? { notification: parsedNotification } : {}),
    }];
  }).slice(0, MAX_TILES);
  const refreshMs = sanitizeRefreshMs(w.refreshMs);
  const manifest: MetroManifest = {
    version: MANIFEST_VERSION,
    tiles,
    ...(isString(w.title) ? { title: w.title } : {}),
    ...(refreshMs ? { refreshMs } : {}),
  };
  return manifest;
}

/**
 * Accept either a raw manifest (external JSON) or the {fetchedAt, degraded,
 * payload} envelope this project's feed route serves. Throws on a degraded
 * envelope so callers keep their last good tiles.
 */
export function unwrapManifestPayload(payload: unknown): MetroManifest {
  if (typeof payload === 'object' && payload !== null && 'payload' in payload && !('tiles' in payload)) {
    const envelope = payload as { degraded?: unknown; payload: unknown };
    const manifest = parseManifest(envelope.payload);
    if (!manifest) throw new Error('feed payload is not a manifest');
    if (envelope.degraded) throw new Error('feed data is stale');
    return manifest;
  }
  const manifest = parseManifest(payload);
  if (!manifest) throw new Error('not a manifest');
  return manifest;
}

// ── change detection ──────────────────────────────────────────────────────────

/**
 * Structural equality for protocol-shaped data (plain JSON — everything a
 * manifest can contain). Lets refresh loops drop payloads that did not change,
 * so a source that keeps re-sending identical data costs nothing.
 */
export function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, index) => sameJson(item, b[index]));
  }
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  return aKeys.every((key) => key in right && sameJson(left[key], right[key]));
}
