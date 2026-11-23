import { getSourceSnapshot } from '@/lib/server/source-feed';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

/**
 * One route for configured JSON sources, backed by local plugins or remote feeds.
 * Returns the available payload even when one collector is degraded.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const snapshot = await getSourceSnapshot(id, 'json');
  if (!snapshot) {
    return Response.json({ error: 'unknown or unavailable source', id }, { status: 503, headers: NO_STORE });
  }
  return Response.json(snapshot, { headers: NO_STORE });
}
