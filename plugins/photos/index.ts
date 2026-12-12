import { appPayloadToManifest, asSingleTileContent, defineCollectionPlugin, type AppPayload } from '@metro-dashboard/plugin-sdk';
import { readFile } from 'node:fs/promises';

export default defineCollectionPlugin({
  metadata: {
    supportedSizes: [{ columns: 1, rows: 1 }, { columns: 2, rows: 2 }, { columns: 4, rows: 2 }, { columns: 2, rows: 4 }],
    id: 'photos', title: 'Photos', description: 'Show the bundled example photo collection.', kind: 'builtin',
    config: { playlist: { label: '照片列表文件', description: '留空使用内置照片集。自定义列表需要填写插件已获准读取的 JSON 文件路径。', example: 'public/examples/photo-app.json' } },
  },
  cacheMs: 5_000,
  async collectTile(context): Promise<import('@metro-dashboard/plugin-sdk').PluginTileContent> {
    const tile = appPayloadToManifest(await this.collect(context))?.tiles[0];
    if (!tile) return { content: { block: 'text', title: 'photos', text: '暂时没有此项内容' } };
    return { content: asSingleTileContent(tile.content), notification: tile.notification };
  },
  async collect({ signal, config }) {
    const playlist = typeof config?.playlist === 'string' ? config.playlist : 'public/examples/photo-app.json';
    const contents = await readFile(playlist, { encoding: 'utf8', signal });
    return JSON.parse(contents) as AppPayload;
  },
});
