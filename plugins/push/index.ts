import { statSync } from 'node:fs';
import type { CollectionPlugin } from '../../src/lib/protocol/collection-plugin';
import { loadPushRecord, pushStateFile, readPushSlots, recordIsFresh } from '../../src/lib/server/push-tiles';

/** 盯着状态文件的间隔：一秒之内就能看出有人推了新磁砖。 */
const WATCH_MS = 500;

/**
 * Serves the tiles written through POST /api/push/<id>. Slots are defined in
 * push-tiles.json; each slot's latest validated push is kept in push-state.json.
 */
export default {
  cacheMs: 5_000,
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
} satisfies CollectionPlugin;
