import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { scaledSizeOptions, supportsTileSize, tileDimensionsFor, tileLayoutFor } from '../src/components/metro/tile-sizing';
import { tileSizes } from '../src/components/metro/types';
import { parseSupportedSizes } from '@metro-dashboard/plugin-sdk';
import { resolveDashboardConfig } from '../apps/plugins/src/dashboard-config';
import { registeredPlugins, type RegisteredPluginId } from './plugins.generated';

test('every registered plugin declares valid dimensions and documents them', async () => {
  for (const [id, load] of Object.entries(registeredPlugins)) {
    const { default: plugin } = await load();
    const sizes = parseSupportedSizes(plugin.metadata.supportedSizes);
    assert.ok(sizes, id);
    const docs = readFileSync(`docs/plugins/${id}.md`, 'utf8');
    for (const { columns, rows } of sizes) {
      assert.ok(docs.includes(`\`${columns}×${rows}\``), `${id}: undocumented size ${columns}×${rows}`);
    }
  }
});

test('default and showcase configurations choose supported dimensions in every profile', async () => {
  for (const file of [process.env.METRO_TEST_DASHBOARD_CONFIG ?? 'dashboard.config.json', 'examples/showcase/dashboard.json']) {
    const { sources } = resolveDashboardConfig(JSON.parse(readFileSync(file, 'utf8')));
    assert.ok(sources.length, file);
    for (const source of sources) {
      if (source.kind !== 'plugin') continue;
      const id = source.plugins[0] as RegisteredPluginId;
      const { default: plugin } = await registeredPlugins[id]();
      for (const profile of ['portrait', 'compact-portrait', 'landscape'] as const) {
        const effective = tileDimensionsFor(tileSizes[source.size ?? 'square'], profile);
        assert.ok(supportsTileSize(plugin.metadata.supportedSizes, effective), `${file}: ${source.id} in ${profile}`);
      }
    }
  }
});

test('size contracts reject absent, empty, invalid, and duplicate declarations', () => {
  const square = { columns: 2, rows: 2 };
  for (const value of [undefined, [], [{ columns: 0, rows: 2 }], [square, square]]) {
    assert.equal(parseSupportedSizes(value), null);
  }
});

test('integer multiples keep the closest base layout and obey the four-track cross axis', () => {
  const one = { columns: 1, rows: 1 };
  const square = { columns: 2, rows: 2 };
  const wide = { columns: 4, rows: 2 };
  assert.deepEqual(tileLayoutFor([one, square], { columns: 4, rows: 4 }), { base: square, scale: 2 });
  assert.deepEqual(tileLayoutFor([square, wide], { columns: 8, rows: 4 }), { base: wide, scale: 2 });
  assert.equal(tileLayoutFor([square], one), undefined);
  assert.equal(tileLayoutFor([square], wide), undefined);
  assert.deepEqual(scaledSizeOptions([square]).map(option => option.span), [square, { columns: 4, rows: 4 }]);
});
