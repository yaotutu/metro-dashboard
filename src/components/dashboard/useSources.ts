'use client';

import { useEffect, useRef, useState } from 'react';
import { parseSourcesPayload, type ManifestSource } from '@/lib/dashboard/manifests';
import { defaultWallLayout, sameJson, type WallLayoutSnapshot } from '@metro-dashboard/plugin-sdk';

export type SourcesState = {
  loading: boolean;
  failed: boolean;
  refreshKey: number;
  title: string;
  layout: WallLayoutSnapshot;
  sources: readonly ManifestSource[];
};

const POLL_MS = 10_000;
const DEFAULT_TITLE = 'Metro Dashboard';

/**
 * The wall's source list comes from the server (/api/sources → dashboard.config.json):
 * composing the wall is a server concern, so open pages pick up config edits by
 * polling. A steady config keeps the existing manifest subscriptions.
 */
export function useSources(): SourcesState {
  const [state, setState] = useState<SourcesState>({ loading: true, failed: false, refreshKey: 0, title: DEFAULT_TITLE, sources: [], layout: defaultWallLayout });
  const latest = useRef(state);

  useEffect(() => {
    let stopped = false;
    let timer = 0;
    const controller = new AbortController();
    let pending = false;
    let refreshOnSuccess = false;
    const apply = (next: Omit<SourcesState, 'refreshKey'>) => {
      const prev = latest.current;
      const sources = sameJson(prev.sources, next.sources) ? prev.sources : next.sources;
      const layout = prev.layout.revision === next.layout.revision ? prev.layout : next.layout;
      const refreshKey = prev.refreshKey + (refreshOnSuccess && !next.failed ? 1 : 0);
      if (prev.loading === next.loading && prev.failed === next.failed
        && prev.title === next.title && prev.layout === layout && prev.sources === sources && prev.refreshKey === refreshKey) return;
      latest.current = { ...next, sources, layout, refreshKey };
      setState(latest.current);
    };

    async function read() {
      if (pending) return;
      pending = true;
      try {
        const response = await fetch('/api/sources', { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error(String(response.status));
        const parsed = parseSourcesPayload(await response.json());
        if (!parsed) throw new Error('bad sources payload');
        if (stopped) return;
        apply({ loading: false, failed: false, title: parsed.title ?? DEFAULT_TITLE, sources: parsed.sources, layout: parsed.layout ?? defaultWallLayout });
      } catch {
        if (!stopped) apply({ ...latest.current, loading: false, failed: true });
      } finally {
        pending = false;
        refreshOnSuccess = false;
      }
    }

    const sleep = (ms: number) => new Promise<void>((resolve) => { timer = window.setTimeout(resolve, ms); });
    const loop = async () => {
      while (!stopped) {
        if (!document.hidden) await read();
        await sleep(POLL_MS);
      }
    };
    const onVisible = () => {
      if (document.hidden || stopped) return;
      // Refresh feeds only after checking which sources are still registered.
      refreshOnSuccess = true;
      void read();
    };
    document.addEventListener('visibilitychange', onVisible);
    void loop();
    return () => {
      stopped = true;
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  return state;
}
