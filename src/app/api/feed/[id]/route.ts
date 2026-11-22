import { getProxiedSource } from '@/lib/server/proxy-feed';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

/**
 * One route for every configured JSON source: /api/feed/<id> → the upstream
 * payload (manifest or app payload) in the { fetchedAt, degraded, payload }
 * envelope. Fetched server-side, so the browser only ever talks to this origin.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const snapshot = await getProxiedSource(id, 'json');
  if (!snapshot) {
    return Response.json({ error: 'unknown or unavailable source', id }, { status: 503, headers: NO_STORE });
  }
  return Response.json(snapshot, { headers: NO_STORE });
}
