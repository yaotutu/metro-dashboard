import assert from 'node:assert/strict';
import { test } from 'node:test';
import github from '../plugins/github';
import { appPayloadToManifest } from '../src/lib/protocol/templates';
import { resolveDashboardConfig } from '../src/lib/server/dashboard-config';

test('GitHub star increases announce once without changing tile identity', async (t) => {
  let count = 10;
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(url, 'https://api.github.com/repos/example/project');
    return Response.json({ stargazers_count: count });
  });
  const signal = new AbortController().signal;
  const config = { repo: 'example/project', alias: ' My Project ' };
  const read = async (previous?: NonNullable<ReturnType<typeof appPayloadToManifest>>) => {
    const result = appPayloadToManifest(await github.collect({ signal, config, previous }), { size: 'wide' });
    assert.ok(result);
    return result;
  };
  const first = await read();
  assert.equal(first.tiles[0].notification, undefined);
  assert.equal(first.tiles[0].content.block === 'value' && first.tiles[0].content.caption, 'My Project');
  const withoutAlias = await github.collect({ signal, config: { repo: 'example/project' } });
  assert.equal(withoutAlias.tiles[0].title, 'project');
  assert.equal(first.tiles[0].span.columns, 4);
  count = 11;
  const second = await read(first);
  assert.equal(second.tiles[0].id, first.tiles[0].id);
  assert.match(second.tiles[0].notification?.title ?? '', /^My Project · Stars \+1$/);
  assert.deepEqual((await read(second)).tiles[0].notification, second.tiles[0].notification);
  count = 9;
  assert.deepEqual((await read(second)).tiles[0].notification, second.tiles[0].notification);
  await assert.rejects(github.collect({ signal, config: { repo: 'example/..' } }), /owner\/name/);
});

test('several GitHub repositories can be configured as independent sources', () => {
  const { sources } = resolveDashboardConfig({ sources: [
    { app: 'first', plugin: 'github', config: { repo: 'example/one' } },
    { app: 'second', plugin: 'github', config: { repo: 'example/two', tokenEnv: 'GITHUB_TOKEN' } },
  ] });
  assert.equal(sources.length, 2);
  assert.deepEqual(sources.map(source => source.kind === 'plugin' && source.config?.repo), ['example/one', 'example/two']);
});


test('registered plugin options reject unknown and missing fields', async () => {
  const { validatePluginConfig } = await import('../src/lib/protocol/collection-plugin');
  assert.doesNotThrow(() => validatePluginConfig(github.metadata, { repo: 'example/project' }));
  assert.throws(() => validatePluginConfig(github.metadata, {}), /github: config.repo/);
  assert.throws(() => validatePluginConfig(github.metadata, { repo: 'example/project', token: 'unexpected' }), /unknown config field token/);
});
