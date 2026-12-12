import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { defaultWallLayout, parseWallLayout, tileSizes } from '@metro-dashboard/plugin-sdk';
import { readWallLayout, saveWallLayout } from '../apps/plugins/src/wall-layout';
import { applyLayout } from '../src/components/metro/layout';

test('shared layout persists sizes and order, and stale saves cannot overwrite a newer layout', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'metro-wall-test-'));
  const previous = process.env.METRO_PLUGIN_STORE;
  process.env.METRO_PLUGIN_STORE = directory;
  t.after(() => {
    if (previous === undefined) delete process.env.METRO_PLUGIN_STORE;
    else process.env.METRO_PLUGIN_STORE = previous;
    rmSync(directory, { recursive: true, force: true });
  });
  assert.deepEqual(readWallLayout(), defaultWallLayout);
  const layout = { order: ['weather:tile', 'clock:tile'], spans: { 'weather:tile': tileSizes.wide } };
  const saved = saveWallLayout(layout, defaultWallLayout.revision);
  assert.ok(saved);
  assert.deepEqual(readWallLayout(), saved);
  assert.equal(saveWallLayout(defaultWallLayout, defaultWallLayout.revision), null);
  const ordered = applyLayout([
    { id: 'clock:tile', span: tileSizes.square },
    { id: 'weather:tile', span: tileSizes.square, supportedSizes: [tileSizes.wide] },
  ], saved);
  assert.deepEqual(ordered.map(tile => [tile.id, tile.span]), [['weather:tile', tileSizes.wide], ['clock:tile', tileSizes.square]]);
  assert.equal(parseWallLayout({ order: ['clock:tile', 'clock:tile'], spans: {} }), null);
  assert.throws(() => saveWallLayout({ order: [], spans: { 'weather:tile': { columns: 0, rows: 2 } } }, saved.revision));
});
