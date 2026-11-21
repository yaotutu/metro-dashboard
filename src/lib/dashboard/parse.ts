import { tileIcons, tileTones } from '../../components/metro/types';
import type { DashboardWidget, TileIcon } from './widgets';

const KINDS = new Set(['quota', 'metric', 'metric-group', 'trend', 'notice']);
const TONES = new Set<string>(tileTones);
const ICONS = new Set<string>(tileIcons);

const isString = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const parseIcon = (v: unknown, fallback: TileIcon): TileIcon => (typeof v === 'string' && ICONS.has(v) ? v as TileIcon : fallback);
const optionalIcon = (v: unknown): TileIcon | undefined => (typeof v === 'string' && ICONS.has(v) ? v as TileIcon : undefined);

function parseSpan(v: unknown): { columns: number; rows: number; compact?: { columns: number; rows: number } } | null {
  if (typeof v !== 'object' || v === null) return null;
  const { columns, rows, compact } = v as Record<string, unknown>;
  const dims = (c: unknown, r: unknown) => Number.isInteger(c) && Number.isInteger(r)
    && (c as number) >= 1 && (c as number) <= 12 && (r as number) >= 1 && (r as number) <= 12;
  if (!dims(columns, rows)) return null;
  if (compact === undefined) return { columns: columns as number, rows: rows as number };
  return dims((compact as Record<string, unknown>)?.columns, (compact as Record<string, unknown>)?.rows)
    ? { columns: columns as number, rows: rows as number, compact: { columns: (compact as Record<string, unknown>).columns as number, rows: (compact as Record<string, unknown>).rows as number } }
    : null;
}

function parseFace(v: unknown): { value: string; label?: string; unit?: string; icon?: string } | null {
  if (typeof v !== 'object' || v === null || !isString((v as Record<string, unknown>).value)) return null;
  return v as { value: string; label?: string; unit?: string; icon?: string };
}

/**
 * A feed's widgets are untrusted until shaped: keep only well-formed entries so one
 * malformed item can never break the wall. Every source funnels through this.
 */
export function parseFeedWidgets(payload: unknown): DashboardWidget[] {
  if (!Array.isArray(payload)) return [];
  const widgets: DashboardWidget[] = [];
  for (const raw of payload) {
    if (typeof raw !== 'object' || raw === null) continue;
    const w = raw as Record<string, unknown>;
    if (!isString(w.id) || !KINDS.has(w.kind as string)) continue;
    const span = parseSpan(w.span);
    if (!span) continue;
    const tone = TONES.has(w.tone as string) ? (w.tone as DashboardWidget['tone']) : undefined;

    switch (w.kind) {
      case 'quota': {
        if (!isString(w.title) || !isString(w.source) || !Array.isArray(w.windows)) continue;
        const windows = w.windows.flatMap((item) => {
          if (typeof item !== 'object' || item === null) return [];
          const { id, label, remainingFraction, resetsAt } = item as Record<string, unknown>;
          if (!isString(id) || !isString(label) || !isFiniteNumber(remainingFraction)) return [];
          return [{ id, label, remainingFraction, ...(typeof resetsAt === 'string' ? { resetsAt } : {}) }];
        });
        if (!windows.length && !isString(w.balance)) continue;
        widgets.push({
          kind: 'quota', id: w.id, span, tone, title: w.title, source: w.source,
          icon: parseIcon(w.icon, 'gauge'), windows,
          ...(isString(w.balance) ? { balance: w.balance } : {}),
        } as DashboardWidget);
        break;
      }
      case 'metric': {
        const primary = parseFace(w.primary);
        const alternate = parseFace(w.alternate);
        if (!isString(w.title) || !primary) continue;
        widgets.push({
          kind: 'metric', id: w.id, span, tone, title: w.title, primary,
          ...(alternate ? { alternate } : {}),
        } as DashboardWidget);
        break;
      }
      case 'metric-group': {
        if (!isString(w.label) || !Array.isArray(w.items)) continue;
        const items = w.items.flatMap((item) => {
          if (typeof item !== 'object' || item === null) return [];
          const { id, title, primary } = item as Record<string, unknown>;
          const face = parseFace(primary);
          if (!isString(id) || !isString(title) || !face) return [];
          return [{ id, title, primary: face, ...(TONES.has((item as Record<string, unknown>).tone as string) ? { tone: (item as Record<string, unknown>).tone as DashboardWidget['tone'] } : {}) }];
        });
        if (!items.length) continue;
        widgets.push({ kind: 'metric-group', id: w.id, span, tone, label: w.label, items } as DashboardWidget);
        break;
      }
      case 'trend': {
        if (!isString(w.title) || !isString(w.source) || !isString(w.valueLabel) || !Array.isArray(w.points)) continue;
        const points = w.points.flatMap((item) => {
          if (typeof item !== 'object' || item === null) return [];
          const { id, label, value } = item as Record<string, unknown>;
          return isString(id) && isString(label) && isFiniteNumber(value) ? [{ id, label, value }] : [];
        });
        if (!points.length) continue;
        widgets.push({
          kind: 'trend', id: w.id, span, tone, title: w.title, source: w.source, valueLabel: w.valueLabel, points,
        } as DashboardWidget);
        break;
      }
      case 'notice': {
        if (!isString(w.title) || !isString(w.text)) continue;
        widgets.push({
          kind: 'notice', id: w.id, span, tone, title: w.title, text: w.text,
          icon: optionalIcon(w.icon),
        } as DashboardWidget);
        break;
      }
      default:
        break;
    }
  }
  return widgets;
}
