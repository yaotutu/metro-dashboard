import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tileSizes } from '../src/components/metro/types';
import { meterPresentation } from '../src/components/tile-views/built-in/meters/meter-presentation';
import { parseManifest } from '../src/lib/protocol/manifest';
import { appPayloadToManifest } from '../src/lib/protocol/templates';

const items = Array.from({ length: 7 }, (_, index) => ({ id: `w${index}`, label: `额度 ${index + 1}`, value: .8 - index / 10 }));

test('meter presentation keeps source priority and fits the configured shape', () => {
  const { small, square, wide, tall, large } = tileSizes;
  const cases = [
    [small, 1, false, false],
    [square, 2, false, true],
    [wide, 2, true, true],
    [tall, 4, false, true],
    [large, 4, true, true],
    [{ columns: 1, rows: 4 }, 2, false, false],
    [{ columns: 4, rows: 1 }, 2, false, false],
  ] as const;
  for (const [size, count, showBalance, showUsed] of cases) {
    const view = meterPresentation({ items, balance: ' 30 credits ' }, size);
    assert.deepEqual(view.items, items.slice(0, count));
    assert.equal(view.balance, showBalance ? '30 credits' : undefined);
    assert.equal(view.showUsed, showUsed);
  }
  assert.deepEqual(meterPresentation({ items }, wide).items, items.slice(0, 4));
  assert.equal(items.length, 7, 'presentation does not truncate the source snapshot');
});

test('meter presentation keeps a balance-only tile and treats a blank balance as absent', () => {
  assert.equal(meterPresentation({ items: [], balance: '10 credits' }, tileSizes.small).balance, '10 credits');
  const noBalance = meterPresentation({ items, balance: '  ' }, tileSizes.wide);
  assert.equal(noBalance.balance, undefined);
  assert.equal(noBalance.items.length, 4);
});

test('both input formats normalize partial meter data without inventing a value', () => {
  const fromApp = (data: Record<string, unknown>) => appPayloadToManifest({ tiles: [
    { id: 'quota', template: 'gauge', title: 'Quota', data },
  ] }, { name: 'Example' })?.tiles[0]?.content;
  const fromManifest = (data: Record<string, unknown>) => parseManifest({ version: 1, tiles: [
    { id: 'quota', span: 'square', content: { block: 'meters', title: 'Quota', source: 'Example', icon: 'gauge', ...data } },
  ] })?.tiles[0]?.content;
  const balanceOnly = { balance: ' 10 credits ' };
  assert.deepEqual(fromApp(balanceOnly), { block: 'meters', title: 'Quota', source: 'Example', icon: 'gauge', items: [], balance: '10 credits' });
  assert.deepEqual(fromManifest(balanceOnly), fromApp(balanceOnly));
  assert.equal(fromApp({ balance: '  ' }), undefined);
  assert.equal(fromManifest({ balance: '  ' }), undefined);

  const source = { items: [{ id: 'bad', value: NaN }, { id: 'a', label: 'Daily', value: 1.4 }, { id: 'b', label: 'Weekly', value: -.1 }] };
  assert.deepEqual(fromManifest(source), fromApp(source));
  const normalized = fromApp(source);
  assert.ok(normalized?.block === 'meters');
  assert.deepEqual(normalized.items, [{ id: 'a', label: 'Daily', value: 1 }, { id: 'b', label: 'Weekly', value: 0 }]);
});
