/**
 * Push tiles: server-side slots that external systems may write to.
 *
 * The dashboard only reserves an ID + credential per slot; the pusher owns the
 * tile's appearance (template/span/tone/title/data), with the slot's own
 * appearance fields acting as defaults. Resolution and validation happen at
 * write time; the persisted record is a fully resolved TileSpec that the push
 * plugin re-serves through the normal manifest pipeline.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import { readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { tileIcons, tileTones, type TileIcon, type TileSpan, type TileTone } from '../../components/metro/types';
import { parseSpan, parseTileNotification, type TileSpec } from '../protocol/manifest';
import { appPayloadToManifest, tileTemplateCatalog, withDefaultSize, type TileTemplateId } from '../protocol/templates';

export type PushAppearance = {
  template?: TileTemplateId;
  title?: string;
  icon?: TileIcon;
  span?: TileSpan;
  tone?: TileTone;
};

export type PushTileSlot = PushAppearance & {
  id: string;
  /** Shared secret in plaintext (dev convenience); prefer tokenEnv. */
  token?: string;
  /** Name of a process env var holding the shared secret. */
  tokenEnv?: string;
  /** Hide the tile once no push arrived for this long. */
  staleAfterMs?: number;
};

export type PushRecord = { tile: TileSpec; updatedAt: string };

export class PushError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

const SLOT_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;
const TEMPLATES = new Set<string>(tileTemplateCatalog.map(({ id }) => id));
const TONES = new Set<string>(tileTones);
const ICONS = new Set<string>(tileIcons);
const MAX_STALE_MS = 86_400_000;
const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

const slotsFile = () => resolve(process.env.PUSH_TILES_CONFIG ?? 'push-tiles.json');
const stateFile = () => resolve(process.env.PUSH_STATE_FILE ?? 'push-state.json');

/** The file the pushed tiles land in — the wall watches it for changes. */
export function pushStateFile(): string {
  return stateFile();
}

function appearanceFrom(raw: Record<string, unknown>): PushAppearance {
  const appearance: PushAppearance = {};
  if (nonEmpty(raw.template) && TEMPLATES.has(raw.template)) appearance.template = raw.template as TileTemplateId;
  if (nonEmpty(raw.title)) appearance.title = raw.title;
  if (nonEmpty(raw.icon) && ICONS.has(raw.icon)) appearance.icon = raw.icon as TileIcon;
  const span = parseSpan(raw.span);
  if (span) appearance.span = span;
  if (nonEmpty(raw.tone) && TONES.has(raw.tone)) appearance.tone = raw.tone as TileTone;
  return appearance;
}

function parseSlot(raw: unknown): PushTileSlot | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const w = raw as Record<string, unknown>;
  if (!nonEmpty(w.id) || !SLOT_ID.test(w.id)) return null;
  if (w.token !== undefined && !nonEmpty(w.token)) return null;
  if (w.tokenEnv !== undefined && !nonEmpty(w.tokenEnv)) return null;
  const stale = w.staleAfterMs;
  return {
    id: w.id,
    ...(nonEmpty(w.token) ? { token: w.token } : {}),
    ...(nonEmpty(w.tokenEnv) ? { tokenEnv: w.tokenEnv } : {}),
    ...(typeof stale === 'number' && Number.isFinite(stale) && stale > 0
      ? { staleAfterMs: Math.min(stale, MAX_STALE_MS) } : {}),
    ...appearanceFrom(w),
  };
}

let slotsCache: { file: string; mtimeMs: number; slots: PushTileSlot[] } | null = null;

/** Slot definitions from push-tiles.json; re-reads on mtime, keeps the last good file on error. */
export function readPushSlots(): PushTileSlot[] {
  const file = slotsFile();
  try {
    const mtimeMs = statSync(file).mtimeMs;
    if (slotsCache?.file === file && slotsCache.mtimeMs === mtimeMs) return slotsCache.slots;
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
    const list = typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>).tiles : null;
    const seen = new Set<string>();
    const slots = (Array.isArray(list) ? list : []).flatMap((raw): PushTileSlot[] => {
      const slot = parseSlot(raw);
      if (!slot || seen.has(slot.id)) return [];
      seen.add(slot.id);
      return [slot];
    }).slice(0, 100);
    slotsCache = { file, mtimeMs, slots };
    return slots;
  } catch {
    return slotsCache?.file === file ? slotsCache.slots : [];
  }
}

export function findPushSlot(id: string): PushTileSlot | undefined {
  return readPushSlots().find((slot) => slot.id === id);
}

