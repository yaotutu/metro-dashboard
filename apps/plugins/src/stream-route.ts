import { onLoadersChanged } from './loaders';
import { readDashboardConfig } from './dashboard-config';
import { getSourceSnapshot, subscribeSource } from './source-feed';

const encoder = new TextEncoder();

/** Share one HTTP connection across the wall's push-enabled sources. */
export function GET(request: Request) {
  const { sources } = readDashboardConfig();
  let cleanup: (() => void) | undefined;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const write = (chunk: string) => {
        if (!closed) controller.enqueue(encoder.encode(chunk));
      };
      const subscriptions = sources.filter(source => source.kind === 'plugin').map(({ id }) =>
        subscribeSource(id, () => {
          void getSourceSnapshot(id, 'json').then(snapshot => {
            if (snapshot) write(`data: ${JSON.stringify({ id, snapshot })}\n\n`);
          }).catch(() => {
            // The next push or browser poll can retry a failed snapshot.
          });
        }),
      );
      const heartbeat = setInterval(() => write(': ping\n\n'), 20_000);
      const stopWatch = onLoadersChanged(abort);
      cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        stopWatch();
        subscriptions.forEach(unsubscribe => unsubscribe());
        request.signal.removeEventListener('abort', abort);
      };
      function abort() {
        if (closed) return;
        cleanup?.();
        controller.close();
      }
      if (request.signal.aborted) abort();
      else {
        request.signal.addEventListener('abort', abort, { once: true });
        write(': connected\n\n');
      }
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Accel-Buffering': 'no',
    },
  });
}
