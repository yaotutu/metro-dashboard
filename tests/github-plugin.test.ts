import assert from 'node:assert/strict';
import { test } from 'node:test';
import github from '../plugins/github';
import { appPayloadToManifest } from '@metro-dashboard/plugin-sdk';
import { resolveDashboardConfig } from '../apps/plugins/src/dashboard-config';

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

test('GitHub repository URLs and owner/name resolve to the same repository', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(url, 'https://api.github.com/repos/yaotutu/nanobot-android');
    return Response.json({ stargazers_count: 12 });
  });
  const signal = new AbortController().signal;
  for (const repo of ['yaotutu/nanobot-android', ' https://github.com/yaotutu/nanobot-android ', 'https://github.com/yaotutu/nanobot-android/']) {
    const result = await github.collect({ signal, config: { repo } });
    assert.equal(result.tiles[0].title, 'nanobot-android');
  }
  for (const repo of ['https://github.com.example/yaotutu/nanobot-android', 'https://github.com/yaotutu/nanobot-android/issues']) {
    await assert.rejects(github.collect({ signal, config: { repo } }), /owner\/name/);
  }
  assert.equal(fetch.mock.callCount(), 3);
});

test('GitHub uses the service token without a tile credential field', async (t) => {
  const previous = process.env.GITHUB_TOKEN;
  process.env.GITHUB_TOKEN = 'test-service-token';
  t.after(() => {
    if (previous === undefined) delete process.env.GITHUB_TOKEN;
    else process.env.GITHUB_TOKEN = previous;
  });
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    assert.equal(new Headers(init.headers).get('authorization'), 'Bearer test-service-token');
    return new Response(null, { status: 403, headers: { 'x-ratelimit-remaining': '0' } });
  });
  await assert.rejects(github.collect({ signal: new AbortController().signal, config: { repo: 'example/project' } }), /请求额度已用完/);
});


test('several GitHub repositories can be configured as independent sources', () => {
  const { sources } = resolveDashboardConfig({ sources: [
    { app: 'first', plugin: 'github', config: { repo: 'example/one' } },
    { app: 'second', plugin: 'github', config: { repo: 'example/two' } },
  ] });
  assert.equal(sources.length, 2);
  assert.deepEqual(sources.map(source => source.kind === 'plugin' && source.config?.repo), ['example/one', 'example/two']);
});


test('registered plugin options reject unknown and missing fields', async () => {
  const { validatePluginConfig } = await import('@metro-dashboard/plugin-sdk');
  assert.doesNotThrow(() => validatePluginConfig(github.metadata, { repo: 'example/project' }));
  assert.throws(() => validatePluginConfig(github.metadata, {}), /github: config.repo/);
  assert.throws(() => validatePluginConfig(github.metadata, { repo: 'example/project', token: 'unexpected' }), /unknown config field token/);
});

test('declared form types validate numbers and fixed choices on the server', async () => {
  const { validatePluginConfig } = await import('@metro-dashboard/plugin-sdk');
  const metadata = {
    ...github.metadata,
    config: {
      latitude: { type: 'number' as const, label: '纬度', description: 'Degrees', min: -90, max: 90 },
      period: { type: 'select' as const, label: '周期', description: 'Period', choices: [{ value: 'day', label: '一天' }] },
    },
  };
  assert.doesNotThrow(() => validatePluginConfig(metadata, { latitude: '31.23', period: 'day' }));
  for (const latitude of ['91', '0x12', 'Infinity']) {
    assert.throws(() => validatePluginConfig(metadata, { latitude }), /纬度/);
  }
  assert.throws(() => validatePluginConfig(metadata, { period: 'week' }), /周期/);
});
