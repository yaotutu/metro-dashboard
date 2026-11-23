'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { loadManifest, mergeTiles, type ManifestSource } from '@/lib/dashboard/manifests';
import { DEFAULT_REFRESH_MS, MIN_REFRESH_MS, type TileSpec } from '@/lib/protocol/manifest';

type FeedResult = { tiles: readonly TileSpec[]; failed: boolean };

/** Poll each source independently and keep unchanged tile objects across reads. */
export function useManifests(sources: readonly ManifestSource[], refreshKey: number) {
  const [results, setResults] = useState<Record<string, FeedResult>>({});
  const latest = useRef(results);

  useEffect(() => {
    const controller = new AbortController();
    const cleanups = sources.map((source) => {
      let stopped = false;
      let timer = 0;
      let refreshMs = DEFAULT_REFRESH_MS;

      async function read() {
        try {
          const { manifest, failed } = await loadManifest(source, controller.signal);
          if (controller.signal.aborted || stopped) return;
          refreshMs = manifest.refreshMs ?? DEFAULT_REFRESH_MS;
          const previous = latest.current[source.id];
          const tiles = mergeTiles(source.id, previous?.tiles, manifest.tiles);
          // Gate 1: nothing changed — skip the state write entirely.
          if (previous && previous.failed === failed
            && tiles.length === previous.tiles.length
            && tiles.every((tile, index) => tile === previous.tiles[index])) return;
          latest.current = { ...latest.current, [source.id]: { tiles, failed } };
          setResults(latest.current);
        } catch {
          if (stopped || controller.signal.aborted) return;
          refreshMs = MIN_REFRESH_MS;
          const previous = latest.current[source.id];
          if (!previous || !previous.failed) {
            latest.current = { ...latest.current, [source.id]: { tiles: previous?.tiles ?? [], failed: true } };
            setResults(latest.current);
          }
        }
      }

      const sleep = (ms: number) => new Promise<void>((resolve) => { timer = window.setTimeout(resolve, ms); });
      const loop = async () => {
        while (!stopped) {
          if (!document.hidden) await read();
          if (stopped) return;
          await sleep(refreshMs);
        }
      };
      void loop();
      return () => {
        stopped = true;
        window.clearTimeout(timer);
      };
    });
    return () => {
      controller.abort();
      cleanups.forEach((cleanup) => cleanup());
    };
  }, [sources, refreshKey]);

  const tiles = useMemo(() => sources.flatMap(({ id }) => results[id]?.tiles ?? []), [sources, results]);
  return {
    tiles,
    loading: sources.some(({ id }) => !results[id]),
    failed: sources.some(({ id }) => results[id]?.failed),
  };
}
