import type { MetroManifest, TileSpec } from './manifest';
import type { AppPayload } from './templates';

/** Server-side contract for a trusted plugin in plugins/<id>/index.ts. */
export type CollectionPlugin = {
  /** How long viewers share a successful read. Defaults to 30 seconds. */
  cacheMs?: number;
  /** Maximum read time. Defaults to 10 seconds. */
  timeoutMs?: number;
  /** Runs on demand. Pass the signal to upstream requests and other long-running work. */
  collect(context: { signal: AbortSignal }): Promise<AppPayload | MetroManifest>;
  /** Optional lower-first sort key within a group of plugins. Equal keys preserve source order. */
  tilePriority?(tile: TileSpec): number;
};
