import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';
import { test } from 'node:test';
import { createRequire, isBuiltin } from 'node:module';

const ts: typeof import('typescript') = createRequire(resolve('package.json'))('typescript');

function layer(path: string, directory: string) {
  return path.startsWith(`${directory}/`);
}

function violations(file: string, source: string): string[] {
  const pluginDirectory = layer(file, 'plugins') ? file.split('/').slice(0, 2).join('/') : undefined;
  const manifest = pluginDirectory && resolve(pluginDirectory, 'package.json');
  const dependencies: Record<string, string> = manifest && existsSync(manifest)
    ? JSON.parse(readFileSync(manifest, 'utf8')).dependencies ?? {} : {};

  return ts.preProcessFile(source, true, true).importedFiles.flatMap(({ fileName, pos }) => {
    const imported = fileName.startsWith('@/') ? `src/${fileName.slice(2)}`
      : fileName.startsWith('.') ? relative(process.cwd(), resolve(file, '..', fileName)).split(sep).join('/') : undefined;
    const view = layer(file, 'src/components/tile-views');
    const page = layer(file, 'src/app');
    const pluginHost = layer(file, 'apps/plugins');
    const core = layer(file, 'src/components/metro');
    const sdk = layer(file, 'packages/plugin-sdk');
    const quota = layer(file, 'packages/quota-data');
    const packageName = fileName.split('/').slice(0, fileName.startsWith('@') ? 2 : 1).join('/');
    const pluginDependency = fileName === '@metro-dashboard/plugin-sdk'
      || fileName === '@metro-dashboard/quota-data'
      || isBuiltin(fileName) || (packageName !== '@metro-dashboard/plugin-sdk'
        && packageName !== '@metro-dashboard/quota-data' && Object.hasOwn(dependencies, packageName));
    const rule = pluginDirectory && !(imported ? layer(imported, pluginDirectory) : pluginDependency) ? 'collector-public-dependencies'
      : sdk && (!imported || !layer(imported, 'packages/plugin-sdk')) ? 'sdk-standalone'
      : quota && !(imported ? layer(imported, 'packages/quota-data') : fileName === '@metro-dashboard/plugin-sdk') ? 'quota-public-dependencies'
      : imported && pluginHost && (layer(imported, 'src') || layer(imported, 'plugins')) ? 'plugin-host-independent'
      : imported && page && (layer(imported, 'plugins') || layer(imported, 'apps/plugins')) ? 'page-no-collectors'
      : imported && view && (layer(imported, 'plugins') || layer(imported, 'apps/plugins')) ? 'view-no-server'
      : imported && core && (layer(imported, 'plugins') || layer(imported, 'apps/plugins') || (layer(imported, 'src') && !layer(imported, 'src/components/metro'))) ? 'metro-core-independent'
      : undefined;
    return rule ? [`${file}:${source.slice(0, pos).split('\n').length}: ${rule}: ${fileName}`] : [];
  });
}

function scan(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const file = `${directory}/${entry.name}`;
    return entry.isDirectory() ? (['dist', 'node_modules'].includes(entry.name) ? [] : scan(file)) : /\.[cm]?[jt]sx?$/.test(file) ? violations(file, readFileSync(file, 'utf8')) : [];
  });
}

test('collectors, tile views and the Metro shell honor import boundaries', () => {
  const problems = ['plugins', 'packages/plugin-sdk', 'packages/quota-data', 'src/components/tile-views', 'src/components/metro', 'src/app', 'apps/plugins'].flatMap(scan);
  assert.deepEqual(problems, [], problems.join('\n'));
});

test('the boundary check rejects both aliased and relative cross-layer imports', () => {
  assert.match(violations('plugins/demo/index.ts', "import('@/components/tile-views/TileContent')")[0], /index\.ts:1: collector-public-dependencies/);
  assert.match(violations('src/components/tile-views/demo.ts', "import '../../../apps/plugins/src/source-feed'")[0], /demo\.ts:1: view-no-server/);
  assert.match(violations('plugins/demo/index.ts', "import { tileSizes } from '../../src/components/metro/types'")[0], /collector-public-dependencies/);
  assert.match(violations('plugins/demo/index.ts', "export { default } from '../other'")[0], /collector-public-dependencies/);
  assert.match(violations('packages/plugin-sdk/src/index.ts', "import os from 'node:os'")[0], /sdk-standalone/);
  assert.deepEqual(violations('plugins/demo/index.ts', "import { tileSizes } from '@metro-dashboard/plugin-sdk'"), []);
});
