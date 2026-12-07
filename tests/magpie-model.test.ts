import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appPayloadToManifest } from '../src/lib/protocol/templates';
import magpie from '../plugins/magpie';

test('Magpie selects a configured model without assuming built-in account names', async (t) => {
  t.mock.method(globalThis, 'fetch', async (input: string) => {
    const path = new URL(input).pathname;
    if (path === '/v1/models') return Response.json({ data: [
      { id: 'custom/vendor/model', owned_by: 'custom' },
      { id: 'another/model', owned_by: 'another' },
      { id: 'auto/model', owned_by: 'custom' },
      { id: 'multiple/model', owned_by: 'multiple' },
    ] });
    if (path === '/v1/magpie/accounts') return Response.json({ data: [
      { id: 'custom-id', provider: 'custom' },
      { id: 'second', provider: 'multiple', user: 'b' },
      { id: 'first', provider: 'multiple', user: 'a' },
      { id: 'unmatched', provider: 'multiple', user: 'c' },
    ] });
    assert.equal(path, '/v1/magpie/quotas');
    return Response.json({ data: [
      { provider: 'another', balance: 'unrelated' },
      { provider: 'custom', balance: '30 credits' },
      { provider: 'multiple', user: 'a', balance: '10 credits' },
      { provider: 'multiple', user: 'b', balance: '20 credits' },
    ] });
  });
  const collect = (modelId?: string, accountId?: string) => magpie.collectTile({
    signal: new AbortController().signal, config: { modelId, accountId },
  });
  assert.match(String((await collect('custom/vendor/model')).data.note), /共享额度；30 credits/);
  assert.match(String((await collect('multiple/model', 'second')).data.note), /共享额度；20 credits/);
  assert.match(String((await collect(undefined, 'first')).data.note), /10 credits/);
  assert.match(String((await collect('multiple/model', 'custom-id')).data.note), /不属于/);
  const all = await collect('multiple/model');
  assert.equal(all.template, 'gauge');
  assert.equal(all.data.note, '账号共享额度');
  assert.match(JSON.stringify(all.data.groups), /20 credits.*10 credits.*无法将/);
  const parsed = appPayloadToManifest({ tiles: [{ id: 'tile', ...all }] })!.tiles[0].content;
  assert.equal(parsed.block, 'meters');
  assert.deepEqual(parsed.groups, all.data.groups);
  for (const modelId of ['missing/model', 'auto/model']) {
    const [tile] = appPayloadToManifest({ tiles: [{ id: 'tile', ...await collect(modelId) }] }, { size: 'wide' })!.tiles;
    assert.deepEqual(tile.span, { columns: 4, rows: 2 });
    assert.equal(tile.content.block, 'meters');
    assert.ok(tile.content.note);
    assert.deepEqual(tile.content.items, []);
  }
});
