import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';
import { test } from 'node:test';
import { createRequire } from 'node:module';

const ts: typeof import('typescript') = createRequire(resolve('package.json'))('typescript');

function layer(path: string, directory: string) {
  return path.startsWith(`${directory}/`);
}

function violations(file: string, source: string): string[] {
  return ts.preProcessFile(source, true, true).importedFiles.flatMap(({ fileName, pos }) => {
    if (!fileName.startsWith('.') && !fileName.startsWith('@/')) return [];
    const imported = fileName.startsWith('@/') ? `src/${fileName.slice(2)}`
      : relative(process.cwd(), resolve(file, '..', fileName)).split(sep).join('/');
    const plugin = layer(file, 'plugins');
    const view = layer(file, 'src/components/tile-views');
    const core = layer(file, 'src/components/metro');
    const vocabulary = /^src\/components\/metro\/types(?:\.[cm]?[jt]s)?$/.test(imported);
    const rule = plugin && layer(imported, 'src/components') && !vocabulary ? 'collector-no-renderer'
      : view && (layer(imported, 'plugins') || layer(imported, 'src/lib/server')) ? 'view-no-server'
      : core && (layer(imported, 'plugins') || (layer(imported, 'src') && !layer(imported, 'src/components/metro'))) ? 'metro-core-independent'
      : undefined;
    return rule ? [`${file}:${source.slice(0, pos).split('\n').length}: ${rule}: ${fileName}`] : [];
  });
}

function scan(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const file = `${directory}/${entry.name}`;
    return entry.isDirectory() ? scan(file) : /\.[cm]?[jt]sx?$/.test(file) ? violations(file, readFileSync(file, 'utf8')) : [];
  });
}

test('collectors, tile views and the Metro shell honor import boundaries', () => {
  const problems = ['plugins', 'src/components/tile-views', 'src/components/metro'].flatMap(scan);
  assert.deepEqual(problems, [], problems.join('\n'));
});

test('the boundary check rejects both aliased and relative cross-layer imports', () => {
  assert.match(violations('plugins/demo/index.ts', "import('@/components/tile-views/TileContent')")[0], /index\.ts:1: collector-no-renderer/);
  assert.match(violations('src/components/tile-views/demo.ts', "import '../../../plugins/demo'")[0], /demo\.ts:1: view-no-server/);
  assert.deepEqual(violations('plugins/demo/index.ts', "import { tileSizes } from '../../src/components/metro/types'"), []);
});
