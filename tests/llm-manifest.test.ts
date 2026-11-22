import assert from 'node:assert/strict';
import { test } from 'node:test';
import { llmManifestFor } from '../collector-llm/src/llm-manifest';
import type { PlatformResult } from '../collector-llm/src/types';

const platform = (over: Partial<PlatformResult> = {}): PlatformResult => ({
  adapterId: 'magpie', displayName: 'Magpie', status: 'ok',
  accounts: [], usage: null, fetchedAt: '2026-11-21T00:00:00Z', ...over,
});

const account = (id: string, windows: { id: string; label: string; remainingFraction: number; resetsAt?: string }[], balance?: string) => ({
  id, name: id, kind: 'plan' as const, status: 'ok' as const, windows, ...(balance ? { balance } : {}),
});

test('accounts become meters tiles with stable ids, hues by original position and size options', () => {
  const tiles = llmManifestFor([
    platform({
      accounts: [
        account('a', [{ id: 'w', label: '7 天', remainingFraction: .5, resetsAt: '2026-11-22T00:00:00Z' }]),
        { ...account('hidden', []), status: 'error' },
        account('b', [{ id: 'w1', label: '5 小时', remainingFraction: 1 }, { id: 'w2', label: '7 天', remainingFraction: .8 }, { id: 'w3', label: '视频', remainingFraction: 1 }, { id: 'w4', label: '视频周', remainingFraction: 1 }], '62 credits'),
      ],
    }),
  ]);
  const meters = tiles.filter(({ content }) => content.block === 'meters');
  assert.deepEqual(meters.map(({ id }) => id), ['magpie:quota:a', 'magpie:quota:b']);
  // Hue follows original position: the errored sibling keeps its slot, b is offset by 2.
  assert.deepEqual(meters.map(({ tone }) => tone), ['accent', 'violet']);
  assert.deepEqual(meters[1].span, { columns: 4, rows: 2 }); // >2 windows → wide
  assert.deepEqual(meters[1].sizeOptions?.map(({ id }) => id), ['square', 'wide', 'tall', 'large']);
  const content = meters[1].content;
  assert.ok(content.block === 'meters');
  assert.equal(content.icon, 'wallet'); // balance accounts show the wallet
  assert.equal(content.balance, '62 credits');
});

test('Codex and Gemini lead the quota wall, with all MiniMax windows in a square tile', () => {
  const windows = Array.from({ length: 4 }, (_, index) => ({ id: `w${index}`, label: `窗口 ${index + 1}`, remainingFraction: .8 }));
  const tiles = llmManifestFor([
    platform({ adapterId: 'google', displayName: 'Google AI', accounts: [
      { ...account('google:0', windows.slice(0, 2)), name: 'Gemini Models' },
      { ...account('google:1', windows.slice(0, 2)), name: 'Claude and GPT models' },
      { ...account('google:2', windows.slice(0, 1)), name: 'Gemini 4 Argon' },
    ] }),
    platform({ accounts: [
      account('magpie:minimax-cn', windows),
      account('magpie:codex', windows.slice(0, 2)),
      account('magpie:kimi-code-cn', windows.slice(0, 2)),
    ], usage: {
      periodLabel: '近 30 天',
      stats: ['调用次数', '费用', '输入 tokens', '输出 tokens', '缓存读取'].map((label) => ({ label, value: '100' })),
    } }),
  ]);

  assert.deepEqual(tiles.map(({ id }) => id), [
    'magpie:quota:magpie:codex', 'google:quota:google:0', 'google:quota:google:2', 'magpie:stats',
    'google:quota:google:1', 'magpie:quota:magpie:kimi-code-cn', 'magpie:quota:magpie:minimax-cn', 'magpie:usage',
  ]);
  assert.deepEqual(tiles.slice(0, 2).map(({ span }) => span), [
    { columns: 4, rows: 2, compact: { columns: 2, rows: 2 } },
    { columns: 3, rows: 2, compact: { columns: 2, rows: 2 } },
  ]);
  const summary = tiles[3];
  assert.deepEqual(summary.span, { columns: 2, rows: 2 });
  assert.ok(summary.content.block === 'cluster');
  assert.equal(summary.content.compactColumns, 2);
  assert.equal(summary.content.items.length, 4);
  const miniMax = tiles[6];
  assert.deepEqual(miniMax.span, { columns: 2, rows: 2 });
  assert.ok(miniMax.content.block === 'meters');
  assert.deepEqual(miniMax.content.items, windows.map(({ id, label, remainingFraction }) => ({ id, label, value: remainingFraction })));
});

test('usage becomes a value tile, a cluster and an extra-wide chart with its own sizes', () => {
  const tiles = llmManifestFor([
    platform({
      usage: {
        periodLabel: '近 30 天',
        stats: [{ label: '调用次数', value: '3,564' }, { label: '费用', value: '$6.43' }],
        seriesLabel: '每日调用次数',
        series: [{ time: '2026-11-20', label: 'Nov 20', value: 100 }, { time: '2026-11-21', label: 'Nov 21', value: 134 }],
      },
    }),
  ]);
  assert.deepEqual(tiles.map(({ id }) => id), ['magpie:usage', 'magpie:stats', 'magpie:trend']);

  const value = tiles[0].content;
  assert.ok(value.block === 'value');
  assert.equal(value.value, '3,564');
  assert.ok(value.flip && value.flip.value === '134'); // latest day formatted with Intl
  assert.deepEqual(tiles[0].sizeOptions?.map(({ id }) => id), ['square', 'wide']);

  const cluster = tiles[1].content;
  assert.ok(cluster.block === 'cluster' && cluster.items[0].tone === 'orange'); // 费用 keeps its fixed hue/icon pair
  assert.deepEqual(tiles[1].span, { columns: 2, rows: 2, compact: { columns: 4, rows: 1 } });

  const chart = tiles[2].content;
  assert.ok(chart.block === 'chart');
  assert.deepEqual(chart.points.map(({ label }) => label), ['11/20', '11/21']);
  assert.deepEqual(tiles[2].span, { columns: 6, rows: 2 });
  assert.deepEqual(tiles[2].sizeOptions?.map(({ id, span }) => [id, span.columns]), [['wide', 6], ['large', 4], ['xl', 6]]);
});

test('accounts without usable windows or balance are dropped', () => {
  const tiles = llmManifestFor([
    platform({ accounts: [account('empty', []), account('nan', [{ id: 'w', label: 'x', remainingFraction: Number.NaN }])] }),
  ]);
  assert.deepEqual(tiles, []);
});
