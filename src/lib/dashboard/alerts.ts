import type { ToastEvent } from '../../components/metro/types';

export type AlertSeverity = 'warning' | 'critical';

export type DashboardAlert = {
  id: string;
  severity: AlertSeverity;
  title: string;
  source: string;
  startedAt: number;
};

export type AlertSnapshot = {
  /** Last confirmed active alerts, retained when the current state is uncertain. */
  alerts: readonly DashboardAlert[];
  current: boolean;
  confirmedAt?: number;
};

export const severityLabels: Record<AlertSeverity, string> = { warning: '注意', critical: '严重' };
const priority = { warning: 0, critical: 1 };

function compareAlerts(a: DashboardAlert, b: DashboardAlert) {
  return priority[b.severity] - priority[a.severity] || a.startedAt - b.startedAt;
}

export function leadingAlert(alerts: readonly DashboardAlert[]) {
  return alerts.reduce<DashboardAlert | undefined>((first, alert) => (
    !first || compareAlerts(alert, first) < 0 ? alert : first
  ), undefined);
}

/** Compare confirmed states. A stale reading cannot confirm a new alert or a recovery. */
export function diffAlertToasts(previous: AlertSnapshot, next: AlertSnapshot): ToastEvent[] {
  if (!next.current) return [];
  const before = new Map(previous.alerts.map((alert) => [alert.id, alert]));
  const active = new Set(next.alerts.map(({ id }) => id));
  const events: ToastEvent[] = [];

  for (const alert of [...next.alerts].sort(compareAlerts)) {
    const prior = before.get(alert.id);
    if (prior?.startedAt === alert.startedAt && priority[alert.severity] <= priority[prior.severity]) continue;
    events.push({
      id: `alert:${alert.id}:${alert.severity}:${alert.startedAt}`,
      icon: 'alert',
      title: alert.title,
      text: `${severityLabels[alert.severity]} · ${alert.source}`,
      severity: alert.severity,
    });
  }

  for (const alert of previous.alerts) {
    if (active.has(alert.id)) continue;
    events.push({
      id: `recovered:${alert.id}:${alert.startedAt}`,
      icon: 'info',
      title: `${alert.source}已恢复`,
      text: `已解除「${alert.title}」`,
    });
  }
  return events;
}
