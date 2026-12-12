const routes = /^(sources|feed\/(?:stream|[\w-]{1,40})|(?:module|push)\/[\w-]{1,40}|plugins)$/;

async function forward(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const path = (await params).path.join('/');
  if (!routes.test(path)) return new Response(null, { status: 404 });
  const origin = process.env.METRO_PLUGIN_ORIGIN ?? 'http://127.0.0.1:17343';
  const headers = new Headers();
  for (const key of ['authorization', 'content-type']) {
    const value = request.headers.get(key);
    if (value) headers.set(key, value);
  }

  try {
    const upstream = await fetch(new URL('/api/' + path, origin), {
      method: request.method,
      headers,
      body: request.method === 'POST' ? request.body : undefined,
      ...(request.method === 'POST' ? { duplex: 'half' } : {}),
      cache: 'no-store',
      redirect: 'error',
      signal: request.signal,
    });
    const responseHeaders = new Headers({ 'Cache-Control': 'no-store' });
    for (const name of ['content-type', 'x-accel-buffering', 'x-metro-api-version']) {
      const value = upstream.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch {
    return Response.json({ error: '插件服务暂不可用' }, { status: 502 });
  }
}

export const GET = forward;
export const POST = forward;
