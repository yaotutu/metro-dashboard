import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import google, { googleManifest } from '../plugins/google';
import magpie, { magpieManifest } from '../plugins/magpie';
import { switchedOffAccounts } from '../plugins/magpie/upstream';
import { applyTileLayout } from '../src/lib/protocol/tile-layout';
import { resolveDashboardConfig } from '../src/lib/server/dashboard-config';
const account = (id: string, windows: { id: string; label: string; remainingFraction: number; resetsAt?: string }[], balance?: string) => ({
  id, name: id, windows, balance,
});
const windows = Array.from({ length: 4 }, (_, index) => ({ id: `w${index}`, label: `窗口 ${index + 1}`, remainingFraction: .8 }));

test('Magpie accounts retain stable ids, original hues, sizing and all MiniMax windows', () => {
  const { tiles } = magpieManifest([
    account('a', [{ ...windows[0], resetsAt: '2026-11-22T00:00:00Z' }]),
    { ...account('hidden', []), error: 'unavailable' },
    account('b', windows, '62 credits'),
    account('magpie:minimax-cn', windows),
    account('empty', []),
    account('nan', [{ ...windows[0], remainingFraction: Number.NaN }]),
  ], null);
  // 读不到额度的账号也留在墙上，只是把原因写清楚。
  assert.deepEqual(tiles.map(({ id }) => id), ['magpie:quota:a', 'magpie:quota:hidden', 'magpie:quota:b', 'magpie:quota:magpie:minimax-cn']);
  assert.deepEqual([tiles[0], tiles[2]].map(({ tone }) => tone), ['accent', 'violet']);
  assert.deepEqual(tiles[2].span, { columns: 4, rows: 2 });
  assert.equal(tiles[2].sizeOptions?.length, 20);
  assert.ok(tiles[2].sizeOptions?.some(({ label }) => label === '1×1'));
  const balance = tiles[2].content;
  assert.ok(balance.block === 'meters');
  assert.equal(balance.icon, 'wallet');
  assert.equal(balance.balance, '62 credits');
  const miniMax = tiles[3];
  assert.deepEqual(miniMax.span, { columns: 4, rows: 2 });
  assert.equal(miniMax.tone, 'violet');
  assert.ok(miniMax.content.block === 'meters');
  assert.deepEqual(miniMax.content.items, windows.map(({ id, label, remainingFraction }) => ({ id, label, value: remainingFraction })));
  const hidden = tiles[1].content;
  assert.ok(hidden.block === 'meters');
  assert.equal(hidden.note, 'unavailable');
  assert.deepEqual(hidden.items, []);
});

test('an account Magpie switched off keeps its card and says why', () => {
  // 账号被关掉后 Magpie 不再报额度，磁砖不该凭空消失。
  const off = switchedOffAccounts({ data: [
    { provider: 'codex', providerName: 'Codex', on: false },
    { provider: 'kimi-code-cn', providerName: 'Kimi Code (China)', on: true },
  ] }, []);
  assert.deepEqual(off.map(({ id, name, error }) => ({ id, name, error })), [
    { id: 'magpie:codex', name: 'Codex', error: '账号已停用' },
    { id: 'magpie:kimi-code-cn', name: 'Kimi Code (China)', error: '没有额度数据' },
  ]);
  // 已经报过额度的账号不重复出现。
  assert.deepEqual(switchedOffAccounts({ data: [{ provider: 'codex', providerName: 'Codex', on: false }] }, [
    { id: 'magpie:codex', name: 'Codex', windows: [] },
  ]), []);

  // 这块砖仍然是原来那张 Codex：同样的 ID、尺寸和颜色，只是没有读数。
  const { tiles } = magpieManifest([...off.map((entry) => ({ ...entry, id: entry.id }))], null);
  const codex = tiles.find(({ id }) => id === 'magpie:quota:magpie:codex');
  assert.ok(codex, 'the Codex card stays on the wall');
  assert.deepEqual(codex.span, { columns: 4, rows: 2, compact: { columns: 2, rows: 2 } });
  assert.equal(codex.tone, 'accent');
  assert.ok(codex.content.block === 'meters');
  assert.equal(codex.content.note, '账号已停用');
});

