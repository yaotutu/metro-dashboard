import { appPayloadToManifest } from '../../src/lib/protocol/templates';
import { asSingleTileContent, defineCollectionPlugin } from '../../src/lib/protocol/collection-plugin';

const refreshMs = 60_000;
const repoPattern = /^[a-z\d][a-z\d-]{0,38}\/[a-z\d_.-]{1,100}$/i;

export default defineCollectionPlugin({
  metadata: {
    supportedSizes: [{ columns: 2, rows: 2 }, { columns: 4, rows: 2 }],
    id: 'github', title: 'GitHub Stars', description: 'Show repository stars and notify on increases.', kind: 'integration',
    config: { repo: { description: 'Repository in owner/name format.', required: true }, alias: { description: 'Display name.' }, tokenEnv: { description: 'Name of an optional token environment variable.' } },
  },
  cacheMs: refreshMs,
  async collectTile(context): Promise<import('../../src/lib/protocol/collection-plugin').PluginTileContent> {
    const payload = await this.collect(context);
    const tile = appPayloadToManifest(payload)?.tiles[0];
    if (!tile) return { content: { block: 'text', title: 'github', text: '暂时没有此项内容' } };
    return { content: asSingleTileContent(tile.content), notification: tile.notification, refreshMs: payload.refreshMs };
  },
  async collect({ signal, config, previous }) {
    const { repo, alias, tokenEnv } = config ?? {};
    if (typeof repo !== 'string' || !repoPattern.test(repo) || /\/\.{1,2}$/.test(repo)) {
      throw new Error('GitHub plugin requires config.repo in owner/name format');
    }
    const title = typeof alias === 'string' && alias.trim() ? alias.trim() : repo.split('/')[1];
    if (tokenEnv !== undefined && (typeof tokenEnv !== 'string' || !/^[A-Z_][A-Z0-9_]*$/.test(tokenEnv))) {
      throw new Error('GitHub plugin requires an environment variable name for config.tokenEnv');
    }
    const token = typeof tokenEnv === 'string' ? process.env[tokenEnv] : undefined;
    if (tokenEnv && !token) throw new Error('GitHub plugin token environment variable is missing');

    const response = await fetch(`https://api.github.com/repos/${repo}`, {
      signal, redirect: 'error', cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
    if (!response.ok) throw new Error(`GitHub repository read failed (${response.status})`);
    const result = await response.json() as { stargazers_count?: unknown } | null;
    const count = result?.stargazers_count;
    if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) throw new Error('Invalid GitHub star count');

    const last = previous?.tiles.find(tile => tile.id === 'stars' || tile.id === 'tile');
    const previousCount = last?.content.block === 'value' ? Number(last.content.value) : undefined;
    const notification = previousCount !== undefined && count > previousCount ? {
      id: `${Date.now()}-${count}`, kind: 'info' as const, title: `${title} · Stars +${count - previousCount}`,
      text: `${count} stars`,
    } : last?.notification;

    return { refreshMs, tiles: [{
      id: 'stars', template: 'stat', title, icon: 'sparkles', data: { value: String(count), unit: '★' }, notification,
    }] };
  },
});
