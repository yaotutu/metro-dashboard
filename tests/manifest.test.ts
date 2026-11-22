import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseManifest, unwrapManifestPayload, MAX_TILES } from '../src/lib/protocol/manifest';

const span = { columns: 2, rows: 2 };

test('parseManifest keeps a valid manifest of every block kind', () => {
  const manifest = parseManifest({
    version: 1,
    refreshMs: 30000,
    tiles: [
      { id: 'v', span: 'wide', tone: 'magenta', content: { block: 'value', value: '3,564', label: '近 30 天', icon: 'activity', caption: '调用次数', flip: { value: '134 次', label: '最近一天' } } },
      { id: 'm', span, tone: 'accent', content: { block: 'meters', title: '账号', source: '平台', icon: 'bird', items: [{ id: 'w', label: '7 天', value: .5, lowAt: .3, resetsAt: '2026-11-22T00:00:00Z' }], balance: '10 credits' } },
      { id: 'c', span, content: { block: 'cluster', label: '统计', columns: 2, items: [{ id: 'i', title: '费用', value: '$6.43', tone: 'orange', icon: 'cost' }] } },
      { id: 't', span: { columns: 6, rows: 2 }, content: { block: 'chart', title: '趋势', source: '平台', points: [{ id: 'p', label: '11/21', value: 3 }] } },
      { id: 'x', span, content: { block: 'text', title: '通知', text: '内容', source: '来源' } },
    ],
  });
  assert.ok(manifest);
  assert.equal(manifest?.refreshMs, 30000);
  assert.deepEqual(manifest?.tiles.map(({ id }) => id), ['v', 'm', 'c', 't', 'x']);
  assert.deepEqual(manifest?.tiles[0].span, { columns: 4, rows: 2 }); // size id resolved
  const meters = manifest?.tiles[1].content;
  assert.ok(meters?.block === 'meters' && meters.items[0].lowAt === .3);
});

test('photo blocks cap ordered images at nine and keep only player photo paths', () => {
  const [photo] = parseManifest({ version: 1, tiles: [{ id: 'p', span, content: {
    block: 'photo', title: '精选', cover: { src: '/photos/cover.webp#ignored', alt: '封面' },
    images: [
      { src: 'https://example.org/photo.jpg' }, { src: '//example.org/photo.jpg' },
      { src: '/photos/../outside.jpg' }, { src: '/photos/%2e%2e/outside.jpg' },
      { src: '/photos/nested%2ftrail.jpg' }, { src: '/photos/image.svg' },
      { src: '/photos/0.jpg?v=1', alt: '第一张' }, { src: '/photos/0.jpg?v=1#duplicate' },
      ...Array.from({ length: 12 }, (_, i) => ({ src: `/photos/${i + 1}.jpg` })),
    ],
  } }] })?.tiles ?? [];
  assert.ok(photo?.content.block === 'photo');
  assert.equal(photo.content.images.length, 9);
  assert.deepEqual(photo.content.images[0], { src: '/photos/0.jpg?v=1', alt: '第一张' });
  assert.equal(photo.content.images.at(-1)?.src, '/photos/8.jpg');
  assert.deepEqual(photo.content.cover, { src: '/photos/cover.webp', alt: '封面' });
});

test('parseManifest drops malformed tiles and caps floods instead of failing', () => {
  const manifest = parseManifest({
    version: 1,
    tiles: [
      'nope',
      { id: 'bad-span', span: { columns: 0, rows: 2 }, content: { block: 'text', title: 't', text: 'x' } },
      { id: 'bad-block', span, content: { block: 'value', value: 42 } },
      { id: 'meters-no-items', span, content: { block: 'meters', title: 't', source: 's', items: [{ id: 'w', label: 'l', value: 'half' }] } },
      { id: 'chart-nan', span, content: { block: 'chart', title: 't', source: 's', points: [{ id: 'p', label: 'l', value: NaN }] } },
      { id: 'unknown-block', span, content: { block: 'canvas', draw: 'yes' } },
      { id: 'good', span, content: { block: 'text', title: 't', text: '内容' } },
    ],
  });
  assert.deepEqual(manifest?.tiles.map(({ id }) => id), ['good']);

  const flood = parseManifest({ version: 1, tiles: Array.from({ length: MAX_TILES + 20 }, (_, i) => ({ id: `t${i}`, span, content: { block: 'text', title: 't', text: 'x' } })) });
  assert.equal(flood?.tiles.length, MAX_TILES);
});

test('parseManifest sanitizes unverifiable optional fields', () => {
  const [tile] = parseManifest({ version: 1, tiles: [{ id: 'x', span, tone: 'neon', content: { block: 'text', title: 't', text: 'x', icon: 'rocket' } }] })?.tiles ?? [];
  assert.ok(tile);
  assert.equal(tile.tone, undefined);   // unknown tones fall back to the wall default
  assert.equal(tile.content.block === 'text' ? tile.content.icon : 'info', undefined);
});

test('unwrapManifestPayload handles raw manifests and the feed envelope', () => {
  const raw = unwrapManifestPayload({ version: 1, tiles: [] });
  assert.equal(raw.version, 1);
  const enveloped = unwrapManifestPayload({ fetchedAt: 'now', degraded: false, payload: { version: 1, tiles: [] } });
  assert.equal(enveloped.tiles.length, 0);
  assert.throws(() => unwrapManifestPayload({ fetchedAt: 'now', degraded: true, payload: { version: 1, tiles: [] } }), /stale/);
  assert.throws(() => unwrapManifestPayload({ hello: 'world' }), /not a manifest/);
});
