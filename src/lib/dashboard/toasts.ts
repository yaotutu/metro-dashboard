import type { ToastEvent } from '../../components/metro/types';
import type { DashboardWidget, QuotaWidget } from './widgets';

export type { ToastEvent };
export const LOW_THRESHOLD = 0.25;
export const EXHAUSTED_THRESHOLD = 0.02;

type WindowSnapshot = { widget: QuotaWidget; label: string; remainingFraction: number };

function quotaWindows(widgets: readonly DashboardWidget[]): Map<string, WindowSnapshot> {
  const map = new Map<string, WindowSnapshot>();
  for (const widget of widgets) {
    if (widget.kind !== 'quota') continue;
    for (const window of widget.windows) {
      map.set(`${widget.id}#${window.id}`, { widget, label: window.label, remainingFraction: window.remainingFraction });
    }
  }
  return map;
}

const percent = (fraction: number) => `${Math.round(fraction * 100)}%`;

/**
 * Compare two widget snapshots. Windows that cross into low or exhausted quota
 * raise a toast — once per crossing, so steady states stay quiet.
 */
export function diffToastEvents(previous: readonly DashboardWidget[], next: readonly DashboardWidget[]): ToastEvent[] {
  const before = quotaWindows(previous);
  const events: ToastEvent[] = [];
  for (const [key, snapshot] of quotaWindows(next)) {
    const prior = before.get(key);
    if (!prior) continue;
    const { widget, label, remainingFraction } = snapshot;
    const was = prior.remainingFraction;
    if (was > EXHAUSTED_THRESHOLD && remainingFraction <= EXHAUSTED_THRESHOLD) {
      events.push({ id: `exhausted:${key}`, icon: widget.icon, title: widget.title, text: `${label}已耗尽`, tileId: widget.id });
    } else if (was > LOW_THRESHOLD && remainingFraction <= LOW_THRESHOLD) {
      events.push({ id: `low:${key}`, icon: widget.icon, title: widget.title, text: `${label}余量 ${percent(remainingFraction)}，余量偏低`, tileId: widget.id });
    }
  }
  return events;
}
