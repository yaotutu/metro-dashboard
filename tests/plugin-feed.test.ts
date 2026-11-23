import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CollectionPlugin } from '../src/lib/protocol/collection-plugin';
import { getPluginSnapshot } from '../src/lib/server/plugin-feed';
import { pluginLoaders } from '../src/lib/server/plugins.generated';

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
  const result = await getPluginSnapshot(['timeout-test', 'photos'], {});
  assert.equal(signal?.aborted, true);
  assert.equal(result?.degraded, true);
  assert.equal(result?.payload.tiles[0]?.content.block, 'photo');
});
