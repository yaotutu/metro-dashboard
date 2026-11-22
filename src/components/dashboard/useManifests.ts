'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_REFRESH_MS, loadManifest, mergeTiles, type ManifestSource } from '@/lib/dashboard/manifests';
import type { TileSpec } from '@/lib/protocol/manifest';

type FeedResult = { tiles: readonly TileSpec[]; failed: boolean };

/**
 * One refresh loop per source, with two change gates in front of React:
 *
 * 1. Source-level — a refresh whose tiles are structurally identical to the
 *    previous ones never touches state at all: zero renders, zero diffs.
 *    Sources that keep re-sending unchanged data cost nothing.
 * 2. Tile-level — on a real change, unchanged tiles keep their previous object
 *    identity (mergeTiles), so memoized tile subtrees skip re-rendering.
 *
 * A failed refresh keeps that source's last good tiles visible.
 */
export function useManifests(sources: readonly ManifestSource[], refreshKey: number) {
  const [results, setResults] = useState<Record<string, FeedResult>>({});
  const latest = useRef(results);

  useEffect(() => {
    const controller = new AbortController();
    const cleanups = sources.map((source) => {
      let pending = false;
      let stopped = false;
      let timer = 0;
      // The manifest may bring its own cadence; adopt it after the first read.
      let refreshMs = source.refreshMs ?? DEFAULT_REFRESH_MS;

      async function read() {
        if (pending || controller.signal.aborted) return;
        pending = true;
        try {
          const manifest = await loadManifest(source, controller.signal);
          if (controller.signal.aborted || stopped) return;
          refreshMs = manifest.refreshMs ?? source.refreshMs ?? DEFAULT_REFRESH_MS;
          const previous = latest.current[source.id];
          const tiles = mergeTiles(source.id, previous?.tiles, manifest.tiles);
          // Gate 1: nothing changed — skip the state write entirely.
          if (previous && !previous.failed
            && tiles.length === previous.tiles.length
            && tiles.every((tile, index) => tile === previous.tiles[index])) return;
          latest.current = { ...latest.current, [source.id]: { tiles, failed: false } };
          setResults(latest.current);
        } catch {
          if (stopped || controller.signal.aborted) return;
          const previous = latest.current[source.id];
          if (!previous || !previous.failed) {
            latest.current = { ...latest.current, [source.id]: { tiles: previous?.tiles ?? [], failed: true } };
            setResults(latest.current);
          }
        } finally {
          pending = false;
        }
      }

      const sleep = (ms: number) => new Promise<void>((resolve) => { timer = window.setTimeout(resolve, ms); });
      const loop = async () => {
        while (!stopped && !controller.signal.aborted) {
          if (!document.hidden) await read();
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
      cleanups.forEach((cleanup) => cleanup?.());
    };
  }, [sources, refreshKey]);

  const tiles = useMemo(() => sources.flatMap(({ id }) => results[id]?.tiles ?? []), [sources, results]);
  return {
    tiles,
    loading: sources.some(({ id }) => !results[id]),
    failed: sources.some(({ id }) => results[id]?.failed),
  };
}
