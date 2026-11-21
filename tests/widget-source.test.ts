import assert from 'node:assert/strict';
import { test } from 'node:test';
import { quotaWidgets } from '../src/lib/dashboard/quota-source';
import type { PlatformResult, QuotaAccount, QuotasResponse } from '../src/lib/types';

const fetchedAt = '2026-11-21T00:00:00Z';
function fixture(accounts: QuotaAccount[], usage?: PlatformResult['usage']): QuotasResponse {
  return { fetchedAt, platforms: [{ adapterId: 'fixture', displayName: 'Fixture', status: 'partial', fetchedAt, accounts, usage }] };
}

function account(id: string, fields?: Partial<QuotaAccount>): QuotaAccount {
  return { id, name: id, kind: 'plan', status: 'ok', windows: [], ...fields };
}

test('a quota source keeps usable accounts and gives a wider span to several windows', () => {
  const windows: { id: string; label: string; remainingFraction: number; resetsAt?: string }[] = [0, .44, 1].map((remainingFraction, index) => ({ id: String(index), label: `窗口 ${index}`, remainingFraction }));
  windows[1].resetsAt = '2026-11-23T08:00:00Z';
  const widgets = quotaWidgets(fixture([
    account('multi', { windows }), account('empty'), account('failed', { status: 'error', windows }),
    account('invalid', { windows: [{ id: 'bad', label: '无数据', remainingFraction: NaN }] }),
    account('balance', { kind: 'balance', balance: '  42 credits  ' }),
  ]));
  assert.equal(widgets.length, 2);
  const [multi, balance] = widgets;
  assert.equal(multi.kind, 'quota');
  assert.equal(balance.kind, 'quota');
  // The reset timestamp reaches the tile so it can flip to a countdown face.
  assert.deepEqual(multi.windows, [
    { id: '0', label: '窗口 0', remainingFraction: 0 },
    { id: '1', label: '窗口 1', remainingFraction: .44, resetsAt: '2026-11-23T08:00:00Z' },
    { id: '2', label: '窗口 2', remainingFraction: 1 },
  ]);
  assert.deepEqual(multi.span, { columns: 4, rows: 2 });
  assert.equal(balance.balance, '42 credits');
  assert.deepEqual(balance.span, { columns: 2, rows: 2 });
});

test('one source can return several widget formats, with independent spans and stable IDs', () => {
  const response = fixture([], {
    periodLabel: '近 30 天', stats: [{ label: '调用次数', value: '100' }, { label: '费用', value: '$3' }],
    series: [
      { time: '2026-11-20', label: '', value: 12 },
      { time: '2026-11-21', label: '', value: 0 },
      { time: '', label: '缺少日期', value: 30 },
      { time: '2026-11-22', label: '', value: Infinity },
    ],
  });
  const widgets = quotaWidgets(response);
  assert.deepEqual(widgets.map(({ id }) => id), quotaWidgets({ ...response, fetchedAt: '2026-11-22T00:00:00Z' }).map(({ id }) => id));
  const [metric, group, trend] = widgets;
  assert.equal(metric.kind, 'metric');
  assert.equal(group.kind, 'metric-group');
  assert.equal(trend.kind, 'trend');
  assert.deepEqual(metric.alternate, { label: '11/21 · 最近一天', value: '0', unit: '次', icon: 'calendar' });
  assert.deepEqual(group.span.compact, { columns: 4, rows: 1 });
  assert.deepEqual(trend.points.map(({ value }) => value), [12, 0]);
});

test('a source without valid quotas or usage produces no tiles', () => {
  assert.deepEqual(quotaWidgets(fixture([])), []);
});

test('account hues rotate per platform and survive sibling failures and refreshes', () => {
  const twoPlatforms = (middleFails: boolean) => ({
    fetchedAt,
    platforms: [
      { adapterId: 'magpie', displayName: 'Magpie', status: 'ok', fetchedAt,
        accounts: [
          account('a', { windows: [{ id: 'w', label: '周', remainingFraction: .5 }] }),
          account('b', { status: middleFails ? 'error' : 'ok', windows: [{ id: 'w', label: '周', remainingFraction: .5 }] }),
          account('c', { windows: [{ id: 'w', label: '周', remainingFraction: .5 }] }),
        ] },
      { adapterId: 'google', displayName: 'Google AI', status: 'ok', fetchedAt,
        accounts: [account('d', { windows: [{ id: 'w', label: '周', remainingFraction: .5 }] })] },
    ],
  }) as QuotasResponse;

  const hues = (response: QuotasResponse) => quotaWidgets(response)
    .filter(({ kind }) => kind === 'quota')
    .map(({ id, tone }) => ({ id, tone }));

  const first = hues(twoPlatforms(false));
  // Magpie enters the rotation at 0, Google at 3; hues follow original positions, so 'c' keeps index 2 even when 'b' fails.
  assert.deepEqual(first.map(({ tone }) => tone), ['accent', 'emerald', 'violet', 'petrol']);
  const afterFailure = hues(twoPlatforms(true));
  assert.deepEqual(afterFailure, [first[0], first[2], first[3]]);
  assert.deepEqual(hues({ ...twoPlatforms(false), fetchedAt: '2026-11-22T00:00:00Z' }), first);
});
