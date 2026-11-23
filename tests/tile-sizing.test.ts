import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clusterDimensions, sizeChoicesFor, tileDimensionsFor } from '../src/components/metro/tile-sizing';
import { templateSizeOptions } from '../src/lib/protocol/templates';
import { tileSizes } from '../src/components/metro/types';

const { small, square, wide, tall } = tileSizes;

test('effective dimensions cap only the fixed axis after selecting the compact span', () => {
  const span = { columns: 6, rows: 8, compact: { columns: 5, rows: 1 } };
  assert.deepEqual(tileDimensionsFor(span, 'portrait'), { columns: 4, rows: 8 });
  assert.deepEqual(tileDimensionsFor(span, 'compact-portrait'), { columns: 4, rows: 1 });
  assert.deepEqual(tileDimensionsFor(span, 'landscape'), { columns: 6, rows: 4 });
});

test('stats group uses available columns and rows with optional column limits', () => {
  for (const span of [small, square, wide, tall]) {
    assert.deepEqual(clusterDimensions(span, 'portrait'), span);
    assert.deepEqual(clusterDimensions(span, 'landscape'), span);
  }
  const span = { ...wide, compact: small };
  assert.deepEqual(clusterDimensions(span, 'compact-portrait', 2, 3), small);
  assert.deepEqual(clusterDimensions(span, 'landscape', 2, 3), square);
  assert.deepEqual(clusterDimensions(wide, 'compact-portrait', 2, 4), wide);
  assert.deepEqual(clusterDimensions(wide, 'portrait', undefined, 2), wide);
});

test('the picker offers all distinct shapes on the current axis and preserves the active span', () => {
  const extraWide = { columns: 6, rows: 2 };
  const options = templateSizeOptions(extraWide);
  const portrait = sizeChoicesFor(options, extraWide, 'compact-portrait');
  const landscape = sizeChoicesFor(options, extraWide, 'landscape');
  assert.equal(portrait.length, 18);
  assert.equal(landscape.length, 18);
  assert.ok(portrait.some(({ size }) => size === '4×6'));
  assert.ok(!portrait.some(({ size }) => size === '6×2'));
  assert.ok(landscape.some(({ size }) => size === '6×4'));
  assert.deepEqual(portrait.filter(({ active }) => active).map(({ size, option }) => [size, option.span]), [['4×2', extraWide]]);
  assert.deepEqual(sizeChoicesFor(options, square, 'portrait').find(({ size }) => size === '4×2')?.option.span, wide);
});
