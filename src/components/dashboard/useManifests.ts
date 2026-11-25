'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { loadManifest, manifestFromEnvelope, mergeTiles, type ManifestSource } from '@/lib/dashboard/manifests';
import { DEFAULT_REFRESH_MS, MIN_REFRESH_MS, type TileSpec } from '@/lib/protocol/manifest';

type FeedResult = { tiles: readonly TileSpec[]; failed: boolean };

/**
 * Read each source on its own: a push stream for sources that stream, a poll as the
 * floor underneath it. Unchanged tiles keep their object identity, so a push that
 * carries the same data does not re-render the wall.
 */
export function useManifests(sources: readonly ManifestSource[], refreshKey: number) {
  const [results, setResults] = useState<Record<string, FeedResult>>({});
  const latest = useRef(results);

  useEffect(() => {
    const controller = new AbortController();
    const cleanups = sources.map((source) => {
      let stopped = false;
      let timer = 0;
      let refreshMs = DEFAULT_REFRESH_MS;

      function apply(manifest: { tiles: readonly TileSpec[]; refreshMs?: number }, failed: boolean) {
        if (controller.signal.aborted || stopped) return;
        refreshMs = manifest.refreshMs ?? refreshMs;
        const previous = latest.current[source.id];
        const tiles = mergeTiles(source.id, previous?.tiles, manifest.tiles);
        // Gate 1: nothing changed — skip the state write entirely.
        if (previous && previous.failed === failed
          && tiles.length === previous.tiles.length
          && tiles.every((tile, index) => tile === previous.tiles[index])) return;
        latest.current = { ...latest.current, [source.id]: { tiles, failed } };
        setResults(latest.current);
      }

      function fail() {
        if (stopped || controller.signal.aborted) return;
        refreshMs = MIN_REFRESH_MS;
        const previous = latest.current[source.id];
        if (!previous || !previous.failed) {
          latest.current = { ...latest.current, [source.id]: { tiles: previous?.tiles ?? [], failed: true } };
          setResults(latest.current);
        }
      }

      async function read() {
        try {
          const { manifest, failed } = await loadManifest(source, controller.signal);
          apply(manifest, failed);
        } catch {
          fail();
        }
      }

      // The push channel: the server sends the new snapshot as soon as the source changed.
      // EventSource reconnects on its own; the poll below covers the gap.
      const stream = typeof EventSource === 'undefined' ? null : new EventSource(`/api/feed/${encodeURIComponent(source.id)}/stream`);
      stream?.addEventListener('message', (event) => {
        try {
          const { manifest, failed } = manifestFromEnvelope(JSON.parse((event as MessageEvent).data), source);
          apply(manifest, failed);
        } catch {
          // A malformed push is not worth breaking the wall over; the poll still runs.
        }
      });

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
        stream?.close();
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
