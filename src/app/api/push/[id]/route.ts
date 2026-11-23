import { findPushSlot, loadPushRecord, PushError, resolvePushedTile, savePushedTile, verifyPushToken } from '@/lib/server/push-tiles';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

function bearer(request: Request): string | null {
  const match = /^Bearer\s+(.+)$/i.exec(request.headers.get('authorization') ?? '');
  return match?.[1]?.trim() ?? null;
}

function unauthorized() {
  return Response.json({ error: 'missing or invalid bearer token' }, { status: 401, headers: NO_STORE });
}

async function authenticate(request: Request, id: string) {
  const slot = findPushSlot(id);
  if (!slot) {
    return { response: Response.json({ error: `unknown push tile "${id}"` }, { status: 404, headers: NO_STORE }) };
  }
  if (!verifyPushToken(slot, bearer(request))) return { response: unauthorized() };
  return { slot };
}

/** Write one pushed tile: the bearer scope is exactly this slot's ID. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const gate = await authenticate(request, id);
  if ('response' in gate) return gate.response;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'request body must be a JSON object' }, { status: 400, headers: NO_STORE });
  }
  try {
    const tile = resolvePushedTile(gate.slot, body);
    const updatedAt = savePushedTile(gate.slot.id, tile);
    return Response.json({ ok: true, id: gate.slot.id, updatedAt, tile }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof PushError) {
      return Response.json({ error: error.message }, { status: error.status, headers: NO_STORE });
    }
    throw error;
  }
}

/** Read back what a slot currently shows — same bearer scope as POST. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const gate = await authenticate(request, id);
  if ('response' in gate) return gate.response;
  const record = loadPushRecord(gate.slot.id);
  if (!record) return Response.json({ id: gate.slot.id, pushed: false }, { headers: NO_STORE });
  return Response.json({ id: gate.slot.id, pushed: true, updatedAt: record.updatedAt, tile: record.tile }, { headers: NO_STORE });
}
