import { adapters } from '@/lib/adapters';
import type { PlatformResult, QuotasResponse } from '@/lib/types';
import type { ServerFeed } from './types';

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
 * The LLM quota feed: every registered quota adapter, one platform result each.
 * A failing platform degrades to an error result instead of failing the feed.
 */
export const llmQuotasFeed: ServerFeed<QuotasResponse> = {
  id: 'llm-quotas',
  // Browsers poll every 60s; the server refreshes at most every 30s so staggered
  // viewers share one upstream read and still see fresh-enough data.
  refreshMs: 30_000,
  async read() {
    const platforms = await Promise.all(
      adapters.map(async (a) => {
        try {
          return await withTimeout(a.fetch(), ADAPTER_TIMEOUT_MS);
        } catch (e) {
          return errorResult(a.id, a.displayName, e);
        }
      }),
    );
    return { fetchedAt: new Date().toISOString(), platforms };
  },
};
