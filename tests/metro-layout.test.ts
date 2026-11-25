import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyLayout, loadSaved, moveId, planTileDrop, pruneStalePositions, resolveTilePlacements } from '../src/components/metro/layout';
import type { MetroEntry, MetroSizeOption, TileSpan } from '../src/components/metro/types';

const quotaSizes: MetroSizeOption[] = [
  { id: 'square', label: '中', span: { columns: 2, rows: 2 } },
  { id: 'wide', label: '宽', span: { columns: 4, rows: 2 } },
];
const trendSizes: MetroSizeOption[] = [
  { id: 'wide', label: '宽', span: { columns: 6, rows: 2 } },
  { id: 'large', label: '大', span: { columns: 4, rows: 4 } },
];

function entry(id: string, span: TileSpan, sizeOptions: MetroSizeOption[] = quotaSizes): MetroEntry {
  return { id, span, sizeOptions };
}
const ids = (entries: readonly MetroEntry[]) => entries.map(({ id }) => id);

test('the saved arrangement orders known tiles, appends new ones and forgets removed ones', () => {
  const entries = [entry('a', { columns: 2, rows: 2 }), entry('b', { columns: 2, rows: 2 }), entry('c', { columns: 2, rows: 2 }), entry('new', { columns: 2, rows: 2 })];
  const arranged = applyLayout(entries, { order: ['c', 'gone', 'a'], spans: {} });
  assert.deepEqual(ids(arranged), ['c', 'a', 'b', 'new']);
});

test('a size override is applied only when the entry offers it', () => {
  const arranged = applyLayout([
    entry('a', { columns: 2, rows: 2 }),
    entry('t', { columns: 6, rows: 2 }, trendSizes),
  ], {
    order: [],
    spans: {
      a: { columns: 4, rows: 2 },   // offered to a: legal
      gone: { columns: 4, rows: 4 },
    },
  });
  assert.deepEqual(arranged[0].span, { columns: 4, rows: 2 });
  // A 4×4 size is not offered to a, so the default survives.
  const illegal = applyLayout([entry('a', { columns: 2, rows: 2 })], { order: [], spans: { a: { columns: 4, rows: 4 } } });
  assert.deepEqual(illegal[0].span, { columns: 2, rows: 2 });
  // An entry without size options never takes an override.
  const fixed = applyLayout([entry('m', { columns: 2, rows: 2 }, [])], { order: [], spans: { m: { columns: 4, rows: 2 } } });
  assert.deepEqual(fixed[0].span, { columns: 2, rows: 2 });
});

