import { appPayloadToManifest } from '../../src/lib/protocol/templates';
import { readFile } from 'node:fs/promises';
import { asSingleTileContent, defineCollectionPlugin } from '../../src/lib/protocol/collection-plugin';
import type { AppPayload } from '../../src/lib/protocol/templates';

export default defineCollectionPlugin({
  metadata: {
    supportedSizes: [{ columns: 1, rows: 1 }, { columns: 2, rows: 2 }, { columns: 4, rows: 2 }, { columns: 2, rows: 4 }],
    id: 'photos', title: 'Photos', description: 'Show the bundled example photo collection.', kind: 'builtin',
  },
  cacheMs: 5_000,
  async collectTile(context): Promise<import('../../src/lib/protocol/collection-plugin').PluginTileContent> {
    const tile = appPayloadToManifest(await this.collect(context))?.tiles[0];
    if (!tile) return { content: { block: 'text', title: 'photos', text: '暂时没有此项内容' } };
    return { content: asSingleTileContent(tile.content), notification: tile.notification };
  },
  async collect({ signal }) {
    const contents = await readFile('public/examples/photo-app.json', { encoding: 'utf8', signal });
    return JSON.parse(contents) as AppPayload;
  },
});
