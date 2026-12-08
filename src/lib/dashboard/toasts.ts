import type { ToastEvent } from '../../components/metro/types';
import { EXHAUSTED_THRESHOLD, LOW_THRESHOLD, type TileSpec } from '@metro-dashboard/plugin-sdk';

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
const notificationLabels = { info: '更新', warning: '注意', critical: '严重', recovered: '已恢复' };

/** Compare tile snapshots for explicit notification IDs and meter threshold crossings. */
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
  let previousIds: Map<string, string | undefined> | undefined;
  for (const { id, notification } of next) {
    if (!notification) continue;
    previousIds ??= new Map(previous.map((tile) => [tile.id, tile.notification?.id]));
    if (!previousIds.has(id) || previousIds.get(id) === notification.id) continue;
    const { kind, title, text } = notification;
    const severity = kind === 'warning' || kind === 'critical' ? kind : undefined;
    events.push({
      id: `notification:${id}:${notification.id}`,
      icon: severity ? 'alert' : 'info',
      title,
      text: text ? `${notificationLabels[kind]} · ${text}` : notificationLabels[kind],
      ...(severity ? { severity } : {}),
      passive: true,
    });
  }
  return events;
}
