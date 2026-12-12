import { tileSizes, asSingleTileContent, defineCollectionPlugin, type MetroManifest } from '@metro-dashboard/plugin-sdk';
import { quotaTiles, type QuotaAccount } from '@metro-dashboard/quota-data';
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

export default defineCollectionPlugin({
  metadata: {
    supportedSizes: [{ columns: 2, rows: 2 }, { columns: 4, rows: 2 }],
    id: 'google', title: 'Google Quotas', description: 'Read Google model quotas using Antigravity credentials.', kind: 'integration', config: { account: { label: '额度分组', description: '从 Google 返回的额度分组中选择要展示的一组。', required: true, discoverable: true } }, credentials: { accessToken: { label: 'Google 访问令牌', description: '可选。填写后取代 Antigravity 登录凭证，过期后需手动替换。', environment: 'GOOGLE_ACCESS_TOKEN' } }, environment: ['GOOGLE_ACCESS_TOKEN', 'GOOGLE_TOKEN_FILE', 'GOOGLE_QUOTA_URL', 'GOOGLE_ANTIGRAVITY_UA', 'AGY_BIN'],
  },
  timeoutMs: 65_000,
  async discoverChoices({ signal }) {
    const accounts = await readGoogle(signal);
    return accounts.map(({ name }) => ({ value: name, label: name }));
  },
  async collectTile(context): Promise<import('@metro-dashboard/plugin-sdk').PluginTileContent> {
    const tile = (await this.collect(context)).tiles.find(entry => entry.content.block === 'meters' && entry.content.title === context.config?.account);
    if (!tile) return { content: { block: 'text', title: 'google', text: '暂时没有此项内容' } };
    return { content: asSingleTileContent(tile.content), notification: tile.notification };
  },
  async collect({ signal }) {
    const manifest = googleManifest(await readGoogle(signal));
    if (!manifest.tiles.length) throw new Error('Google 接口未返回可显示的额度');
    return manifest;
  },
  tilePriority({ content }) {
    return content.block === 'meters' && isGemini(content.title) ? -30 : 0;
  },
});
