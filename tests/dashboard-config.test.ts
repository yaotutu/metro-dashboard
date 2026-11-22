import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_LLM_COLLECTOR_URL, MAX_CONFIG_SOURCES, resolveDashboardConfig, resolveSourceUrl } from '../src/lib/server/dashboard-config';

test('a missing or malformed config falls back to the default wall, never a blank page', () => {
  for (const bad of [null, 'x', 42, {}, { sources: 'nope' }, { sources: [{}] }]) {
    const config = resolveDashboardConfig(bad);
    assert.deepEqual(config.sources.map(({ url }) => url), [DEFAULT_LLM_COLLECTOR_URL]);
    assert.equal(config.sources[0].mode, 'page');
  }
  assert.equal(resolveDashboardConfig(null).title, '大模型额度仪表盘');
});

test('an explicitly empty configuration keeps the player independent', () => {
  assert.deepEqual(resolveDashboardConfig({ sources: [], title: 'Independent' }), {
    title: 'Independent', sources: [],
  });
});

test('site-relative sources resolve against the player process', () => {
  assert.equal(resolveSourceUrl('/examples/nas-app.json').href, 'http://127.0.0.1:17342/examples/nas-app.json');
  const config = resolveDashboardConfig({ sources: [
    { app: 'local', url: '/examples/hello-manifest.js?version=1' },
    { app: 'implicitHost', url: '//elsewhere.example/app.json' },
    { app: 'invalid', url: 'http://' },
  ] });
  assert.deepEqual(config.sources.map(({ id, format }) => [id, format]), [['local', 'js']]);
});

test('entries resolve mode, id and format; unmarked entries are additive bricks', () => {
  const config = resolveDashboardConfig({
    title: '我的墙',
    sources: [
      { app: 'quota', url: DEFAULT_LLM_COLLECTOR_URL, mode: 'page' },
      { url: 'http://nas:8080/tile.json' },               // no mode → tile: forgetting must not replace the wall
      { url: '/examples/hello-manifest.js', mode: 'tile' },
      { url: 'javascript:alert(1)' },                     // not http(s)/path → dropped
      { url: 'http://nas:8080/tile.json' },               // duplicate url → first wins
    ],
  });
  assert.equal(config.title, '我的墙');
  assert.deepEqual(config.sources.map(({ url, mode, format }) => [url, mode, format]), [
    [DEFAULT_LLM_COLLECTOR_URL, 'page', 'json'],          // page sources form the base, listed order
    ['http://nas:8080/tile.json', 'tile', 'json'],        // bricks follow
    ['/examples/hello-manifest.js', 'tile', 'js'],
  ]);
  assert.equal(config.sources[0].id, 'quota');            // historical id → saved arrangements survive
  assert.notEqual(config.sources[1].id, config.sources[2].id);
});

test('config floods are capped', () => {
  const config = resolveDashboardConfig({
    sources: Array.from({ length: MAX_CONFIG_SOURCES + 10 }, (_, i) => ({ url: `/api/${i}` })),
  });
  assert.equal(config.sources.length, MAX_CONFIG_SOURCES);
});

test('registered apps carry a stable id and presentation policy', () => {
  const config = resolveDashboardConfig({
    sources: [
      { app: 'quota', url: DEFAULT_LLM_COLLECTOR_URL, mode: 'page' },
      { app: 'nas', name: 'NAS 服务器', url: 'http://nas:8080/tiles.json', tone: 'petrol', size: 'wide' },
      { app: 'nas', url: 'http://nas:8080/other.json' },          // duplicate app id → dropped
      { app: 'bad id!', url: 'http://x/1' },                      // invalid app id → dropped
      { app: 'nas2', url: 'http://x/2', tone: 'neon', size: 'mega' }, // unknown tone/size → dropped, entry kept
    ],
  });
  assert.deepEqual(config.sources.map(({ id }) => id), ['quota', 'nas', 'nas2']);
  const nas = config.sources[1];
  assert.equal(nas.name, 'NAS 服务器');
  assert.equal(nas.tone, 'petrol');
  assert.equal(nas.size, 'wide');
  assert.equal(config.sources[2].tone, undefined);
  assert.equal(config.sources[2].size, undefined);
});
