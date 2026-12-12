import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EXHAUSTED_THRESHOLD, LOW_THRESHOLD, diffToastEvents } from '../src/lib/dashboard/toasts';
import { mergeTiles, payloadToManifest } from '../src/lib/dashboard/manifests';
import { resolvePushedTile } from '../apps/plugins/src/push-tiles';
import type { TileNotification, TileSpec } from '@metro-dashboard/plugin-sdk';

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

test('plain non-meter tiles and first-seen meters stay quiet', () => {
  assert.equal(diffToastEvents([], [meters('new', .1)]).length, 0);
  assert.equal(diffToastEvents([values('v')], [values('v')]).length, 0);
});

test('a notice rides with the tile through the feed and announces on a changed id', () => {
  const source = { id: 'queue' };
  const raw = { id: 'display', template: 'note', title: '候诊叫号', data: { text: '正常' } };
  const notice = { id: 'rules-2', kind: 'info', title: '叫号规则已更新' } as const;
  const previous = mergeTiles(source.id, undefined, payloadToManifest({ tiles: [raw] }, source).tiles);
  const update = { ...raw, data: { text: notice.title }, notification: notice };
  const manifest = payloadToManifest({ tiles: [update] }, source);
  const next = mergeTiles(source.id, previous, payloadToManifest(manifest, source).tiles);
  assert.deepEqual(next[0].notification, notice);
  assert.deepEqual(next[0].content, { block: 'text', title: '候诊叫号', text: notice.title });
  assert.deepEqual(diffToastEvents(previous, next), [{
    id: 'notification:queue:display:rules-2', icon: 'info', title: notice.title, text: '更新', passive: true,
  }]);
  assert.deepEqual(diffToastEvents([], next), []);
  const reread = mergeTiles(source.id, next, payloadToManifest(manifest, source).tiles);
  assert.equal(reread[0], next[0]);
  assert.deepEqual(diffToastEvents(next, reread), []);
  const reworded = [{ ...next[0], notification: { ...notice, title: '更新文案' } }];
  assert.deepEqual(diffToastEvents(next, reworded), []);
});

test('tile notifications distinguish alerts from explicit recoveries', () => {
  const tile = values('display');
  const event = (id: string, kind: TileNotification['kind']) => ({ ...tile, notification: { id, kind, title: id } });
  const warning = event('delayed', 'warning');
  const critical = event('offline', 'critical');
  const recovered = event('back-online', 'recovered');
  assert.equal(diffToastEvents([tile], [warning])[0].severity, 'warning');
  assert.equal(diffToastEvents([warning], [critical])[0].severity, 'critical');
  assert.deepEqual(diffToastEvents([critical], [tile]), []);
  const [recovery] = diffToastEvents([critical], [recovered]);
  assert.equal(recovery.icon, 'info');
  assert.equal(recovery.severity, undefined);
  assert.equal(recovery.text, '已恢复');
});

test('push carries a validated notification on its reserved tile', () => {
  const slot = { id: 'display', template: 'note' } as const;
  const notification = { id: 'rules-2', kind: 'info', title: '规则已更新' };
  const body = { id: 'another-tile', data: { text: '新版规则' }, notification };
  const tile = resolvePushedTile(slot, body);
  assert.equal(tile.id, 'display');
  assert.deepEqual(tile.notification, notification);
  assert.throws(() => resolvePushedTile(slot, { ...body, notification: { ...notification, kind: 'other' } }), { status: 400 });
  const manifest = payloadToManifest({ version: 1, tiles: [{ ...tile, notification: { ...notification, id: '' } }] }, { id: 'push' });
  assert.equal(manifest.tiles.length, 1);
  assert.equal(manifest.tiles[0].notification, undefined);
});

test('LOW_THRESHOLD defaults stay as documented', () => {
  assert.equal(LOW_THRESHOLD, 0.25);
  assert.equal(EXHAUSTED_THRESHOLD, 0.02);
});
