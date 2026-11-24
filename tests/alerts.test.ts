import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diffAlertToasts, leadingAlert, type AlertSnapshot, type DashboardAlert } from '../src/lib/dashboard/alerts';

const warning: DashboardAlert = { id: 'queue', severity: 'warning', title: '候诊叫号延迟', source: '候诊叫号', startedAt: 1 };
const critical: DashboardAlert = { id: 'call', severity: 'critical', title: '护士呼叫离线', source: '护士呼叫', startedAt: 2 };
const confirmed = (...alerts: DashboardAlert[]): AlertSnapshot => ({ alerts, current: true });

test('the highest severity leads, then the oldest alert within that severity', () => {
  const laterCritical = { ...critical, id: 'later', startedAt: 3 };
  assert.equal(leadingAlert([warning, laterCritical, critical]), critical);
  assert.deepEqual(diffAlertToasts(confirmed(), confirmed(warning, laterCritical, critical)).map(({ id }) => id), [
    'alert:call:critical:2', 'alert:later:critical:3', 'alert:queue:warning:1',
  ]);
});

test('stable alerts stay quiet and a severity escalation or a new occurrence announces once', () => {
  const escalated = { ...warning, severity: 'critical' } as const;
  assert.deepEqual(diffAlertToasts(confirmed(warning), confirmed({ ...warning })), []);
  assert.deepEqual(diffAlertToasts(confirmed(escalated), confirmed(warning)), []);
  assert.deepEqual(diffAlertToasts(confirmed(warning), confirmed(escalated)).map(({ id }) => id), ['alert:queue:critical:1']);
  assert.deepEqual(diffAlertToasts(confirmed(warning), confirmed({ ...warning, startedAt: 4 })).map(({ id }) => id), ['alert:queue:warning:4']);
});

test('only a confirmed snapshot can recover a last-known alert', () => {
  const previous = confirmed(critical, warning);
  const uncertain = { ...previous, current: false };
  assert.deepEqual(diffAlertToasts(previous, uncertain), []);
  const next = confirmed(warning);
  assert.deepEqual(diffAlertToasts(uncertain, next).map(({ title }) => title), ['护士呼叫已恢复']);
  assert.equal(leadingAlert(next.alerts), warning);
  assert.deepEqual(diffAlertToasts(next, next), []);
});
