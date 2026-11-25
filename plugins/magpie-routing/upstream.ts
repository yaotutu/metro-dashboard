/**
 * Magpie 路由读取（实时 trace）
 *
 * 数据源：
 *   GET {MAGPIE_URL}/v1/magpie/trace            最近若干条路由记录：谁（agent）走了哪个模型
 *   GET {MAGPIE_URL}/v1/magpie/usage/requests   agent 显示名（体积较大，半小时取一次）
 *
 * trace 里每条记录是一次真实的路由：agent 发起请求，Magpie 选中一个账号/模型作答。
 * 这里的转换只保留磁贴需要的字段，原始 usage/prompt 全部丢弃。
 */

export type RoutingAgent = { id: string; name: string };
export type RoutingTarget = { id: string; name: string; provider: string };
export type RoutingHop = {
  id: string;
  seq: number;
  agent: string;
  target: string;
  status: number;
  ms: number;
  at: string;
};

export type RoutingTrace = {
  agents: RoutingAgent[];
  targets: RoutingTarget[];
  hops: RoutingHop[];
  totals: { requests: number; errors: number; rerouted: number };
};

interface MagpieRoute {
  seq?: number;
  id?: number;
  time?: string;
  agent?: string;
  provider?: string;
  model?: string;
  served?: string;
  status?: number;
  ms?: number;
  done?: boolean;
  order?: { name?: string; provider?: string; model?: string }[];
  /** 客户端会话 id：真实客户端（Claude Code、Codex……）发起的请求才有。 */
  session?: string;
  /** Magpie 内部会话 id：记忆、后台任务之类的内部请求挂在它下面。 */
  conv?: string;
}

export type { MagpieRoute };

interface MagpieTrace {
  routes?: MagpieRoute[];
  totals?: { requests?: number; errors?: number; rerouted?: number };
}

/** 磁贴左列最多四个 agent、右列最多四个模型（和 Magpie 自己的路由页一致）。 */
const MAX_NODES = 4;
/** 只保留最近的若干次路由，磁贴关心的是"此刻"的走向。 */
const MAX_HOPS = 40;
/** 一个节点多久没人用了就从墙上退场——不再被选中的模型不该一直挂着。 */
const NODE_TTL_MS = 60_000;
/** agent 显示名的缓存时长：usage/requests 体积较大，不值得每次刷新都取。 */
const AGENT_NAMES_TTL_MS = 30 * 60_000;

let agentNames: { at: number; names: Map<string, string> } | null = null;

