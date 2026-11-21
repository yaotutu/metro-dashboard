import { getFeed } from '@/lib/feeds/cache';
import { feedById } from '@/lib/feeds';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

/** One route for every feed: /api/feeds/<id> → cached snapshot of that feed's payload. */
export async function GET(_request: Request, { params }: { params: Promise<{ source: string }> }) {
  const { source } = await params;
  const feed = feedById(source);
  if (!feed) {
    return Response.json({ error: 'unknown feed', id: source }, { status: 404, headers: NO_STORE });
  }
  const snapshot = await getFeed(feed);
  if (!snapshot) {
    return Response.json({ error: 'feed unavailable', id: feed.id }, { status: 503, headers: NO_STORE });
  }
  return Response.json(snapshot, { headers: NO_STORE });
}
