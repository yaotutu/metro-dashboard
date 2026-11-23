import { readFile } from 'node:fs/promises';
import type { CollectionPlugin } from '../../src/lib/protocol/collection-plugin';
import type { AppPayload } from '../../src/lib/protocol/templates';

export default {
  cacheMs: 5_000,
  async collect({ signal }) {
    const contents = await readFile('public/examples/photo-app.json', { encoding: 'utf8', signal });
    return JSON.parse(contents) as AppPayload;
  },
} satisfies CollectionPlugin;
