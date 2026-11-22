import { adapters } from './adapters';
import type { MetroManifest } from '../../src/lib/protocol/manifest';
import type { PlatformResult } from './types';
import { llmManifestFor } from './llm-manifest';
import type { ServerFeed } from './feed-types';

const ADAPTER_TIMEOUT_MS = 30_000;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error('请求超时')), ms)),
  ]);
}

function errorResult(adapterId: string, displayName: string, error: unknown): PlatformResult {
  return {
    adapterId,
    displayName,
    status: 'error',
    error: error instanceof Error ? error.message : String(error),
    accounts: [],
    usage: null,
    fetchedAt: new Date().toISOString(),
  };
}

/**
 * The LLM quota feed, publishing a Metro manifest: every registered quota adapter,
 * mapped to tiles server-side so any manifest-capable client can render it.
 * A failing platform degrades to an error result instead of failing the feed.
 */
export const llmQuotasFeed: ServerFeed<MetroManifest> = {
  id: 'llm-quotas',
  // Browsers poll every 60s; the server refreshes at most every 30s so staggered
  // viewers share one upstream read and still see fresh-enough data.
  refreshMs: 30_000,
  async read(): Promise<MetroManifest> {
    const platforms = await Promise.all(
      adapters.map(async (a) => {
        try {
          return await withTimeout(a.fetch(), ADAPTER_TIMEOUT_MS);
        } catch (e) {
          return errorResult(a.id, a.displayName, e);
        }
      }),
    );
    return {
      version: 1,
      title: '大模型额度',
      refreshMs: 60_000,
      tiles: llmManifestFor(platforms),
    };
  },
};