function secretFor(slot: PushTileSlot): string | undefined {
  return (slot.tokenEnv ? process.env[slot.tokenEnv] : undefined) ?? slot.token;
}

/** Constant-time bearer check; a slot without a configured secret never verifies. */
export function verifyPushToken(slot: PushTileSlot, token: string | null): boolean {
  const expected = secretFor(slot);
  if (!expected || !token) return false;
  const given = createHash('sha256').update(token).digest();
  const wanted = createHash('sha256').update(expected).digest();
  return timingSafeEqual(given, wanted);
}

/**
 * Merge the pusher's appearance over the slot defaults and resolve a full tile.
 * Throws PushError(400) with a concrete reason when the result cannot render.
 */
export function resolvePushedTile(slot: PushTileSlot, body: unknown): TileSpec {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new PushError(400, '请求体必须是 JSON 对象');
  }
  const w = body as Record<string, unknown>;
  // Provided-but-invalid appearance values are loud here; slot defaults stay silent at parse time.
  if (w.template !== undefined && !TEMPLATES.has(String(w.template))) {
    throw new PushError(400, `未知模板 ${JSON.stringify(w.template)}，可选：${[...TEMPLATES].join('/')}`);
  }
  if (w.tone !== undefined && !(nonEmpty(w.tone) && TONES.has(w.tone))) {
    throw new PushError(400, `未知色相 ${JSON.stringify(w.tone)}，可选：${[...TONES].join('/')}`);
  }
  if (w.icon !== undefined && !(nonEmpty(w.icon) && ICONS.has(w.icon))) {
    throw new PushError(400, `未知图标 ${JSON.stringify(w.icon)}`);
  }
  if (w.span !== undefined && !parseSpan(w.span)) {
    throw new PushError(400, 'span 不合法：使用 small/square/wide/tall/large/xl 或 { "columns": 1-12, "rows": 1-12 }');
  }
  const appearance = { ...appearanceFrom(slot), ...appearanceFrom(w) };
  if (!appearance.template) {
    throw new PushError(400, `缺少 template：推送体或磁砖默认配置里至少指定一个（${[...TEMPLATES].join('/')}）`);
  }
  const notification = parseTileNotification(w.notification);
  if (w.notification !== undefined && !notification) {
    throw new PushError(400, 'notification 必须包含 id、kind 和 title，可选 text');
  }
  const data = typeof w.data === 'object' && w.data !== null ? w.data : {};
  const manifest = appPayloadToManifest({
    tiles: [{
      id: slot.id, template: appearance.template,
      ...(appearance.title ? { title: appearance.title } : {}),
      ...(appearance.icon ? { icon: appearance.icon } : {}),
      data: data as Record<string, unknown>,
      ...(notification ? { notification } : {}),
    }],
  }, { name: appearance.title ?? slot.id });
  if (!manifest || manifest.tiles.length === 0) {
    throw new PushError(400, `data 不符合模板 ${appearance.template} 的契约，磁贴未更新`);
  }
  const tile = manifest.tiles[0];
  if (appearance.span) {
    tile.span = appearance.span;
    if (tile.sizeOptions) tile.sizeOptions = withDefaultSize(tile.sizeOptions, appearance.span);
  }
  if (appearance.tone) tile.tone = appearance.tone;
  return tile;
}

export function loadPushRecord(id: string): PushRecord | null {
  try {
    const parsed: unknown = JSON.parse(readFileSync(stateFile(), 'utf8'));
    if (typeof parsed !== 'object' || parsed === null) return null;
    const record = (parsed as Record<string, unknown>).tiles;
    if (typeof record !== 'object' || record === null) return null;
    const entry = (record as Record<string, unknown>)[id];
    if (typeof entry !== 'object' || entry === null) return null;
    const { tile, updatedAt } = entry as Partial<PushRecord>;
    return tile && typeof updatedAt === 'string' ? { tile, updatedAt } : null;
  } catch {
    return null;
  }
}

/** Write the resolved tile durably (atomic replace), so a restart keeps the last push. */
export function savePushedTile(id: string, tile: TileSpec): string {
  const records: Record<string, PushRecord> = {};
  for (const slot of readPushSlots()) {
    const record = loadPushRecord(slot.id);
    if (record) records[slot.id] = record;
  }
  const updatedAt = new Date().toISOString();
  records[id] = { tile, updatedAt };
  const file = stateFile();
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify({ tiles: records }, null, 2));
  renameSync(tmp, file);
  return updatedAt;
}

export function recordIsFresh(slot: PushTileSlot, record: PushRecord, now = Date.now()): boolean {
  return !slot.staleAfterMs || now - Date.parse(record.updatedAt) <= slot.staleAfterMs;
}
