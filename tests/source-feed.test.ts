import assert from 'node:assert/strict';
import { mkdtemp, rename, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { getSourceSnapshot } from '../apps/plugins/src/source-feed';

test('registered feeds share requests, keep stale data on failure, and invalidate on URL change', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'metro-proxy-'));
  const file = join(dir, 'wall.json');
  const previousPath = process.env.DASHBOARD_CONFIG;
  process.env.DASHBOARD_CONFIG = file;
  t.after(async () => {
    if (previousPath === undefined) delete process.env.DASHBOARD_CONFIG;
    else process.env.DASHBOARD_CONFIG = previousPath;
    await rm(dir, { recursive: true, force: true });
  });

  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const payload = { version: 1, tiles: [] };
  const urls: string[] = [];
  let upstreamDown = false;
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    urls.push(url);
    return upstreamDown ? new Response(null, { status: 503 }) : Response.json({ payload, degraded: false });
  });

  const register = async (url: string) => {
    const temp = `${file}.${urls.length}.tmp`;
    await writeFile(temp, JSON.stringify({ sources: [{ app: 'test', url }] }));
    const changedAt = new Date(now);
    await utimes(temp, changedAt, changedAt);
    await rename(temp, file);
  };
  await register('/examples/test.json');
  assert.equal(await getSourceSnapshot('unregistered', 'json'), null);
  assert.equal(await getSourceSnapshot('test', 'js'), null);
  assert.deepEqual(urls, []);

  const snapshots = await Promise.all(Array.from({ length: 6 }, () => getSourceSnapshot('test', 'json')));
  assert.deepEqual(urls, ['http://127.0.0.1:17342/examples/test.json']);
  assert.deepEqual(snapshots[0]?.payload, payload);
  assert.equal(snapshots[0]?.degraded, false);
  assert.ok(snapshots.every((snapshot) => snapshot === snapshots[0]));

  upstreamDown = true;
  assert.equal(await getSourceSnapshot('test', 'json'), snapshots[0]);
  assert.equal(urls.length, 1);
  now += 5_100;
  const stale = await getSourceSnapshot('test', 'json');
  assert.deepEqual(stale?.payload, payload);
  assert.equal(stale?.degraded, true);
  assert.equal(urls.length, 2);

  // Same app identity, different URL. Do not serve the previous backend's data.
  await register('https://example.test/new.json');
  assert.equal(await getSourceSnapshot('test', 'json'), null);
  assert.equal(urls.at(-1), 'https://example.test/new.json');
  upstreamDown = false;
  now += 5_100;
  assert.equal((await getSourceSnapshot('test', 'json'))?.degraded, false);
});
