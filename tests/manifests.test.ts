import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadManifest, mergeTiles, parseSourcesPayload, payloadToManifest } from '../src/lib/dashboard/manifests';
import { sameJson, type TileSpec } from '@metro-dashboard/plugin-sdk';
import { resolveDashboardConfig } from '../apps/plugins/src/dashboard-config';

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

test('sameJson compares structurally, including array length and order', () => {
  assert.ok(sameJson({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] }));
  assert.ok(!sameJson({ a: 1 }, { a: 2 }));
  assert.ok(!sameJson({ a: 1, b: 2 }, { a: 1 }));
  assert.ok(!sameJson([1], [1, 2]));
  assert.ok(!sameJson([1, 2], [2, 1]));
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

test('a configured tile list selects, orders and resizes both manifest and app tiles', () => {
  const { sources: [registered] } = resolveDashboardConfig({ sources: [{ app: 'example', url: '/example.json', tiles: [
    { title: 'Gemini', span: 'square' },
    { id: 'unavailable' },
    { id: 'codex', span: 'wide' },
    { id: 'gemini', span: 'large' },
    { id: 'usage', title: 'Usage', span: 'large' },
    null,
  ] }] });
  const source = parseSourcesPayload({ sources: [{ id: registered.id, tiles: registered.tiles }] })?.sources[0];
  assert.ok(source);
  const manifest = {
    version: 1,
    refreshMs: 15_000,
    tiles: [tile('usage', 'hidden'), tile('claude', 'hidden'), tile('codex', 'balance'), {
      ...tile('gemini', 'quota'),
      span: { columns: 3, rows: 2, compact: span },
      content: { block: 'text', title: 'Gemini', text: 'quota' },
    }],
  };
  const selected = payloadToManifest(manifest, source);
  assert.equal(selected.refreshMs, 15_000);
  assert.deepEqual(selected.tiles.map(({ id, span }) => [id, span]), [
    ['gemini', { columns: 2, rows: 2 }],
    ['codex', { columns: 4, rows: 2 }],
  ]);
  assert.deepEqual(payloadToManifest(manifest, { ...source, tiles: [] }).tiles, []);
  assert.equal(payloadToManifest(manifest, { id: 'example' }).tiles.length, 4);

  const photograph = { tiles: [{ id: 'photo', template: 'photo', data: { images: [{ src: '/photos/cover.jpg' }] } }] };
  const [photo] = payloadToManifest(photograph, { id: 'example', tiles: [{ id: 'photo', span: { columns: 4, rows: 4 } }] }).tiles;
  assert.equal(photo.content.block, 'photo');
  assert.deepEqual(photo.span, { columns: 4, rows: 4 });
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

test('clock feeds retain configured time zones and reject invalid ones', () => {
  const source = { id: 'clock', format: 'json' as const };
  const load = (timeZone: string) => payloadToManifest({
    version: 1,
    tiles: [{ id: 'tile', span: 'square', content: { block: 'clock', title: '时间', timeZone } }],
  }, source);
  assert.deepEqual(load('Asia/Shanghai').tiles[0].content, { block: 'clock', title: '时间', timeZone: 'Asia/Shanghai' });
  assert.equal(load('Invalid/Zone').tiles.length, 0);
});
