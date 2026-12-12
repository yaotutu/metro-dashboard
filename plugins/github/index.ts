import { appPayloadToManifest, asSingleTileContent, defineCollectionPlugin } from '@metro-dashboard/plugin-sdk';

const refreshMs = 60_000;
const repoUrlPattern = /^https?:\/\/github\.com\/([^/?#]+\/[^/?#]+)\/?(?:[?#].*)?$/i;
const repoPattern = /^[a-z\d][a-z\d-]{0,38}\/[a-z\d_.-]{1,100}$/i;

export default defineCollectionPlugin({
  metadata: {
    supportedSizes: [{ columns: 2, rows: 2 }, { columns: 4, rows: 2 }],
    id: 'github', title: 'GitHub Stars', description: 'Show repository stars and notify on increases.', kind: 'integration',
    environment: ['GITHUB_TOKEN'],
    credentials: { token: { label: 'GitHub Token', description: '公开仓库可留空。同一插件的 GitHub 磁贴共用此凭证。', environment: 'GITHUB_TOKEN' } },
    config: { repo: { label: 'GitHub 仓库', example: 'owner/repo', description: '填写 owner/name 或完整的 GitHub 仓库地址。', required: true }, alias: { label: '显示名称', description: '磁贴上的显示名称。' } },
  },
  cacheMs: refreshMs,
  async collectTile(context): Promise<import('@metro-dashboard/plugin-sdk').PluginTileContent> {
    const payload = await this.collect(context);
    const tile = appPayloadToManifest(payload)?.tiles[0];
    if (!tile) return { content: { block: 'text', title: 'github', text: '暂时没有此项内容' } };
    return { content: asSingleTileContent(tile.content), notification: tile.notification, refreshMs: payload.refreshMs };
  },
  async collect({ signal, config, previous }) {
    const { repo: input, alias } = config ?? {};
    const value = typeof input === 'string' ? input.trim() : '';
    const repo = repoUrlPattern.exec(value)?.[1] ?? value;
    if (!repoPattern.test(repo) || /\/\.{1,2}$/.test(repo)) {
      throw new Error('请填写 owner/name 或完整的 GitHub 仓库首页地址');
    }
    const title = typeof alias === 'string' && alias.trim() ? alias.trim() : repo.split('/')[1];
    const token = process.env.GITHUB_TOKEN?.trim();

    const response = await fetch(`https://api.github.com/repos/${repo}`, {
      signal, redirect: 'error', cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
    if ((response.status === 403 || response.status === 429) && response.headers.get('x-ratelimit-remaining') === '0') {
      const reset = Number(response.headers.get('x-ratelimit-reset'));
      const minutes = Math.ceil((reset * 1000 - Date.now()) / 60_000);
      const retry = minutes > 0 ? `约 ${minutes} 分钟后重试` : '请稍后重试';
      const setup = token ? '' : '。可在磁贴管理里填写 GitHub Token 提高额度';
      throw new Error(`GitHub API 请求额度已用完，${retry}${setup}`);
    }
    if (response.status === 401) throw new Error('GitHub Token 无效或已过期，请在磁贴管理里替换');
    if (!response.ok) throw new Error(`读取 GitHub 仓库失败（HTTP ${response.status}）`);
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
