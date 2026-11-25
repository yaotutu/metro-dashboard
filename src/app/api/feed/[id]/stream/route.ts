import type { FeedSnapshot } from '@/lib/protocol/manifest';
import { getSourceSnapshot, subscribeSource } from '@/lib/server/source-feed';

const encoder = new TextEncoder();

/**
 * The push twin of /api/feed/[id]: the browser subscribes once and the server
 * sends the new snapshot whenever the source changed. Pollers keep working —
 * this only makes the wall react as soon as the data lands.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const snapshot = await getSourceSnapshot(id, 'json');
  if (!snapshot) return new Response('unknown source', { status: 404 });

  let stop: (() => void) | undefined;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const write = (chunk: string) => {
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          // The viewer is gone; the abort handler cleans up.
        }
      };
      const send = (payload: FeedSnapshot) => write(`data: ${JSON.stringify(payload)}\n\n`);
      send(snapshot);

      let last = JSON.stringify(snapshot.payload);
      const unsubscribe = subscribeSource(id, () => {
        void getSourceSnapshot(id, 'json').then((next) => {
          if (!next) return;
          const text = JSON.stringify(next.payload);
          if (text === last) return;
          last = text;
          send(next);
        });
      });
      stop = unsubscribe;
      // A comment line every so often keeps proxies and the browser from closing the pipe.
      const beat = setInterval(() => write(': ping\n\n'), 20_000);
      request.signal.addEventListener('abort', () => {
        clearInterval(beat);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // Already closed.
        }
      });
    },
    cancel() {
      stop?.();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
