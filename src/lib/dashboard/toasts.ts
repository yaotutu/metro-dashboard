import type { ToastEvent } from '../../components/metro/types';
import { EXHAUSTED_THRESHOLD, LOW_THRESHOLD, type TileSpec } from '../protocol/manifest';

export { LOW_THRESHOLD, EXHAUSTED_THRESHOLD };
export type { ToastEvent };

type MeterSnapshot = { tile: TileSpec; label: string; value: number; lowAt: number };

function meterItems(tiles: readonly TileSpec[]): Map<string, MeterSnapshot> {
  const map = new Map<string, MeterSnapshot>();
  for (const tile of tiles) {
    if (tile.content.block !== 'meters') continue;
    for (const item of tile.content.items) {
      map.set(`${tile.id}#${item.id}`, {
        tile, label: item.label, value: item.value, lowAt: item.lowAt ?? LOW_THRESHOLD,
      });
    }
  }
  return map;
}

const percent = (fraction: number) => `${Math.round(fraction * 100)}%`;

/**
 * Compare two tile snapshots. Meter items crossing into low or exhausted raise a
 * toast — once per crossing, so steady states stay quiet. Works for every source:
 * thresholds come from the manifest protocol.
 */
export function diffToastEvents(previous: readonly TileSpec[], next: readonly TileSpec[]): ToastEvent[] {
  const before = meterItems(previous);
  const events: ToastEvent[] = [];
  for (const [key, snapshot] of meterItems(next)) {
    const prior = before.get(key);
    if (!prior) continue;
    const { tile, label, value, lowAt } = snapshot;
    const content = tile.content.block === 'meters' ? tile.content : null;
    if (!content) continue;
    const was = prior.value;
    if (was > EXHAUSTED_THRESHOLD && value <= EXHAUSTED_THRESHOLD) {
      events.push({ id: `exhausted:${key}`, icon: content.icon ?? 'gauge', title: content.title, text: `${label}已耗尽`, tileId: tile.id });
    } else if (was > lowAt && value <= lowAt) {
      events.push({ id: `low:${key}`, icon: content.icon ?? 'gauge', title: content.title, text: `${label}余量 ${percent(value)}，余量偏低`, tileId: tile.id });
    }
  }
  return events;
}
