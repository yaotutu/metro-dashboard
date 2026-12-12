import { statSync } from 'node:fs';
import { asSingleTileContent, defineCollectionPlugin } from '@metro-dashboard/plugin-sdk';
import { loadPushRecord, pushStateFile, readPushSlots, recordIsFresh } from '../push-tiles';

/** 盯着状态文件的间隔：一秒之内就能看出有人推了新磁砖。 */
const WATCH_MS = 500;

/**
 * Serves the tiles written through POST /api/push/<id>. Slots are defined in
 * push-tiles.json; each slot's latest validated push is kept in push-state.json.
 */
export default defineCollectionPlugin({
  metadata: {
    supportedSizes: [{ columns: 2, rows: 2 }, { columns: 4, rows: 2 }],
    id: 'push', title: '推送磁贴', description: 'Show tiles updated through the push API.', kind: 'builtin', config: { slot: { label: '推送槽位', description: '从服务端已登记的推送槽位中选择一项。', required: true, discoverable: true } }, environment: ['PUSH_TILES_CONFIG', 'PUSH_STATE_FILE'],
  },
  cacheMs: 5_000,
  async discoverChoices() {
    return readPushSlots().map(({ id, title }) => ({ value: id, label: title ? `${title} · ${id}` : id }));
  },
  async collectTile(context): Promise<import('@metro-dashboard/plugin-sdk').PluginTileContent> {
    const slot = readPushSlots().find(entry => entry.id === context.config?.slot);
    const record = slot && loadPushRecord(slot.id);
    const tile = slot && record && recordIsFresh(slot, record) ? record.tile : undefined;
    if (!tile) return { content: { block: 'text', title: 'push', text: '暂时没有此项内容' } };
    return { content: asSingleTileContent(tile.content), notification: tile.notification, refreshMs: 5000 };
  },
  async collect() {
    const tiles = readPushSlots().flatMap((slot) => {
      const record = loadPushRecord(slot.id);
      return record && recordIsFresh(slot, record) ? [record.tile] : [];
    });
    return { version: 1, refreshMs: 5_000, tiles };
  },
  /**
   * Push channel: the state file changes when someone pushes a tile. Tell the
   * wall right away — the poll below is only the floor.
   */
  subscribe(notify) {
    const stamp = () => {
      try {
        return statSync(pushStateFile()).mtimeMs;
      } catch {
        return 0;
      }
    };
    let last = stamp();
    const timer = setInterval(() => {
      const now = stamp();
      if (now === last) return;
      last = now;
      notify();
    }, WATCH_MS);
    return () => { clearInterval(timer); };
  },
});