async function getJson<T>(path: string, signal: AbortSignal, timeoutMs = 8_000): Promise<T> {
  const base = (process.env.MAGPIE_URL ?? 'http://127.0.0.1:3425').replace(/\/$/, '');
  const response = await fetch(`${base}${path}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]), cache: 'no-store',
  });
  if (!response.ok) throw new Error(`Magpie ${path} HTTP ${response.status}`);
  return response.json() as Promise<T>;
}

/** The trace is 60 fat records; keep the last read so a push does not refetch it twice. */
const TRACE_TTL_MS = 1_000;
let cachedTrace: { at: number; trace: MagpieTrace } | null = null;

/** Read the trace, reusing the last read for a moment. */
export async function readTrace(signal: AbortSignal, force = false): Promise<MagpieTrace> {
  if (!force && cachedTrace && Date.now() - cachedTrace.at < TRACE_TTL_MS) return cachedTrace.trace;
  const trace = await getJson<MagpieTrace>('/v1/magpie/trace', signal);
  cachedTrace = { at: Date.now(), trace };
  return trace;
}

/**
 * Magpie's live route stream: one event per routing step (started, model picked,
 * finished). It carries no data we need — the trace does — but it tells us the
 * moment something happened, so the tile does not wait for the next poll.
 */
export async function openRouteStream(signal: AbortSignal, onEvent: () => void): Promise<void> {
  const base = (process.env.MAGPIE_URL ?? 'http://127.0.0.1:3425').replace(/\/$/, '');
  const snapshot = await getJson<{ cursor?: string }>('/v1/magpie/route-events/snapshot', signal);
  const cursor = snapshot.cursor ?? '';
  const response = await fetch(`${base}/v1/magpie/route-events?after=${encodeURIComponent(cursor)}`, {
    headers: { Accept: 'text/event-stream' }, signal, cache: 'no-store',
  });
  if (!response.ok || !response.body) throw new Error(`Magpie route events HTTP ${response.status}`);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    for (let split = buffer.indexOf('\n\n'); split >= 0; split = buffer.indexOf('\n\n')) {
      const frame = buffer.slice(0, split);
      buffer = buffer.slice(split + 2);
      // 心跳只是保活，不算数据变化。
      if (frame.includes('event: route')) onEvent();
    }
  }
}

/** agent id → 显示名。取不到就退回 id本身，不影响磁贴。 */
async function readAgentNames(signal: AbortSignal): Promise<Map<string, string>> {
  if (agentNames && Date.now() - agentNames.at < AGENT_NAMES_TTL_MS) return agentNames.names;
  try {
    const data = await getJson<{ agents?: { id?: string; name?: string }[] }>('/v1/magpie/usage/requests', signal);
    const names = new Map<string, string>();
    for (const agent of data.agents ?? []) {
      if (agent.id && agent.name) names.set(agent.id, agent.name);
    }
    agentNames = { at: Date.now(), names };
    return names;
  } catch {
    return agentNames?.names ?? new Map();
  }
}

/** 模型名去掉厂商前缀：deepseek-ai/DeepSeek-V4.1-Flash → DeepSeek-V4.1-Flash。 */
function shortModel(model: string): string {
  const cut = model.lastIndexOf('/');
  return cut >= 0 ? model.slice(cut + 1) : model;
}

/**
 * Magpie 自己发起的请求：记忆写入、后台任务之类的内部会话。
 *
 * trace 给每条请求都带 agent 字段，Magpie 内部那条会被标成 `agent: "memory"`，
 * 显示名也是 Magpie 自己给的 "Memory"。但左列画的是"谁在跟 Magpie 说话"——
 * 内部请求不是客户端，不该占左列的位置。
 *
 * 认法：挂在 Magpie 内部会话（conv）上、又没有客户端会话（session）的，就是它自己发的。
 */
function isInternalRoute(route: MagpieRoute): boolean {
  return Boolean(route.conv) && !route.session;
}

function toHop(route: MagpieRoute, index: number): RoutingHop | null {
  const agent = route.agent;
  // 请求还在飞的时候，served 还没有，model 可能是"group"这样的占位；
  // 账号那一行（order）里已经写着它选中的模型——用它，磁砖上立刻就是真模型。
  const chosen = route.order?.[0]?.model;
  const served = route.served ?? chosen ?? route.model ?? route.provider;
  if (!agent || !served) return null;
  const provider = route.provider ?? route.order?.[0]?.provider ?? '';
  const seq = typeof route.seq === 'number' && Number.isFinite(route.seq) ? route.seq : index;
  return {
    id: `hop-${seq}`,
    seq,
    agent,
    target: `${provider}:${shortModel(served)}`,
    status: typeof route.status === 'number' ? route.status : route.done === false ? 0 : 200,
    ms: typeof route.ms === 'number' && Number.isFinite(route.ms) ? route.ms : 0,
    at: route.time ?? '',
  };
}

export async function readRouting(signal: AbortSignal): Promise<RoutingTrace> {
  const [trace, names] = await Promise.all([
    readTrace(signal),
    readAgentNames(signal),
  ]);
  const routes = Array.isArray(trace.routes) ? trace.routes : [];
  const parsed = toRoutingTrace(routes, names);
  if (!parsed.hops.length) throw new Error('Magpie trace did not return any routed request');
  return {
    ...parsed,
    totals: {
      requests: trace.totals?.requests ?? parsed.totals.requests,
      errors: trace.totals?.errors ?? parsed.totals.errors,
      rerouted: trace.totals?.rerouted ?? parsed.totals.rerouted,
    },
  };
}

/** 把 trace 里的原始记录压成磁贴要的形状：左列 agent、右列模型、几次路由。 */
export function toRoutingTrace(routes: readonly MagpieRoute[], names: ReadonlyMap<string, string>, now = Date.now()): RoutingTrace {
  const parsed = routes.flatMap((route, index) => {
    // Magpie 自己发的请求不算路由，不进左列。
    if (isInternalRoute(route)) return [];
    const hop = toHop(route, index);
    return hop ? [hop] : [];
  });

  // 一次请求在 trace 里留下两条：开始时的一条（还在飞）和结束时的一条。
  // 合成一条：序号取开始那次的（鸟在请求发出的那一刻就飞），状态和耗时取结束那次的。
  const merged = new Map<string, RoutingHop>();
  for (const hop of parsed) {
    const key = `${hop.agent}|${hop.target}|${hop.at}`;
    const seen = merged.get(key);
    if (!seen) {
      merged.set(key, hop);
      continue;
    }
    const finished = seen.status === 0 && hop.status !== 0;
    const earlier = seen.seq <= hop.seq;
    merged.set(key, finished && earlier ? { ...seen, status: hop.status, ms: hop.ms } : seen);
  }
  const requests = [...merged.values()];

  // 只留还在活跃期里的路由：一分钟没人用的模型就该退场，而不是一直挂着。
  // 网关闲着、一条都不剩时保留最近一次，画面不至于空掉。
  const ageOf = (hop: RoutingHop) => {
    const at = Date.parse(hop.at);
    return Number.isFinite(at) ? now - at : 0;
  };
  const alive = requests.filter((hop) => ageOf(hop) <= NODE_TTL_MS);
  const hops = (alive.length ? alive : requests.slice(-1)).slice(-MAX_HOPS);

  // 每个目标模型配上它所属的账号（Magpie 路由页右列显示的就是账号）。
  const accounts = new Map<string, string>();
  for (const route of routes) {
    // 和 toHop 用同一套解析，ID 才对得上。
    const served = route.served ?? route.order?.[0]?.model ?? route.model ?? route.provider;
    if (!served) continue;
    const provider = route.provider ?? route.order?.[0]?.provider ?? '';
    const id = `${provider}:${shortModel(served)}`;
    if (!accounts.has(id)) accounts.set(id, route.order?.[0]?.name ?? provider);
  }

  // 左列和右列只留最近出现的节点，磁贴放得下，磁贴也读得懂。
  const agentIds: string[] = [];
  const targetIds: string[] = [];
  for (const hop of [...hops].reverse()) {
    if (!agentIds.includes(hop.agent)) agentIds.push(hop.agent);
    if (!targetIds.includes(hop.target)) targetIds.push(hop.target);
  }
  const agents = agentIds.slice(0, MAX_NODES).map((id) => ({ id, name: names.get(id) ?? id }));
  const targets = targetIds.slice(0, MAX_NODES).map((id) => {
    const cut = id.indexOf(':');
    return { id, name: cut >= 0 ? id.slice(cut + 1) : id, provider: accounts.get(id) ?? '' };
  });
  const agentSet = new Set(agents.map(({ id }) => id));
  const targetSet = new Set(targets.map(({ id }) => id));
  return {
    agents,
    targets,
    hops: hops.filter((hop) => agentSet.has(hop.agent) && targetSet.has(hop.target)),
    totals: { requests: hops.length, errors: 0, rerouted: 0 },
  };
}
