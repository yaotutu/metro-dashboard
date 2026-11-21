'use client';

import { useEffect, useState } from 'react';
import type { DashboardWidget, WidgetSource } from '@/lib/dashboard/widgets';

type FeedResult = { widgets: readonly DashboardWidget[]; failed: boolean };

/** Sources refresh independently; a failed refresh leaves that source's last good widgets visible. */
export function useWidgetFeeds(sources: readonly WidgetSource[]) {
  const [results, setResults] = useState<Record<string, FeedResult>>({});

  useEffect(() => {
    const controller = new AbortController();
    const cleanups = sources.map((source) => {
      let pending = false;
      async function read() {
        if (pending || controller.signal.aborted) return;
        pending = true;
        try {
          const items = await source.read(controller.signal);
          const widgets = items.map((widget) => ({ ...widget, id: `${source.id}:${widget.id}` }));
          if (!controller.signal.aborted) setResults((previous) => ({ ...previous, [source.id]: { widgets, failed: false } }));
        } catch {
          if (!controller.signal.aborted) setResults((previous) => ({
            ...previous, [source.id]: { widgets: previous[source.id]?.widgets ?? [], failed: true },
          }));
        } finally {
          pending = false;
        }
      }

      void read();
      if (!source.refreshMs) return;
      const onVisible = () => { if (!document.hidden) void read(); };
      const timer = window.setInterval(onVisible, source.refreshMs);
      document.addEventListener('visibilitychange', onVisible);
      return () => {
        window.clearInterval(timer);
        document.removeEventListener('visibilitychange', onVisible);
      };
    });
    return () => {
      controller.abort();
      cleanups.forEach((cleanup) => cleanup?.());
    };
  }, [sources]);

  return {
    widgets: sources.flatMap(({ id }) => results[id]?.widgets ?? []),
    loading: sources.some(({ id }) => !results[id]),
    failed: sources.some(({ id }) => results[id]?.failed),
  };
}
