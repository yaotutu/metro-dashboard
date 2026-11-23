import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_SOURCES } from '../src/lib/protocol/manifest';
import { resolveDashboardConfig, resolveSourceUrl } from '../src/lib/server/dashboard-config';

const COLLECTOR_URL = 'http://legacy-source.test/manifest';

test('a missing or malformed config falls back to the previous valid wall', () => {
  const lastGood = resolveDashboardConfig({ sources: [{ app: 'quota', plugins: ['magpie', 'google'], mode: 'page' }] });
  for (const bad of [null, 'x', 42, {}, { sources: 'nope' }, { sources: [{}] }]) {
    assert.equal(resolveDashboardConfig(bad, lastGood), lastGood);
  }
  assert.deepEqual(resolveDashboardConfig(null), { title: '大模型额度仪表盘', sources: [] });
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
      { app: 'quota', url: COLLECTOR_URL, mode: 'page' },
      { url: 'http://nas:8080/tile.json' },               // no mode → tile: forgetting must not replace the wall
      { url: '/examples/hello-manifest.js', mode: 'tile' },
      { url: 'javascript:alert(1)' },                     // not http(s)/path → dropped
      { url: 'http://nas:8080/tile.json' },               // duplicate url → first wins
    ],
  });
  assert.equal(config.title, '我的墙');
  assert.deepEqual(config.sources.map(({ url, mode, format }) => [url, mode, format]), [
    [COLLECTOR_URL, 'page', 'json'],          // page sources form the base, listed order
    ['http://nas:8080/tile.json', 'tile', 'json'],        // bricks follow
    ['/examples/hello-manifest.js', 'tile', 'js'],
  ]);
  assert.equal(config.sources[0].id, 'quota');            // historical id → saved arrangements survive
  assert.notEqual(config.sources[1].id, config.sources[2].id);
});

test('plugin sources can be enabled alone or grouped under the original source ID', () => {
  const config = resolveDashboardConfig({ sources: [
    { plugin: 'photos' },
    { app: 'quota', mode: 'page', plugins: ['magpie', 'google', 'magpie'] },
    { app: 'mixed', plugin: 'bad', url: '/bad' },
    { app: 'traversal', plugin: '../bad' },
    { plugins: ['anonymous-group'] },
    { app: 'duplicate', plugin: 'photos' },
  ] });
  assert.deepEqual(config.sources.map(({ id, format, plugins }) => [id, format, plugins]), [
    ['quota', 'json', ['magpie', 'google']], ['photos', 'json', ['photos']],
  ]);
});

test('config floods are capped', () => {
  const config = resolveDashboardConfig({
    sources: Array.from({ length: MAX_SOURCES + 10 }, (_, i) => ({ url: `/api/${i}` })),
  });
  assert.equal(config.sources.length, MAX_SOURCES);
});

test('registered apps carry a stable id and presentation policy', () => {
  const config = resolveDashboardConfig({
    sources: [
      { app: 'quota', url: COLLECTOR_URL, mode: 'page' },
      { app: 'nas', name: 'NAS 服务器', url: 'http://nas:8080/tiles.json', tone: 'petrol', size: 'wide' },
      { app: 'nas', url: 'http://nas:8080/other.json' },          // duplicate app id → dropped
      { app: 'bad id!', url: 'http://x/1' },                      // invalid app id → dropped
      { app: 'nas2', url: 'http://x/2', tone: 'neon', size: 'constructor' }, // inherited size name → ignored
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
