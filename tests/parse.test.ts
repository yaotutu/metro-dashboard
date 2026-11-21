import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseFeedWidgets } from '../src/lib/dashboard/parse';

const span = { columns: 2, rows: 2 };

test('parseFeedWidgets keeps well-formed widgets of every kind', () => {
  const widgets = parseFeedWidgets([
    { kind: 'quota', id: 'q', span, title: '账号', source: '平台', windows: [{ id: 'w', label: '7 天', remainingFraction: .5, resetsAt: '2026-11-22T00:00:00Z' }], balance: '1 credits' },
    { kind: 'metric', id: 'm', span, title: '次数', primary: { value: '42', unit: '次' }, alternate: { value: '7' } },
    { kind: 'metric-group', id: 'g', span, label: '统计', items: [{ id: 'i', title: '费用', primary: { value: '$1' }, tone: 'orange' }] },
    { kind: 'trend', id: 't', span: { columns: 6, rows: 2 }, title: '趋势', source: '平台', valueLabel: '次数', points: [{ id: 'p1', label: '11/21', value: 3 }] },
    { kind: 'notice', id: 'n', span, title: '通知', text: '内容' },
  ]);
  assert.deepEqual(widgets.map(({ kind }) => kind), ['quota', 'metric', 'metric-group', 'trend', 'notice']);
});

test('parseFeedWidgets drops malformed entries instead of failing the wall', () => {
  const widgets = parseFeedWidgets([
    'nope',                                            // not an object
    { kind: 'quota', id: 'q1', span },                 // missing title/source/windows
    { kind: 'quota', id: 'q2', span, title: 't', source: 's', windows: [{ id: 'w', label: 'l', remainingFraction: 'half' }] }, // non-numeric fraction
    { kind: 'quota', id: 'q3', span: { columns: 0, rows: 2 }, title: 't', source: 's', windows: [] }, // impossible span
    { kind: 'trend', id: 't1', span, title: 't', source: 's', valueLabel: 'v', points: [{ id: 'p', label: 'l', value: NaN }] },
    { kind: 'metric', id: 'm1', span, title: 't', primary: { value: 42 } }, // non-string value
    { kind: 'unknown', id: 'u', span, title: 't', text: 'x' },
    { kind: 'notice', id: 'n1', span, title: 't', text: '内容' }, // the one good entry
  ]);
  assert.equal(widgets.length, 1);
  assert.equal(widgets[0].id, 'n1');
});

test('parseFeedWidgets sanitizes optional fields it cannot verify', () => {
  const [quota] = parseFeedWidgets([
    { kind: 'quota', id: 'q', span, tone: 'not-a-tone', title: 't', source: 's', windows: [{ id: 'w', label: 'l', remainingFraction: .5 }] },
  ]);
  assert.equal(quota.tone, undefined); // unknown tones fall back to the wall default
  const [trend] = parseFeedWidgets([
    { kind: 'trend', id: 't', span, title: 't', source: 's', valueLabel: 'v', points: [{ id: 'p', label: 'l', value: 1, resetsAt: 5 }] },
  ]);
  if (trend.kind !== 'trend') throw new Error('expected a trend widget');
  assert.deepEqual(trend.points, [{ id: 'p', label: 'l', value: 1 }]);
});
