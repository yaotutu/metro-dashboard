import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const examples = {
  stat: { value: '52', unit: '°C' },
  gauge: { items: [{ id: 'disk', label: '剩余空间', value: 0.62 }] },
  chart: { points: [{ label: '09:00', value: 18 }, { label: '10:00', value: 20 }] },
  note: { text: '等待接入真实数据' },
  photo: { images: [{ src: '/photos/example/lake.jpg', alt: '群山倒映在湖面上' }] },
};

function init(id, template) {
  if (!/^[a-z][a-z0-9-]{0,39}$/.test(id ?? '') || !Object.hasOwn(examples, template)) {
    throw new Error('用法：init <plugin-id> <stat|gauge|chart|note|photo>');
  }
  if (id === 'push') throw new Error('push 是系统内置插件 ID');
  const folder = resolve(root, 'plugins', id);
  const source = resolve(folder, 'index.ts');
  const packageFile = resolve(folder, 'package.json');
  const doc = resolve(root, 'docs/plugins', `${id}.md`);
  if (existsSync(folder) || existsSync(doc)) throw new Error(`${id} 的插件目录或文档已经存在`);

  const registration = { plugin: id, size: 'square' };
  const example = JSON.stringify(examples[template], null, 2).replaceAll('\n', '\n    ');
  const code = `import { defineCollectionPlugin } from '@metro-dashboard/plugin-sdk';

async function collectTile() {
  // 替换成真实上游采集逻辑，示例数据仅用于验证接入。
  return {
    template: '${template}' as const,
    title: '${id} · 示例',
    data: ${example},
  };
}

export default defineCollectionPlugin({
  metadata: {
    id: '${id}',
    title: '${id}',
    description: '示例数据，等待接入真实来源。',
    kind: 'demo',
    supportedSizes: [{ columns: 2, rows: 2 }],
  },
  collectTile,
  async collect() {
    return { tiles: [{ id: 'reading', ...await collectTile() }] };
  },
});
`;
  const documentation = [
    `# ${id}`,
    '',
    '支持的基准版式（列 × 行）：`2×2`。',
    '',
    '此插件目前使用示例数据。接入真实来源后，在这里说明参数、凭证环境变量和读数。',
    '',
    '将以下条目加入看板配置的 `sources` 数组：',
    '',
    '```json',
    JSON.stringify(registration, null, 2),
    '```',
    '',
  ].join('\n');

  mkdirSync(folder);
  let sourceWritten = false;
  let packageWritten = false;
  try {
    writeFileSync(source, code, { flag: 'wx' });
    sourceWritten = true;
    const pkg = {
      name: id, version: '0.1.0', main: 'index.js', type: 'commonjs', description: id,
      dependencies: { '@metro-dashboard/plugin-sdk': '0.1.0' },
      metro: { id, apiVersion: 1, permissions: {} },
    };
    writeFileSync(packageFile, JSON.stringify(pkg, null, 2) + '\n', { flag: 'wx' });
    packageWritten = true;
    writeFileSync(doc, documentation, { flag: 'wx' });
  } catch (error) {
    if (packageWritten) unlinkSync(packageFile);
    if (sourceWritten) unlinkSync(source);
    if (sourceWritten || !existsSync(source)) rmdirSync(folder);
    throw error;
  }

  console.log(`已创建 plugins/${id}/index.ts、package.json 和 docs/plugins/${id}.md`);
  console.log(`来源配置：${JSON.stringify(registration)}`);
}

function checkScope(base = 'HEAD') {
  const paths = ['src/', 'apps/plugins/', 'packages/plugin-sdk/'];
  const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
  const revision = git(['rev-parse', '--verify', '--end-of-options', `${base}^{commit}`]).trim();
  const staged = git(['diff', '--cached', '--name-only', '--no-renames', '-z', revision, '--', ...paths]);
  const unstaged = git(['diff', '--name-only', '--no-renames', '-z', '--', ...paths]);
  const untracked = git(['ls-files', '--others', '--exclude-standard', '-z', '--', ...paths]);
  const changed = [...new Set((staged + unstaged + untracked).split('\0').filter(Boolean))].sort();
  if (changed.length) throw new Error(`系统源码存在改动，请核对它们是否属于本次接入：\n${changed.join('\n')}`);
  console.log(`系统源码检查通过（相对 ${base}）`);
}

async function verifyFeed(origin, ids) {
  const url = new URL(origin);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const loopback = host === '::1' || host.startsWith('127.') || host.startsWith('::ffff:7f');
  if (url.protocol !== 'http:' || !isIP(host) || loopback || url.port !== '17342' ||
      url.username || url.password || url.pathname !== '/' || url.search || url.hash || !ids.length ||
      ids.some(id => !/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(id))) {
    throw new Error('用法：verify-feed http://<看板局域网IP>:17342 <源ID> [其他源ID...]');
  }
  async function read(path) {
    const response = await fetch(new URL(path, url), { redirect: 'error', signal: AbortSignal.timeout(12_000) });
    if (!response.ok) throw new Error(`${path} 返回 HTTP ${response.status}`);
    return response.json();
  }
  const { sources } = await read('/api/sources');
  for (const id of ids) {
    if (!sources?.some(source => source.id === id)) throw new Error(`未注册来源 ${id}`);
    const snapshot = await read(`/api/feed/${id}`);
    const tiles = snapshot.payload?.tiles;
    if (snapshot.degraded === true) throw new Error(`${id} 的快照已降级，请检查插件日志和上游数据`);
    if (snapshot.degraded !== false || !Array.isArray(tiles)) throw new Error(`${id} 返回的快照格式无效`);
    if (!tiles.length) throw new Error(`${id} 的快照没有磁贴`);
    const kinds = tiles.map(tile => tile.content?.block ?? tile.template ?? 'unknown');
    console.log(`${id}: ${tiles.length} 块磁贴（${kinds.join(', ')}）`);
  }
}

const [command, ...args] = process.argv.slice(2);
try {
  if (command === 'init' && args.length === 2) init(...args);
  else if (command === 'check-scope' && args.length <= 1) checkScope(...args);
  else if (command === 'verify-feed' && args.length >= 2) await verifyFeed(args[0], args.slice(1));
  else {
    throw new Error('可用命令：init <plugin-id> <模板> | check-scope [Git 基线] | verify-feed <看板地址> <源ID> [...]');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
