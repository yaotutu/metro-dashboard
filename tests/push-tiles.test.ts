import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import push from '../apps/plugins/src/builtins/push';
import {
  findPushSlot, PushError, readPushSlots, recordIsFresh, resolvePushedTile, verifyPushToken,
  type PushRecord, type PushTileSlot,
} from '../apps/plugins/src/push-tiles';

async function withPushFiles(fn: (dir: string) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), 'metro-push-'));
  const oldTiles = process.env.PUSH_TILES_CONFIG;
  const oldState = process.env.PUSH_STATE_FILE;
  process.env.PUSH_TILES_CONFIG = join(dir, 'push-tiles.json');
  process.env.PUSH_STATE_FILE = join(dir, 'push-state.json');
  try {
    await fn(dir);
  } finally {
    if (oldTiles === undefined) delete process.env.PUSH_TILES_CONFIG;
    else process.env.PUSH_TILES_CONFIG = oldTiles;
    if (oldState === undefined) delete process.env.PUSH_STATE_FILE;
    else process.env.PUSH_STATE_FILE = oldState;
    await rm(dir, { recursive: true, force: true });
  }
}

const slotOf = (dir: string, json: unknown): Promise<void> =>
  writeFile(join(dir, 'push-tiles.json'), JSON.stringify(json));

test('slot definitions keep appearance defaults and drop invalid entries', async () => {
  await withPushFiles(async (dir) => {
    await slotOf(dir, {
      tiles: [
        { id: 'deploy', token: 'dev-token', template: 'stat', title: '部署状态', span: 'wide', tone: 'petrol' },
        { id: 'deploy' },                       // duplicate id → dropped
        { id: 'bad id with spaces', token: 'x' }, // invalid id → dropped
        { token: 'no-id' },                     // missing id → dropped
        { id: 'ci', tokenEnv: 'PUSH_TOKEN_CI', staleAfterMs: 60_000 },
        { id: 'bogus', token: 'x', template: 'nope', tone: 'neon', span: 'huge' }, // unknown values dropped
      ],
    });
    const slots = readPushSlots();
    assert.deepEqual(slots.map(({ id }) => id), ['deploy', 'ci', 'bogus']);
    const [deploy, ci, bogus] = slots;
    assert.equal(deploy.template, 'stat');
    assert.equal(deploy.title, '部署状态');
    assert.deepEqual(deploy.span, { columns: 4, rows: 2 });
    assert.equal(deploy.tone, 'petrol');
    assert.equal(ci.tokenEnv, 'PUSH_TOKEN_CI');
    assert.equal(ci.staleAfterMs, 60_000);
    assert.equal(bogus.template, undefined);
    assert.equal(bogus.tone, undefined);
    assert.equal(bogus.span, undefined);
    assert.equal(findPushSlot('deploy')?.id, 'deploy');
    assert.equal(findPushSlot('ghost'), undefined);
  });
});

test('a missing slot file resolves to no slots and no slot verifies without a secret', async () => {
  await withPushFiles(async () => {
    assert.deepEqual(readPushSlots(), []);
    const bare: PushTileSlot = { id: 'deploy' };
    assert.equal(verifyPushToken(bare, 'anything'), false);
  });
});

test('bearer verification checks plaintext tokens and tokenEnv, rejecting mismatches', async () => {
  await withPushFiles(async () => {
    process.env.PUSH_TOKEN_CI = 'env-secret';
    const plain: PushTileSlot = { id: 'a', token: 'plain-secret' };
    assert.equal(verifyPushToken(plain, 'plain-secret'), true);
    assert.equal(verifyPushToken(plain, 'plain-secret '), false);
    assert.equal(verifyPushToken(plain, 'env-secret'), false);
    assert.equal(verifyPushToken(plain, null), false);
    const fromEnv: PushTileSlot = { id: 'b', tokenEnv: 'PUSH_TOKEN_CI' };
    assert.equal(verifyPushToken(fromEnv, 'env-secret'), true);
    assert.equal(verifyPushToken(fromEnv, 'plain-secret'), false);
    const missingEnv: PushTileSlot = { id: 'c', tokenEnv: 'PUSH_TOKEN_MISSING' };
    assert.equal(verifyPushToken(missingEnv, 'x'), false);
  });
});

