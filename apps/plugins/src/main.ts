import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import type { ReadableStream as NodeStream } from 'node:stream/web';
import push from './builtins/push';
import { pipeline } from 'node:stream/promises';
import { PLUGIN_API_VERSION } from '@metro-dashboard/plugin-sdk';
import { adminRoute } from './admin-route';
import { GET as sources } from './sources-route';
import { GET as feed } from './feed-route';
import { GET as stream } from './stream-route';
import { GET as moduleFeed } from './module-route';
import { GET as readPush, POST as writePush } from './push-route';
import { installPlugin, installedPlugins, loadInstalled, pluginCatalog } from './installed';
import { setLoader } from './loaders';

async function dispatch(request: Request, path: string) {
  const method = request.method;
  if (path === '/api/plugins' && (method === 'GET' || method === 'POST')) return adminRoute(request);
  if (method === 'GET' && path === '/api/sources') return sources();
  if (method === 'GET' && path === '/api/feed/stream') return stream(request);
  const match = /^\/api\/(feed|module|push)\/([\w-]{1,40})$/.exec(path);
  if (!match) return new Response(null, { status: 404 });
  const [, kind, id] = match;
  const context = { params: Promise.resolve({ id }) };
  if (kind === 'push' && method === 'POST') return writePush(request, context);
  if (method !== 'GET') return new Response(null, { status: 405 });
  return (kind === 'feed' ? feed : kind === 'module' ? moduleFeed : readPush)(request, context);
}

async function main() {
  loadInstalled();
  setLoader('push', async () => ({ default: push }));
  if (process.argv.includes('--seed')) {
    for (const item of pluginCatalog()) {
      if (installedPlugins().some(plugin => plugin.spec === item.spec)) continue;
      await installPlugin(item.spec, item.permissions);
      console.log(`Installed ${item.spec}`);
    }
    return;
  }

  const host = process.env.METRO_PLUGIN_HOST ?? '127.0.0.1';
  const port = Number(process.env.METRO_PLUGIN_PORT ?? 17343);
  createServer(async (incoming, outgoing) => {
    const controller = new AbortController();
    outgoing.once('close', () => controller.abort());
    try {
      const method = incoming.method ?? 'GET';
      const headers = new Headers();
      for (const [name, value] of Object.entries(incoming.headers)) {
        if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
      }
      const url = new URL(incoming.url ?? '/', 'http://plugin-service');
      let body: Buffer | undefined;
      if (method === 'POST') {
        const chunks: Buffer[] = [];
        let total = 0;
        for await (const chunk of incoming) {
          total += chunk.length;
          if (total > 65_536) {
            outgoing.writeHead(413).end();
            return;
          }
          chunks.push(chunk);
        }
        body = Buffer.concat(chunks);
      }
      const request = new Request(url, { method, headers, body: body && new Uint8Array(body), signal: controller.signal });
      const response = await dispatch(request, url.pathname) ?? new Response(null, { status: 500 });
      outgoing.writeHead(response.status, {
        'Cache-Control': 'no-store',
        ...Object.fromEntries(response.headers),
        'X-Metro-API-Version': String(PLUGIN_API_VERSION),
      });
      if (response.body) await pipeline(Readable.fromWeb(response.body as unknown as NodeStream<Uint8Array>), outgoing, { signal: controller.signal });
      else outgoing.end();
    } catch (error) {
      if (controller.signal.aborted) return;
      console.error(error);
      if (!outgoing.headersSent) outgoing.writeHead(500);
      outgoing.end();
    }
  }).listen(port, host, () => console.log(`Metro plugin service listening on ${host}:${port}`));
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
