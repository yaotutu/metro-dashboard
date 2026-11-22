import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * The LLM quota collector — an independent service, started only when wanted.
 * It talks to Magpie / Google (credentials stay in this process, from .env
 * next to this file) and serves one endpoint: the wall manifest, wrapped in
 * the { fetchedAt, degraded, payload } envelope with TTL caching and
 * single-flight refresh. The player's server-side feed proxies it; browsers
 * never touch this service directly.
 */

// Plain node does not auto-load .env the way Next does; load it ourselves
// before anything imports the adapters (they read process.env at module time).
const here = dirname(fileURLToPath(import.meta.url));
const envFile = join(here, '..', '.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split('\n')) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!match || process.env[match[1]] !== undefined) continue;
    const value = match[2].replace(/^['"]|['"]$/g, '');
    if (value) process.env[match[1]] = value;
  }
}

const { llmQuotasFeed } = await import('./llm-quotas');
const { getFeed } = await import('./cache');

const PORT = Number(process.env.COLLECTOR_PORT ?? 17343);
const HOST = process.env.COLLECTOR_HOST ?? '127.0.0.1'; // set 0.0.0.0 only if the player runs elsewhere

const NO_STORE = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } as const;

createServer(async (req, res) => {
  const path = (req.url ?? '/').split('?')[0];
  try {
    if (path === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'text/plain' }).end('ok');
      return;
    }
    if (path === '/' || path === '/manifest') {
      const snapshot = await getFeed(llmQuotasFeed);
      if (!snapshot) {
        res.writeHead(503, NO_STORE).end(JSON.stringify({ error: 'feed unavailable' }));
        return;
      }
      res.writeHead(200, NO_STORE).end(JSON.stringify(snapshot));
      return;
    }
    res.writeHead(404, NO_STORE).end(JSON.stringify({ error: 'not found' }));
  } catch {
    res.writeHead(500, NO_STORE).end(JSON.stringify({ error: 'collector error' }));
  }
}).listen(PORT, HOST, () => {
  console.log(`collector-llm listening on http://${HOST}:${PORT} (manifest: /manifest, health: /healthz)`);
});