test('a push resolves over slot defaults and validates data against the chosen template', async () => {
  await withPushFiles(async (dir) => {
    await slotOf(dir, { tiles: [{ id: 'deploy', token: 't', template: 'stat', title: '部署状态', span: 'wide' }] });
    const slot = findPushSlot('deploy')!;

    const bodyOnly = resolvePushedTile(slot, { template: 'gauge', data: { items: [{ label: '本周', value: 0.87 }] } });
    assert.equal(bodyOnly.content.block, 'meters');
    assert.deepEqual(bodyOnly.span, { columns: 4, rows: 2 }); // body wins on template, slot default fills span
    assert.equal(bodyOnly.content.title, '部署状态'); // slot default title fills in

    const bareTitle = resolvePushedTile({ id: 'bare', template: 'stat' }, { data: { value: '1' } });
    assert.equal(bareTitle.content.block, 'value');
    assert.equal(bareTitle.content.caption, 'bare'); // slot id is the last-resort title

    const defaultsOnly = resolvePushedTile(slot, { data: { value: '42', unit: 'ms' } });
    assert.equal(defaultsOnly.content.block, 'value');
    assert.deepEqual(defaultsOnly.span, { columns: 4, rows: 2 }); // slot default span kept
    assert.ok(defaultsOnly.sizeOptions?.some((option) => option.span.columns === 4 && option.span.rows === 2));

    const withTone = resolvePushedTile(slot, { data: { value: '42' }, tone: 'crimson', span: 'small' });
    assert.equal(withTone.tone, 'crimson');
    assert.deepEqual(withTone.span, { columns: 1, rows: 1 });

    assert.throws(() => resolvePushedTile(slot, { data: { value: '42' }, template: 'nope' }),
      (error: unknown) => error instanceof PushError && error.status === 400 && /未知模板/.test(error.message));
    assert.throws(() => resolvePushedTile(slot, { template: 'stat', data: { nope: 1 } }),
      (error: unknown) => error instanceof PushError && /stat/.test(error.message));
    assert.throws(() => resolvePushedTile({ id: 'bare' }, { data: { value: '1' } }),
      (error: unknown) => error instanceof PushError && /template/.test(error.message));
    assert.throws(() => resolvePushedTile(slot, ['not-an-object']),
      (error: unknown) => error instanceof PushError && error.status === 400);
  });
});

test('records fresh within staleAfterMs stay visible and older ones drop', async () => {
  const slot: PushTileSlot = { id: 'deploy', staleAfterMs: 60_000 };
  const now = Date.parse('2026-11-23T12:00:00Z');
  const fresh: PushRecord = { tile: {} as never, updatedAt: '2026-11-23T11:59:30Z' };
  const stale: PushRecord = { tile: {} as never, updatedAt: '2026-11-23T11:58:00Z' };
  assert.equal(recordIsFresh(slot, fresh, now), true);
  assert.equal(recordIsFresh(slot, stale, now), false);
  assert.equal(recordIsFresh({ id: 'no-stale' }, stale, now), true);
});

test('the push plugin tells the wall as soon as a tile lands', async () => {
  await withPushFiles(async (dir) => {
    const plugin = (await import('../apps/plugins/src/builtins/push')).default;
    let notified = 0;
    const stop = plugin.subscribe?.(() => { notified += 1; });
    assert.ok(stop, 'the push plugin has a push channel');
    try {
      await writeFile(join(dir, 'push-state.json'), JSON.stringify({
        deploy: { tile: { id: 'deploy', span: { columns: 1, rows: 1 }, content: { block: 'value', title: '部署', value: '1' } }, updatedAt: new Date().toISOString() },
      }));
      const deadline = Date.now() + 3_000;
      while (!notified && Date.now() < deadline) {
        await new Promise((resolve) => { setTimeout(resolve, 50); });
      }
      // 状态文件一落地就通知：墙上不用等下一个轮询。
      assert.equal(notified, 1);
    } finally {
      stop?.();
    }
  });
});

test('push options expose registered slots without their credentials', async () => {
  await withPushFiles(async dir => {
    await slotOf(dir, { tiles: [{ id: 'deploy', title: '部署状态', token: 'private-example' }] });
    assert.deepEqual(await push.discoverChoices(), [{ value: 'deploy', label: '部署状态 · deploy' }]);
  });
});
