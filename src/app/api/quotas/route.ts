import { adapters } from '@/lib/adapters';
import type { PlatformResult, QuotasResponse } from '@/lib/types';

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

export async function GET() {
  const platforms = await Promise.all(
    adapters.map(async (a) => {
      try {
        return await withTimeout(a.fetch(), ADAPTER_TIMEOUT_MS);
      } catch (e) {
        return errorResult(a.id, a.displayName, e);
      }
    }),
  );
  const body: QuotasResponse = {
    fetchedAt: new Date().toISOString(),
    platforms,
  };
  return Response.json(body, { headers: { 'Cache-Control': 'no-store' } });
}
