import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { appPayloadToManifest, tileTemplateCatalog, type AppPolicy } from '../src/lib/protocol/templates';

const templateShapes = [
  '1×1', '2×1', '3×1', '4×1', '1×2', '2×2', '3×2', '4×2',
  '1×3', '2×3', '3×3', '4×3', '1×4', '2×4', '3×4', '4×4',
  '6×2', '6×4', '2×6', '4×6',
];

test('gauge: items become a meters tile, wide when more than two, with thresholds kept', () => {
  const manifest = appPayloadToManifest({
    tiles: [
      { id: 's', template: 'gauge', title: 'NAS 存储', data: { balance: '18.2 TB 可用',
        items: [{ id: 'pool', label: '存储池', value: .62, lowAt: .2, resetsAt: '2026-11-22T00:00:00Z' }, { label: '照片', value: .94 }] } },
    ],
  });
  assert.ok(manifest);
  const [tile] = manifest.tiles;
  assert.equal(tile.content.block, 'meters');
  assert.deepEqual(tile.span, { columns: 2, rows: 2 });        // 2 items → square
  assert.deepEqual(tile.sizeOptions?.map(({ label }) => label), templateShapes);
  const content = tile.content;
  assert.ok(content.block === 'meters');
  assert.equal(content.title, 'NAS 存储');
  assert.equal(content.items[0].lowAt, .2);
  assert.equal(content.items[1].id, '照片');                    // id falls back to label
  // >2 items widen by default
  const wide = appPayloadToManifest({ tiles: [{ id: 'w', template: 'gauge', title: 't', data: { items: [{ label: 'a', value: 1 }, { label: 'b', value: 1 }, { label: 'c', value: 1 }] } }] });
  assert.deepEqual(wide?.tiles[0].span, { columns: 4, rows: 2 });
});

test('stat / stats / note / chart resolve to their blocks with template defaults', () => {
  const manifest = appPayloadToManifest({
    tiles: [
      { id: 'v', template: 'stat', title: 'CPU 温度', data: { value: '52', unit: '°C', label: '实时', flip: { value: '78°C', label: '峰值' } } },
      { id: 'c', template: 'stats', title: '负载', data: { items: [{ title: 'CPU', value: '12%' }, { title: '内存', value: '61%' }] } },
      { id: 'n', template: 'note', title: '公告', data: { text: '今晚维护' } },
      { id: 't', template: 'chart', title: '流量', data: { unit: 'MB', points: [{ label: '一', value: 1 }, { label: '二', value: 2 }] } },
    ],
  }, { name: 'NAS' });
  assert.ok(manifest);
  const [stat, stats, note, chart] = manifest.tiles;
  assert.ok(stat.content.block === 'value');
  assert.equal(stat.content.caption, 'CPU 温度');
  assert.equal(stat.content.unit, '°C');
  assert.equal(stat.content.flip?.value, '78°C');
  assert.ok(stats.content.block === 'cluster' && stats.content.label === '负载');
  assert.ok(note.content.block === 'text' && note.content.source === 'NAS');
  assert.ok(chart.content.block === 'chart' && chart.content.unit === 'MB');
  assert.deepEqual(chart.span, { columns: 6, rows: 2 });       // chart default is the 6×2 band
  assert.deepEqual(chart.sizeOptions?.map(({ label }) => label), templateShapes);
  for (const tile of [stat, stats, note]) {
    assert.deepEqual(tile.span, { columns: 2, rows: 2 });
    assert.deepEqual(tile.sizeOptions?.map(({ label }) => label), templateShapes);
  }
});

test('app policy fixes hue, default size and fallback titles', () => {
  const policy: AppPolicy = { name: 'NAS 服务器', tone: 'petrol', size: 'wide' };
  const manifest = appPayloadToManifest({
    tiles: [
      { id: 'a', template: 'note', data: { text: 'x' } },                          // no title → policy name
      { id: 'b', template: 'note', data: { text: 'y' } },
      { id: 'c', template: 'chart', data: { points: [{ label: 'l', value: 1 }] } }, // chart has no 'wide' square-size... (wide IS offered)
    ],
  }, policy);
  assert.ok(manifest);
  assert.deepEqual(manifest.tiles.map(({ tone }) => tone), ['petrol', 'petrol', 'petrol']);
  const [a, , c] = manifest.tiles;
  assert.ok(a.content.block === 'text' && a.content.title === 'NAS 服务器');
  assert.deepEqual(a.span, { columns: 4, rows: 2 });            // policy size applies to note
  assert.deepEqual(c.span, { columns: 6, rows: 2 });            // chart wide = 6×2
  const tall = appPayloadToManifest({ tiles: [{ id: 'x', template: 'chart', data: { points: [{ label: 'l', value: 1 }] } }] }, { size: 'tall' });
  assert.deepEqual(tall?.tiles[0].span, { columns: 2, rows: 4 });
});

test('malformed tiles drop individually; junk payloads are rejected', () => {
  const manifest = appPayloadToManifest({
    tiles: [
      'junk',
      { id: 'bad-template', template: 'canvas', data: {} },
      { template: 'note', data: { text: 'no id' } },
      { id: 'no-data', template: 'note', data: { text: 42 } },
      { id: 'good', template: 'note', data: { text: '内容' } },
    ],
  });
  assert.deepEqual(manifest?.tiles.map(({ id }) => id), ['good']);
  assert.equal(appPayloadToManifest({ hello: 1 }), null);
  assert.equal(appPayloadToManifest({ tiles: [] }), null);
  assert.equal(appPayloadToManifest('junk'), null);
});

test('photo example supports the full grid, including the default dashboard 4×4', () => {
  const payload: unknown = JSON.parse(readFileSync('public/examples/photo-app.json', 'utf8'));
  const tile = appPayloadToManifest(payload)?.tiles[0];
  assert.ok(tile?.content.block === 'photo');
  assert.equal(tile.content.images.length, 4);
  assert.deepEqual(tile.span, { columns: 2, rows: 2 });
  assert.deepEqual(tile.sizeOptions?.map(({ label }) => label), templateShapes);
  assert.deepEqual(appPayloadToManifest(payload, { size: 'small' })?.tiles[0]?.span, { columns: 1, rows: 1 });
  const external = { tiles: [{ id: 'bad', template: 'photo', data: { images: [{ src: 'https://example.org/a.jpg' }] } }] };
  assert.deepEqual(appPayloadToManifest(external)?.tiles, []);
});

test('the skill file documents every template in the catalog (and stays in sync)', () => {
  const skill = readFileSync('.claude/skills/metro-tiles/SKILL.md', 'utf8');
  for (const template of tileTemplateCatalog) {
    assert.ok(skill.includes(`\`${template.id}\``), `skill must document template ${template.id}`);
    assert.ok(skill.includes(template.fits.split('：')[0]) || skill.includes(template.name), `skill should describe what ${template.id} is for`);
  }
});