test('moveId lands the tile on its final index from either direction', () => {
  assert.deepEqual(moveId(['a', 'b', 'c', 'd'], 'a', 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(moveId(['a', 'b', 'c', 'd'], 'd', 1), ['a', 'd', 'b', 'c']);
  assert.deepEqual(moveId(['a', 'b', 'c'], 'b', 1), ['a', 'b', 'c']);
  assert.deepEqual(moveId(['a', 'b'], 'gone', 0), ['a', 'b']);
});

test('loadSaved treats storage as untrusted input', () => {
  assert.deepEqual(loadSaved(null), { order: [], spans: {} });
  assert.deepEqual(loadSaved('not json'), { order: [], spans: {} });
  assert.deepEqual(loadSaved('42'), { order: [], spans: {} });
  const saved = loadSaved(JSON.stringify({
    order: ['a', 7, 'b'],
    spans: { a: { columns: 4, rows: 2 }, bad: { columns: 0, rows: 2 }, worse: 'no' },
  }));
  assert.deepEqual(saved.order, ['a', 'b']);
  assert.deepEqual(saved.spans, { a: { columns: 4, rows: 2 } });
});

test('saved tile positions validate each orientation without changing legacy order or spans', () => {
  const saved = loadSaved(JSON.stringify({
    order: ['a'], spans: {}, positions: {
      portrait: [{ id: 'a', column: 3, row: 7 }, { id: 'fraction', column: 2.5, row: 1 }],
      landscape: [{ id: 'a', column: 9, row: 2 }, { id: 'oversize', column: 2401, row: 1 }],
    },
  }));
  assert.deepEqual(saved, { order: ['a'], spans: {}, positions: {
    portrait: [{ id: 'a', column: 3, row: 7 }], landscape: [{ id: 'a', column: 9, row: 2 }],
  } });
});

test('an arrangement that predates a new tile is dropped so the new tile stays on the wall', () => {
  const entries = [entry('a', { columns: 2, rows: 2 }), entry('b', { columns: 2, rows: 2 }), entry('new', { columns: 4, rows: 2 })];
  const stale = { order: ['b'], spans: { a: { columns: 4, rows: 2 } }, positions: { landscape: [{ id: 'a', column: 1, row: 1 }] } };
  const pruned = pruneStalePositions(stale, entries);
  assert.deepEqual(pruned.positions, {});
  assert.deepEqual(pruned.order, ['b']);
  assert.deepEqual(pruned.spans, { a: { columns: 4, rows: 2 } });
  const whole = { order: [], spans: {}, positions: { landscape: [
    { id: 'a', column: 1, row: 1 }, { id: 'b', column: 3, row: 1 }, { id: 'new', column: 5, row: 1 },
  ] } };
  assert.equal(pruneStalePositions(whole, entries), whole);
});

test('saved positions respect the fixed axis and prioritise the first tile on overlap', () => {
  const entries = [entry('a', { columns: 2, rows: 2 }), entry('b', { columns: 1, rows: 1 })];
  const fixed = { id: 'a', column: 4, row: 6 };
  const displaced = { id: 'b', column: 4, row: 7 };
  assert.deepEqual(resolveTilePlacements(entries, [fixed, displaced], 'portrait'), [
    { id: 'a', column: 3, row: 6, columns: 2, rows: 2 },
  ]);
  assert.deepEqual(resolveTilePlacements(entries, [fixed], 'landscape'), [
    { id: 'a', column: 4, row: 3, columns: 2, rows: 2 },
  ]);
});

test('saved tiles close a horizontal gap after the left tile shrinks', () => {
  const entries = [entry('a', { columns: 1, rows: 2 }), entry('b', { columns: 1, rows: 2 })];
  const saved = [{ id: 'b', column: 3, row: 1 }, { id: 'a', column: 1, row: 1 }];
  for (const profile of ['portrait', 'landscape'] as const) {
    assert.deepEqual(resolveTilePlacements(entries, saved, profile), [
      { ...saved[0], column: 2, columns: 1, rows: 2 },
      { ...saved[1], columns: 1, rows: 2 },
    ]);
  }
});

test('a drag closes a horizontal gap and leaves tiles on other rows in place', () => {
  const left = { id: 'left', column: 1, row: 1, columns: 1, rows: 1 };
  const right = { ...left, id: 'right', column: 2 };
  const below = { ...left, id: 'below', column: 3, row: 2 };
  const plan = planTileDrop([left, right, below], right, { ...right, column: 4 }, false);
  assert.deepEqual(plan.dropSlot, right);
  assert.deepEqual(plan.positions, [right, left, below]);
});

test('a tile slides left only as far as its full height fits', () => {
  const short = { id: 'short', column: 1, row: 1, columns: 1, rows: 1 };
  const blocker = { ...short, id: 'blocker', column: 2, row: 2 };
  const tall = { ...short, id: 'tall', column: 4, rows: 2 };
  const plan = planTileDrop([short, blocker, tall], tall, tall, false);
  assert.deepEqual(plan.positions, [{ ...tall, column: 3 }, short, blocker]);
});

test('a partial overlap only moves the covered neighbour and a direct swap fills the old slot', () => {
  const a = { id: 'a', column: 1, row: 1, columns: 2, rows: 2 };
  const b = { ...a, id: 'b', column: 3 };
  const band = { ...a, id: 'wide', columns: 4, row: 3 };
  const photo = { ...band, id: 'photo', rows: 4, row: 5 };
  const board = [a, b, band, photo];
  const partial = planTileDrop(board, a, { ...a, column: 2 }, false);
  assert.deepEqual(partial.dropSlot, { ...a, column: 3 });
  assert.deepEqual(partial.positions, [partial.dropSlot, band, photo, { ...b, column: 1 }]);
  assert.deepEqual(planTileDrop(board, a, { ...a, column: 3 }, false), partial);
  const thin = { ...b, id: 'narrow', columns: 1 };
  const mixed = planTileDrop([a, thin, band, photo], a, { ...a, column: 2 }, false);
  assert.deepEqual(mixed.dropSlot, { ...a, column: 2 });
  assert.deepEqual(mixed.positions, [mixed.dropSlot, band, photo, { ...thin, column: 4 }]);
  assert.deepEqual(planTileDrop(board, a, { ...a, row: 9 }, false).positions,
    [{ ...a, row: 9 }, b, band, photo]);
});

test('displaced tiles find a free spot along the landscape grid', () => {
  const a = { id: 'a', column: 1, row: 1, columns: 2, rows: 4 };
  const b = { id: 'b', column: 3, row: 3, columns: 2, rows: 2 };
  const c = { ...b, id: 'c', row: 1 };
  const plan = planTileDrop([a, b, c], a, { ...a, column: 3 }, true);
  assert.deepEqual(plan.positions.map(({ id, column, row }) => [id, column, row]),
    [['a', 3, 1], ['b', 1, 3], ['c', 1, 1]]);
});
