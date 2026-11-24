'use client';

import { useCallback, useEffect, useState } from 'react';
import { Tile, TileGlyph, TileGrid, ToastStack, type ToastEvent } from '@/components/metro';
import { diffAlertToasts, severityLabels, type AlertSnapshot, type DashboardAlert } from '@/lib/dashboard/alerts';
import { AlertSummaryTile } from './AlertSummaryTile';

const fixtures = {
  nurseCall: { id: 'nurse-call', severity: 'critical', title: '护士呼叫离线', source: '护士呼叫' },
  queueDisplay: { id: 'queue-display', severity: 'warning', title: '候诊叫号延迟', source: '候诊叫号' },
} satisfies Record<string, Omit<DashboardAlert, 'startedAt'>>;

const phases: readonly {
  duration: number;
  alerts?: readonly (keyof typeof fixtures)[];
  update?: { source: keyof typeof fixtures; title: string };
}[] = [
  { duration: 4_000, alerts: [] },
  { duration: 12_000, alerts: [], update: { source: 'queueDisplay', title: '叫号规则已更新' } },
  { duration: 12_000, alerts: ['nurseCall'] },
  { duration: 12_000, alerts: ['nurseCall', 'queueDisplay'] },
  { duration: 12_000, alerts: ['queueDisplay'] },
  { duration: 9_000 },
  { duration: 12_000, alerts: [] },
];

const initial: {
  phase: number;
  snapshot: AlertSnapshot;
  recovered: readonly string[];
  toasts: readonly ToastEvent[];
} = { phase: 0, snapshot: { current: true, alerts: [] }, recovered: [], toasts: [] };

function advance(previous: typeof initial, now: number): typeof initial {
  const phase = (previous.phase + 1) % phases.length;
  const next = phases[phase];
  if (!next.alerts) {
    return { ...previous, phase, recovered: [], snapshot: { ...previous.snapshot, current: false } };
  }

  const alerts = next.alerts.map((key) => {
    const fixture = fixtures[key];
    return previous.snapshot.alerts.find(({ id }) => id === fixture.id) ?? { ...fixture, startedAt: now };
  });
  const snapshot = { current: true, alerts, confirmedAt: now };
  const recovered = previous.snapshot.alerts
    .filter(({ id }) => !alerts.some((alert) => alert.id === id))
    .map(({ id }) => id);
  const events = diffAlertToasts(previous.snapshot, snapshot);
  if (next.update) {
    const { source, title } = next.update;
    events.push({ id: `update:${source}:${now}`, icon: 'info', title, text: `更新 · ${fixtures[source].source}` });
  }
  const toasts = events.map((toast) => ({ ...toast, text: `模拟数据 · ${toast.text}` }));
  return { phase, snapshot, recovered, toasts: [...previous.toasts, ...toasts] };
}

function SourceTile({ source, alert, current, recovered, update }: {
  source: string;
  alert?: DashboardAlert;
  current: boolean;
  recovered: boolean;
  update?: string;
}) {
  const state = current ? alert?.severity ?? 'normal' : 'unknown';
  const visibleUpdate = state === 'normal' && !recovered ? update : undefined;
  const normalLabel = recovered ? '已恢复' : visibleUpdate ? '有更新' : '正常';
  const label = state === 'unknown' ? '状态待确认' : state === 'normal' ? normalLabel : severityLabels[state];
  const icon = state === 'unknown' || visibleUpdate ? 'info' : state === 'normal' ? 'activity' : 'alert';
  const detail = alert ? (current ? alert.title : `上次 · ${alert.title}`) : visibleUpdate;

  return (
    <Tile tone="petrol" className="alert-source-tile">
      <section className="alert-source" data-alert-state={state}>
        <div className="alert-source-value">
          <p className="alert-source-status"><TileGlyph icon={icon} />{label}</p>
          {detail && <p className="alert-source-detail">{detail}</p>}
        </div>
        <h2 className="tile-caption">{source}</h2>
      </section>
    </Tile>
  );
}

export function NotificationPreview() {
  const [demo, setDemo] = useState(initial);
  const [now, setNow] = useState(0);
  const { phase, snapshot, recovered, toasts } = demo;
  const { update } = phases[phase];
  const updateSourceId = update && fixtures[update.source].id;
  const ticking = snapshot.current && snapshot.alerts.length > 0;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const now = Date.now();
      setNow(now);
      setDemo((previous) => advance(previous, now));
    }, phases[phase].duration);
    return () => window.clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (!ticking) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [ticking]);

  const dismiss = useCallback((id: string) => {
    setDemo((previous) => ({ ...previous, toasts: previous.toasts.filter((toast) => toast.id !== id) }));
  }, []);

  return (
    <>
      <ToastStack items={toasts} onDismiss={dismiss} />
      <main className="metro-screen" aria-label="看板通知演示">
        <TileGrid>
          <AlertSummaryTile snapshot={snapshot} now={now} preview />
          {Object.values(fixtures).map(({ id, source }) => (
            <SourceTile key={id} source={source} current={snapshot.current} recovered={recovered.includes(id)}
              alert={snapshot.alerts.find((alert) => alert.id === id)} update={id === updateSourceId ? update?.title : undefined} />
          ))}
        </TileGrid>
      </main>
    </>
  );
}
