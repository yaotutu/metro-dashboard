import assert from 'node:assert/strict';
import { test } from 'node:test';
import photos from '../plugins/photos';
import type { CollectionPlugin } from '@metro-dashboard/plugin-sdk';
import { getPluginSnapshot, subscribePlugin } from '../apps/plugins/src/plugin-feed';
import { pluginLoaders } from '../apps/plugins/src/loaders';

const note = (id: string, text: string) => ({ tiles: [{ id, template: 'note' as const, data: { text } }] });

test('plugin groups share reads, apply policy and retain one stale plugin while another updates', async (t) => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  t.mock.method(console, 'warn', () => {});
  let firstCalls = 0;
  let secondCalls = 0;
  let down = false;
  const addPlugin = (id: string, plugin: CollectionPlugin) => {
    pluginLoaders.set(id, async () => ({ default: plugin }));
    t.after(() => { pluginLoaders.delete(id); });
  };
  addPlugin('first-test', {
    cacheMs: 10,
    async collect() {
      firstCalls++;
      if (down) throw new Error('upstream unavailable');
      return note('one', 'first');
    },
  });
  addPlugin('second-test', {
    cacheMs: 10,
    async collect() { return note('two', `second ${++secondCalls}`); },
    tilePriority: () => -1,
  });

  const readGroup = () => getPluginSnapshot(['first-test', 'second-test'], { name: 'Example', tone: 'petrol', size: 'wide' });
  const concurrent = await Promise.all([readGroup(), readGroup()]);
  assert.deepEqual(concurrent[0], concurrent[1]);
  assert.equal(firstCalls, 1);
  assert.equal(secondCalls, 1);
  assert.equal(concurrent[0]?.degraded, false);
  assert.deepEqual(concurrent[0]?.payload.tiles.map(({ id }) => id), ['two', 'one']);
  assert.ok(concurrent[0]?.payload.tiles.every(({ tone, span }) => tone === 'petrol' && span.columns === 4));

  now += 20;
  down = true;
  const partial = await readGroup();
  assert.equal(partial?.degraded, true);
  assert.equal(partial?.payload.refreshMs, 5_000);
  assert.deepEqual(partial?.payload.tiles.map(({ content }) => content.block === 'text' && content.text), ['second 2', 'first']);
  assert.equal((await getPluginSnapshot(['unknown-test', 'second-test'], {}))?.payload.tiles.length, 1);
  assert.equal(await getPluginSnapshot(['unknown-test'], {}), null);
  now += 5_001;
  down = false;
  assert.equal((await readGroup())?.degraded, false);
});

test('a timed-out plugin is aborted and a successful sibling still supplies data', async (t) => {
  t.mock.method(console, 'warn', () => {});
  let signal: AbortSignal | undefined;
  pluginLoaders.set('timeout-test', async () => ({ default: {
    timeoutMs: 5,
    collect(context) {
      signal = context.signal;
      return new Promise((_resolve, reject) => {
        context.signal.addEventListener('abort', () => reject(context.signal.reason), { once: true });
      });
    },
  } }));
  t.after(() => { pluginLoaders.delete('timeout-test'); });
  pluginLoaders.set('photos', async () => ({ default: photos }));
  t.after(() => pluginLoaders.delete('photos'));
  const result = await getPluginSnapshot(['timeout-test', 'photos'], {});
  assert.equal(signal?.aborted, true);
  assert.equal(result?.degraded, true);
  assert.equal(result?.payload.tiles[0]?.content.block, 'photo');
});

test('a plugin that pushes re-reads its data and tells the viewers', async () => {
  let calls = 0;
  let push: (() => void) | undefined;
  pluginLoaders.set('push-test', async () => ({ default: {
    cacheMs: 60_000,
    async collect() { return note('one', `call ${++calls}`); },
    subscribe(notify) { push = notify; return () => { push = undefined; }; },
  } }));
  const until = async (ready: () => boolean) => {
    const deadline = Date.now() + 3_000;
    while (!ready() && Date.now() < deadline) {
      await new Promise((resolve) => { setTimeout(resolve, 20); });
    }
  };
  const notified: number[] = [];
  const stop = subscribePlugin('push-test', () => { notified.push(Date.now()); });
  try {
    await until(() => push !== undefined);
    assert.ok(push, 'the plugin opened its push channel');
    push?.();
    await until(() => notified.length > 0);
    // 上游一推，看板就收到通知。
    assert.equal(notified.length, 1);
    // 通知之前先重读了数据：墙上看到的是新的。
    const snapshot = await getPluginSnapshot(['push-test'], {});
    assert.equal(snapshot?.payload.tiles[0]?.content.block === 'text' && snapshot.payload.tiles[0].content.text, 'call 1');
    assert.equal(calls, 1);
  } finally {
    stop();
    // 没人看了就关掉上游通道：不留一条没人要的连接。
    assert.equal(push, undefined, 'the push channel closed with the last viewer');
    pluginLoaders.delete('push-test');
  }
});


