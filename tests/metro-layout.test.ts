import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyLayout, loadSaved, moveId } from '../src/components/metro/layout';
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
