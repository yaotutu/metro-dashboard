import { getSourceSnapshot } from '@/lib/server/source-feed';

/**
 * JS-module sources, served same-origin: the browser dynamic-imports this URL
 * (module code runs client-side by design), while the fetching itself stays
 * server-side — the module text is cached and refreshed like any feed.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const snapshot = await getSourceSnapshot(id, 'js');
  if (!snapshot || snapshot.degraded || typeof snapshot.payload !== 'string') {
    return Response.json({ error: 'unknown or unavailable source', id }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  return new Response(snapshot.payload, {
    status: 200,
    headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