test('configured plugin subscriptions and snapshots are isolated by source', async (t) => {
  const callbacks = new Map<string, () => void>();
  const counts = new Map<string, number>();
  pluginLoaders.set('configured-test', async () => ({ default: {
    async collect({ config }) {
      const name = String(config?.name);
      const count = (counts.get(name) ?? 0) + 1;
      counts.set(name, count);
      return { tiles: [{ id: 'reading', template: 'stat', data: { value: String(count) } }] };
    },
    subscribe(notify, { config }) {
      const name = String(config?.name);
      callbacks.set(name, notify);
      return () => { callbacks.delete(name); };
    },
  } }));
  t.after(() => { pluginLoaders.delete('configured-test'); });
  const a = { name: 'a' }, b = { name: 'b' };
  await Promise.all([getPluginSnapshot(['configured-test'], {}, a, 'a'), getPluginSnapshot(['configured-test'], {}, b, 'b')]);
  let stopA = () => {};
  const updated = new Promise<void>(resolve => { stopA = subscribePlugin('configured-test', resolve, a, 'a'); });
  const stopB = subscribePlugin('configured-test', () => assert.fail('unrelated source notified'), b, 'b');
  t.after(() => { stopA(); stopB(); });
  await Promise.resolve();
  assert.equal(callbacks.size, 2);
  callbacks.get('a')?.();
  await updated;
  assert.deepEqual([...counts], [['a', 2], ['b', 1]]);
});


test('single-tile declarations never delegate tile identity, geometry or count to collectors', async (t) => {
  const id = 'single-tile-boundary-test';
  pluginLoaders.set(id, async () => ({ default: {
    metadata: { id, supportedSizes: [{ columns: 4, rows: 2 }], config: { bad: { description: 'simulate failure' } } },
    async collect() { throw new Error('wall collector must not run'); },
    async collectTile({ config }) {
      if (config?.bad === 'yes') {
        // @ts-expect-error Multi-tile payloads do not implement the content contract.
        const invalid: NonNullable<CollectionPlugin['collectTile']> = async () => ({ tiles: [{ id: 'intruder' }] });
        return invalid({ signal: new AbortController().signal });
      }
      return { template: 'gauge', title: 'Two accounts', data: { note: 'Separate account quotas' } };
    },
  } }));
  t.after(() => { pluginLoaders.delete(id); });
  for (const bad of [false, true]) {
    const snapshot = await getPluginSnapshot([id], { size: 'wide' }, { bad: bad ? 'yes' : 'no' }, 'declared-tile', true);
    assert.ok(snapshot);
    assert.equal(snapshot.degraded, bad);
    assert.deepEqual(snapshot.payload.tiles.map(({ id, span }) => ({ id, span })), [
      { id: 'tile', span: { columns: 4, rows: 2 } },
    ]);
    assert.equal(snapshot.payload.tiles[0].content.block, bad ? 'text' : 'meters');
  }
});

test('declared sizes survive the feed while a requested unsupported size remains selected', async (t) => {
  const id = 'size-contract-test';
  const supportedSizes = [{ columns: 2, rows: 2 }, { columns: 6, rows: 2 }] as const;
  const plugin: CollectionPlugin & { metadata: { supportedSizes: typeof supportedSizes } } = {
    metadata: { supportedSizes },
    async collect() { return note('unused', 'reading'); },
    async collectTile() { return { template: 'note', data: { text: 'reading' } }; },
  };
  pluginLoaders.set(id, async () => ({ default: plugin }));
  t.after(() => pluginLoaders.delete(id));
  const { parseManifest } = await import('@metro-dashboard/plugin-sdk');
  const { applyLayout } = await import('../src/components/metro/layout');
  const { supportsTileSize, tileDimensionsFor } = await import('../src/components/metro/tile-sizing');

  const snapshot = await getPluginSnapshot([id], { size: 'small' }, undefined, id, true);
  assert.equal(snapshot?.degraded, false);
  const tile = parseManifest(snapshot?.payload)?.tiles[0];
  assert.ok(tile);
  assert.deepEqual(tile.supportedSizes, supportedSizes);
  assert.deepEqual(tile.sizeOptions?.map(option => option.span), [supportedSizes[0], supportedSizes[1], { columns: 4, rows: 4 }, { columns: 12, rows: 4 }]);
  assert.equal(supportsTileSize(tile.supportedSizes, tile.span), false);
  const [saved] = applyLayout([tile], { order: [], spans: { [tile.id]: { columns: 6, rows: 2 } } });
  assert.equal(supportsTileSize(saved.supportedSizes, tileDimensionsFor(saved.span, 'portrait')), false);
  assert.equal(supportsTileSize(saved.supportedSizes, tileDimensionsFor(saved.span, 'landscape')), true);
  const [unsupported] = applyLayout([tile], { order: [], spans: { [tile.id]: { columns: 1, rows: 2 } } });
  assert.deepEqual(unsupported.span, { columns: 1, rows: 2 });
});
