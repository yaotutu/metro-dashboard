import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EXHAUSTED_THRESHOLD, LOW_THRESHOLD, diffToastEvents } from '../src/lib/dashboard/toasts';
import type { TileSpec } from '../src/lib/protocol/manifest';

const span = { columns: 2, rows: 2 };
const meters = (id: string, value: number, lowAt?: number): TileSpec => ({
  id, span,
  content: { block: 'meters', title: '账号', source: '平台', icon: 'bird', items: [{ id: 'w', label: '7 天', value, ...(lowAt != null ? { lowAt } : {}), resetsAt: '2026-11-22T00:00:00Z' }] },
});
const values = (id: string): TileSpec => ({
  id, span, content: { block: 'value', value: '42', caption: id },
});

test('a meter crossing into low raises one toast, once per crossing', () => {
  const events = diffToastEvents([meters('a', .57)], [meters('a', .2)]);
  assert.equal(events.length, 1);
  assert.equal(events[0].icon, 'bird');
  assert.equal(events[0].tileId, 'a');
  assert.ok(events[0].text.includes('余量偏低'));
  // Steady low stays quiet; recovery and re-crossing raises again.
  assert.equal(diffToastEvents([meters('a', .2)], [meters('a', .19)]).length, 0);
  assert.equal(diffToastEvents([meters('a', .2)], [meters('a', .8)]).length, 0);
  assert.equal(diffToastEvents([meters('a', .8)], [meters('a', .1)]).length, 1);
});

test('exhausted beats low on a deep drop', () => {
  const events = diffToastEvents([meters('a', .57)], [meters('a', EXHAUSTED_THRESHOLD / 2)]);
  assert.equal(events.length, 1);
  assert.ok(events[0].text.includes('已耗尽'));
});

test('each meter item carries its own threshold from the manifest', () => {
  const events = diffToastEvents([meters('a', .7, .6)], [meters('a', .55, .6)]);
  assert.equal(events.length, 1); // below its own 0.6 bar even though above the default 0.25
  assert.equal(diffToastEvents([meters('a', .5, .6)], [meters('a', .55, .6)]).length, 0); // already below its own bar
  assert.equal(diffToastEvents([meters('a', .5, .6)], [meters('a', .7, .6)]).length, 0); // recovery stays quiet
});

test('non-meter tiles and new tiles never toast', () => {
  assert.equal(diffToastEvents([], [meters('new', .1)]).length, 0);
  assert.equal(diffToastEvents([values('v')], [values('v')]).length, 0);
});

test('LOW_THRESHOLD defaults stay as documented', () => {
  assert.equal(LOW_THRESHOLD, 0.25);
  assert.equal(EXHAUSTED_THRESHOLD, 0.02);
});