test('Codex and Gemini have independent layout priorities and featured sizes', () => {
  const { tiles: magpieTiles } = magpieManifest([
    account('magpie:minimax-cn', windows), account('magpie:codex', windows.slice(0, 2)), account('magpie:kimi-code-cn', windows.slice(0, 2)),
  ], { periodLabel: '近 30 天', stats: ['调用次数', '费用', '输入 tokens', '输出 tokens', '缓存读取'].map((label) => ({ label, value: '100' })), series: [] });
  const { tiles: googleTiles } = googleManifest([
    { ...account('google:0', windows.slice(0, 2)), name: 'Gemini Models' },
    { ...account('google:1', windows.slice(0, 2)), name: 'Claude and GPT models' },
    { ...account('google:2', windows.slice(0, 1)), name: 'Gemini 4 Argon' },
  ]);
  const ordered = [
    ...magpieTiles.map((tile) => ({ tile, priority: magpie.tilePriority(tile) })),
    ...googleTiles.map((tile) => ({ tile, priority: google.tilePriority(tile) })),
  ].sort((a, b) => a.priority - b.priority).map(({ tile }) => tile);
  assert.deepEqual(ordered.map(({ id }) => id), [
    'magpie:quota:magpie:codex', 'google:quota:google:0', 'google:quota:google:2', 'magpie:stats',
    'google:quota:google:1', 'magpie:quota:magpie:minimax-cn', 'magpie:quota:magpie:kimi-code-cn', 'magpie:usage',
  ]);
  assert.deepEqual(ordered.slice(0, 2).map(({ span }) => span), [
    { columns: 4, rows: 2, compact: { columns: 2, rows: 2 } },
    { columns: 3, rows: 2, compact: { columns: 2, rows: 2 } },
  ]);
  const summary = ordered[3];
  assert.deepEqual(summary.span, { columns: 2, rows: 2 });
  assert.ok(summary.content.block === 'cluster');
  assert.equal(summary.content.compactColumns, 2);
  assert.equal(summary.content.items.length, 4);
});

test('the shipped wall shows Codex, Gemini, MiniMax and Kimi with distinct hues', () => {
  const config = resolveDashboardConfig(JSON.parse(readFileSync('dashboard.config.json', 'utf8')));
  const quota = config.sources.find(({ id }) => id === 'quota');
  assert.ok(quota?.tiles, 'the quota source lists its tiles');
  const manifest = {
    version: 1 as const,
    tiles: [
      ...magpieManifest([
        account('magpie:codex', windows.slice(0, 2), '62360.22 credits'),
        account('magpie:minimax-cn', windows),
        account('magpie:kimi-code-cn', windows.slice(0, 2)),
      ], null).tiles,
      ...googleManifest([{ ...account('google:0', windows.slice(0, 2)), name: 'Gemini Models' }]).tiles,
    ],
  };
  const wall = applyTileLayout(manifest, quota.tiles);
  assert.deepEqual(wall.tiles.map(({ id }) => id), [
    'magpie:quota:magpie:codex', 'google:quota:google:0',
    'magpie:quota:magpie:kimi-code-cn', 'magpie:quota:magpie:minimax-cn',
  ]);
  const hues = wall.tiles.map(({ tone }) => tone);
  assert.equal(new Set(hues).size, hues.length, `every tile keeps its own hue: ${hues.join(', ')}`);
  assert.deepEqual(wall.tiles.map(({ span }) => [span.columns, span.rows]), [[4, 2], [2, 2], [2, 2], [4, 2]]);
});

test('Magpie usage becomes a value tile, a cluster and an extra-wide chart', () => {
  const { tiles } = magpieManifest([], {
    periodLabel: '近 30 天', stats: [{ label: '调用次数', value: '3,564' }, { label: '费用', value: '$6.43' }],
    series: [{ time: '2026-11-20', label: 'Nov 20', value: 100 }, { time: '2026-11-21', label: 'Nov 21', value: 134 }],
  });
  assert.deepEqual(tiles.map(({ id }) => id), ['magpie:usage', 'magpie:stats', 'magpie:trend']);
  const value = tiles[0].content;
  assert.ok(value.block === 'value');
  assert.equal(value.value, '3,564');
  assert.equal(value.flip?.value, '134');
  assert.equal(tiles[0].sizeOptions?.length, 20);
  const cluster = tiles[1].content;
  assert.ok(cluster.block === 'cluster' && cluster.items[0].tone === 'orange');
  assert.deepEqual(tiles[1].span, { columns: 2, rows: 2, compact: { columns: 4, rows: 1 } });
  const chart = tiles[2].content;
  assert.ok(chart.block === 'chart');
  assert.deepEqual(chart.points.map(({ label }) => label), ['11/20', '11/21']);
  assert.deepEqual(tiles[2].span, { columns: 6, rows: 2 });
  assert.equal(tiles[1].sizeOptions?.length, 21);
  assert.ok(tiles[1].sizeOptions?.some(({ id, span }) => id === 'default' && span.compact?.columns === 4));
  assert.ok(tiles[2].sizeOptions?.some(({ label }) => label === '6×2'));
  assert.ok(tiles[2].sizeOptions?.some(({ label }) => label === '4×6'));
});
