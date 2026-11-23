import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadManifest, mergeTiles, parseSourcesPayload, payloadToManifest } from '../src/lib/dashboard/manifests';
import { sameJson, sameTiles } from '../src/lib/protocol/manifest';
import type { TileSpec } from '../src/lib/protocol/manifest';

const span = { columns: 2, rows: 2 };
const tile = (id: string, value: string): TileSpec => ({ id, span, tone: 'accent', content: { block: 'text', title: id, text: value } });

test('mergeTiles reuses previous tile objects that did not change', () => {
  const previous = mergeTiles('quota', undefined, [tile('a', 'x'), tile('b', 'y')]);
  assert.deepEqual(previous.map(({ id }) => id), ['quota:a', 'quota:b']);

  // Identical payload → same object identities (gate for React memoization).
  const again = mergeTiles('quota', previous, [tile('a', 'x'), tile('b', 'y')]);
  assert.equal(again[0], previous[0]);
  assert.equal(again[1], previous[1]);

  // One tile changed → only that tile gets a new identity.
  const changed = mergeTiles('quota', previous, [tile('a', 'x2'), tile('b', 'y')]);
  assert.notEqual(changed[0], previous[0]);
  assert.equal(changed[1], previous[1]);

  const reordered = mergeTiles('quota', previous, [tile('b', 'y'), tile('a', 'x')]);
  assert.equal(reordered[0], previous[1]);
  assert.equal(reordered[1], previous[0]);
  const shortened = mergeTiles('quota', previous, [tile('b', 'y')]);
  assert.equal(shortened[0], previous[1]);
});

test('sameJson / sameTiles compare structurally, order included', () => {
  assert.ok(sameJson({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] }));
  assert.ok(!sameJson({ a: 1 }, { a: 2 }));
  assert.ok(!sameJson({ a: 1, b: 2 }, { a: 1 }));
  assert.ok(!sameJson([1, 2], [2, 1]));
  assert.ok(sameTiles([tile('a', 'x')], [tile('a', 'x')]));
  assert.ok(!sameTiles([tile('a', 'x')], [tile('a', 'x'), tile('b', 'y')]));
  assert.ok(!sameTiles([tile('a', 'x')], [tile('b', 'x')]));
});

test('parseSourcesPayload validates what the server sent', () => {
  const parsed = parseSourcesPayload({
    title: '我的墙',
    sources: [{ id: 'quota' }, { id: 'x1', url: 'http://a/b.js', format: 'js' }, 'junk', { id: '', url: '/x' }],
  });
  assert.ok(parsed);
  assert.equal(parsed.title, '我的墙');
  assert.deepEqual(parsed.sources.map(({ id, format }) => [id, format]), [['quota', 'json'], ['x1', 'js']]);
  assert.ok(parsed.sources.every((source) => !('url' in source)));
  assert.deepEqual(parseSourcesPayload({ sources: [] }), { sources: [] });
  assert.equal(parseSourcesPayload({ sources: [{ url: '/x' }] }), null);   // no id → dropped
  const invalidPolicy = parseSourcesPayload({ sources: [{ id: 'q', name: ' ', tone: 'neon', size: 'constructor' }] });
  assert.deepEqual(invalidPolicy?.sources, [{ id: 'q', format: 'json' }]);
  assert.equal(parseSourcesPayload('junk'), null);
});

test('payloadToManifest: full manifests pass through, app payloads resolve via templates', () => {
  const source = { id: 'nas', format: 'json' as const, name: 'NAS', tone: 'petrol' as const };
  // Full manifest lane: version declared.
  const manifest = payloadToManifest({ version: 1, tiles: [{ id: 'a', span: 'square', content: { block: 'text', title: 't', text: 'x' } }] }, source);
  assert.equal(manifest.tiles[0].content.block, 'text');
  // Feed envelope lane.
  const enveloped = payloadToManifest({ fetchedAt: 'now', degraded: false, payload: { version: 1, tiles: [] } }, source);
  assert.equal(enveloped.tiles.length, 0);
  // App payload lane: template + data, policy fills the visuals.
  const app = payloadToManifest({ tiles: [{ id: 'n1', template: 'note', data: { text: 'hi' } }] }, source);
  const [tile] = app.tiles;
  assert.equal(tile.content.block, 'text');
  assert.equal(tile.tone, 'petrol');
  assert.ok(tile.content.block === 'text' && tile.content.source === 'NAS');
  // Neither lane → throws.
  assert.throws(() => payloadToManifest({ hello: 1 }, source), /neither/);
});

test('a degraded JSON feed still supplies its available tiles', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    degraded: true, payload: { version: 1, refreshMs: 5_000, tiles: [tile('available', 'visible')] },
  }));
  const result = await loadManifest({ id: 'quota' });
  assert.equal(result.failed, true);
  assert.equal(result.manifest.refreshMs, 5_000);
  assert.deepEqual(result.manifest.tiles, [tile('available', 'visible')]);
});
