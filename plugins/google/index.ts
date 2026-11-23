import { tileSizes } from '../../src/components/metro/types';
import type { CollectionPlugin } from '../../src/lib/protocol/collection-plugin';
import type { MetroManifest } from '../../src/lib/protocol/manifest';
import { quotaTiles, type QuotaAccount } from '../_shared/quota';
import { readGoogle } from './upstream';

const isGemini = (name: string) => /^Gemini\b/i.test(name);

export function googleManifest(accounts: readonly QuotaAccount[]): MetroManifest {
  let featured = false;
  const tiles = quotaTiles(accounts, {
    id: 'google', name: 'Google AI', toneOffset: 3, icon: 'sparkles',
    span(account, count) {
      if (!featured && isGemini(account.name)) {
        featured = true;
        return { columns: 3, rows: 2, compact: tileSizes.square };
      }
      return count > 2 ? tileSizes.wide : tileSizes.square;
    },
  });
  return { version: 1, tiles };
}

export default {
  timeoutMs: 65_000,
  async collect({ signal }) {
    const manifest = googleManifest(await readGoogle(signal));
    if (!manifest.tiles.length) throw new Error('Google 接口未返回可显示的额度');
    return manifest;
  },
  tilePriority({ content }) {
    return content.block === 'meters' && isGemini(content.title) ? -30 : 0;
  },
} satisfies CollectionPlugin;
