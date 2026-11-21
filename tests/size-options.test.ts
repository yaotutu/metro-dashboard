import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sizeOptionsFor } from '../src/lib/dashboard/start-layout';
import { tileSizes } from '../src/lib/dashboard/widgets';
import type { DashboardWidget } from '../src/lib/dashboard/widgets';

const quota = (id: string): DashboardWidget => ({
  kind: 'quota', id, span: { columns: 2, rows: 2 }, tone: 'accent',
  title: id, source: '测试', icon: 'gauge', windows: [],
});
const trend = (id: string): DashboardWidget => ({
  kind: 'trend', id, span: { columns: 6, rows: 2 },
  title: id, source: '测试', valueLabel: '次数', points: [],
});

test('each widget kind offers the sizes Windows Phone would', () => {
  // Quota accounts offer the full ladder, including the new 高 and 大.
  assert.deepEqual(sizeOptionsFor(quota('a')).map(({ id }) => id), ['square', 'wide', 'tall', 'large']);
  assert.deepEqual(sizeOptionsFor(quota('a')).map(({ span }) => span), [
    tileSizes.square, tileSizes.wide, tileSizes.tall, tileSizes.large,
  ]);

  // The trend tile keeps its extra-wide span as 宽, plus 大 and the half-screen 巨.
  const [wide, large, xl] = sizeOptionsFor(trend('t'));
  assert.deepEqual(wide.span, { columns: 6, rows: 2 });
  assert.deepEqual(large.span, { columns: 4, rows: 4 });
  assert.deepEqual(xl.span, { columns: 6, rows: 4 });

  const notice: DashboardWidget = { kind: 'notice', id: 'n', span: { columns: 2, rows: 2 }, title: 'n', text: 't' };
  assert.deepEqual(sizeOptionsFor(notice).map(({ id }) => id), ['square', 'wide']);

  const metric: DashboardWidget = { kind: 'metric', id: 'm', span: { columns: 2, rows: 2 }, title: 'm', primary: { value: '1' } };
  assert.deepEqual(sizeOptionsFor(metric), []);
});
