import type { CollectionPlugin } from '../../src/lib/protocol/collection-plugin';
import { loadPushRecord, readPushSlots, recordIsFresh } from '../../src/lib/server/push-tiles';

/**
 * Serves the tiles written through POST /api/push/<id>. Slots are defined in
 * push-tiles.json; each slot's latest validated push is kept in push-state.json.
 * The short cache and refresh keep pushes on the wall within about ten seconds.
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
} satisfies CollectionPlugin;
