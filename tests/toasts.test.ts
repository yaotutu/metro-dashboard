import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diffToastEvents } from '../src/lib/dashboard/toasts';
import type { DashboardWidget, QuotaWidget } from '../src/lib/dashboard/widgets';

const account = (fraction: number): QuotaWidget => ({
  kind: 'quota', id: 'magpie:quota:main', span: { columns: 2, rows: 2 }, tone: 'accent',
  title: 'Codex', source: 'Magpie', icon: 'bird',
  windows: [{ id: 'w0', label: '7 天', remainingFraction: fraction }],
});
const metric: DashboardWidget = {
  kind: 'metric', id: 'm', span: { columns: 2, rows: 2 }, title: '调用', primary: { value: '1' },
};

test('crossing into low quota raises one toast with the tile as its target', () => {
  const [event] = diffToastEvents([account(.57)], [account(.23)]);
  assert.equal(event.id, 'low:magpie:quota:main#w0');
  assert.equal(event.title, 'Codex');
  assert.equal(event.icon, 'bird');
  assert.equal(event.tileId, 'magpie:quota:main');
  assert.match(event.text, /7 天余量 23%/);
});

test('a deep drop reports exhaustion instead of the low notice', () => {
  const events = diffToastEvents([account(.3)], [account(.01)]);
  assert.equal(events.length, 1);
  assert.equal(events[0].id, 'exhausted:magpie:quota:main#w0');
  assert.match(events[0].text, /已耗尽/);
});

test('steady states and small wiggles inside low stay quiet', () => {
  assert.deepEqual(diffToastEvents([account(.23)], [account(.2)]), []);
  assert.deepEqual(diffToastEvents([account(.57)], [account(.8)]), []);
  // First appearance and disappearance never fire.
  assert.deepEqual(diffToastEvents([], [account(.1)]), []);
  assert.deepEqual(diffToastEvents([account(.1)], []), []);
});

test('a window that recovers and drops again raises a second toast', () => {
  const first = diffToastEvents([account(.57)], [account(.2)]);
  const recovered = diffToastEvents([account(.2)], [account(.8)]);
  const second = diffToastEvents([account(.8)], [account(.24)]);
  assert.equal(first.length, 1);
  assert.deepEqual(recovered, []);
  assert.equal(second.length, 1);
});

test('only quota windows take part', () => {
  assert.deepEqual(diffToastEvents([metric], [metric]), []);
});
