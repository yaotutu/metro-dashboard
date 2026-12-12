/**
 * Magpie 适配器（本地 AI 网关，https://github.com/yetone/magpie）
 *
 * 数据源：
 *   GET {MAGPIE_URL}/v1/magpie/quotas    各账号额度（订阅型/套餐型/余额型，失败账号带 error）
 *   GET {MAGPIE_URL}/v1/magpie/accounts  账号清单（含被关掉的账号）
 *   GET {MAGPIE_URL}/v1/magpie/usage     近 30 天用量统计 + 按日序列
 */
import type { QuotaAccount, QuotaWindow } from '@metro-dashboard/quota-data';

export type UsageSummary = {
  periodLabel: string;
  stats: { label: string; value: string }[];
  series: { time: string; label: string; value: number }[];
};

interface MagpieWindow {
  name?: string;
  remaining?: number;
  resetsAt?: string | null;
}

interface MagpieQuotaEntry {
  user?: string;
  provider?: string;
  name?: string;
  balance?: string;
  error?: string;
  windows?: MagpieWindow[] | null;
}

interface MagpieUsage {
  since?: string;
  calls?: number;
  input?: number;
  output?: number;
  cache_read?: number;
  cost?: number;
  series?: { label?: string; time?: string; calls?: number }[];
}

type MagpieModel = { id?: string; owned_by?: string };

/** One row of the account roster: which providers exist, and whether they are switched on. */
interface MagpieAccountEntry {
  id?: string;
  user?: string;
  provider?: string;
  providerName?: string;
  on?: boolean;
}

/** 把 Magpie 的窗口名翻译为短中文标签（磁贴单行展示，尽量精简） */
function windowLabel(name: string): string {
  const n = name.toLowerCase().trim();
  const zh: Record<string, string> = {
    '5 hours': '5 小时',
    '7 days': '7 天',
    'image generation': '图像生成',
  };
  if (zh[n]) return zh[n];
  return name
    .replace(/\s*·\s*/g, '·')
    .replace(/hours?/i, '时')
    .replace(/days?/i, '天')
    .replace(/video/i, '视频');
}

function toWindow(idx: number, w: MagpieWindow): QuotaWindow | null {
  if (w == null) return null;
  const remaining = typeof w.remaining === 'number' ? w.remaining : null;
  if (remaining == null) return null;
  return {
    id: `w${idx}`,
    label: windowLabel(w.name ?? `窗口 ${idx + 1}`),
    remainingFraction: Math.max(0, Math.min(1, remaining / 100)),
    resetsAt: w.resetsAt || null,
  };
}

const compact = new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 });

function toAccount(entry: MagpieQuotaEntry, idx: number): QuotaAccount {
  return {
    id: `magpie:${entry.provider ?? idx}`,
    name: entry.name ?? entry.provider ?? `账号 ${idx + 1}`,
    error: entry.error,
    balance: entry.balance,
    windows: (entry.windows ?? [])
      .map((w, i) => toWindow(i, w))
      .filter((w): w is QuotaWindow => w != null),
  };
}

function toUsageSummary(u: MagpieUsage): UsageSummary {
  const stats = [
    { label: '调用次数', value: (u.calls ?? 0).toLocaleString('zh-CN') },
    { label: '费用', value: `$${(u.cost ?? 0).toFixed(2)}` },
    { label: '输入 tokens', value: compact.format(u.input ?? 0) },
    { label: '输出 tokens', value: compact.format(u.output ?? 0) },
    { label: '缓存读取', value: compact.format(u.cache_read ?? 0) },
  ];
  const series = (u.series ?? [])
    .filter((p) => p.time)
    .map((p) => ({ time: p.time as string, label: p.label ?? '', value: p.calls ?? 0 }))
    .slice(-14); // 只取最近 14 天
  return {
    periodLabel: `近 30 天（自 ${u.since?.slice(0, 10) ?? '—'}）`,
    stats,
    series,
  };
}

async function getJson<T>(path: string, signal: AbortSignal): Promise<T> {
  const base = (process.env.MAGPIE_URL ?? 'http://127.0.0.1:3425').replace(/\/$/, '');
  const response = await fetch(`${base}${path}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(8_000)]), cache: 'no-store',
  });
  if (!response.ok) throw new Error(`Magpie ${path} HTTP ${response.status}`);
  return response.json() as Promise<T>;
}

/**
 * Accounts Magpie knows but does not report quota for — a switched-off account
 * disappears from the quota list entirely. Keep it on the wall with the reason,
 * so the wall never loses a card without saying why.
 */
export function switchedOffAccounts(
  roster: { data?: MagpieAccountEntry[] } | undefined,
  known: readonly QuotaAccount[],
): QuotaAccount[] {
  const seen = new Set(known.map(({ id }) => id));
  return (roster?.data ?? []).flatMap((entry) => {
    const provider = entry.provider?.trim();
    if (!provider) return [];
    const id = `magpie:${provider}`;
    if (seen.has(id)) return [];
    seen.add(id);
    return [{
      id,
      name: entry.providerName?.trim() || provider,
      windows: [],
      error: entry.on === false ? '账号已停用' : '没有额度数据',
    }];
  });
}

export async function readMagpie(signal: AbortSignal) {
  const [quotasResult, usageResult, rosterResult] = await Promise.allSettled([
    getJson<{ data?: MagpieQuotaEntry[] }>('/v1/magpie/quotas', signal),
    getJson<MagpieUsage>('/v1/magpie/usage', signal).then(toUsageSummary),
    getJson<{ data?: MagpieAccountEntry[] }>('/v1/magpie/accounts', signal),
  ]);
  if (quotasResult.status === 'rejected') throw quotasResult.reason;
  const quotas = quotasResult.value;
  const usage = usageResult.status === 'fulfilled' ? usageResult.value : null;
  if (!Array.isArray(quotas?.data)) throw new Error('Magpie quotas did not return an account list');
  const accounts = quotas.data.map(toAccount);
  if (rosterResult.status === 'fulfilled') accounts.push(...switchedOffAccounts(rosterResult.value, accounts));
  if (accounts.length && accounts.every((account) => account.error) && !usage) {
    throw new Error('Magpie did not return usable quota or usage data');
  }
  return { accounts, usage };
}

export async function discoverMagpieChoices(field: string, signal: AbortSignal) {
  const roster = await getJson<{ data?: MagpieAccountEntry[] }>('/v1/magpie/accounts', signal);
  if (!Array.isArray(roster?.data)) throw new Error('Magpie 未返回账号列表');
  const active = roster.data.filter(entry => entry.on !== false && entry.provider);
  if (field === 'accountId') return active.flatMap(({ id, providerName, provider }) =>
    id ? [{ value: id, label: `${providerName || provider} · ${id}` }] : []);
  const catalog = await getJson<{ data?: MagpieModel[] }>('/v1/models', signal);
  if (!Array.isArray(catalog?.data)) throw new Error('Magpie 未返回模型目录');
  const providers = new Set(active.map(({ provider }) => provider));
  return catalog.data.flatMap(({ id, owned_by }) =>
    id && owned_by && id.startsWith(owned_by + '/') && providers.has(owned_by)
      ? [{ value: id, label: id }] : []);
}

export async function readMagpieSelection(selection: { modelId?: string; accountId?: string }, signal: AbortSignal) {
  const { modelId, accountId } = selection;
  type Result = { accountId?: string; error?: string; account: QuotaAccount | null };
  const fail = (error: string): Result[] => [{ error, account: null }];
  const [catalog, roster, quotas] = await Promise.all([
    modelId ? getJson<{ data?: MagpieModel[] }>('/v1/models', signal) : null,
    getJson<{ data?: MagpieAccountEntry[] }>('/v1/magpie/accounts', signal),
    getJson<{ data?: MagpieQuotaEntry[] }>('/v1/magpie/quotas', signal),
  ]);
  if (!Array.isArray(roster?.data) || !Array.isArray(quotas?.data) || (modelId && !Array.isArray(catalog?.data))) {
    throw new Error('Magpie did not return the requested directory or quota list');
  }
  let provider: string | undefined;
  if (modelId) {
    const model = catalog?.data?.find(entry => entry.id === modelId);
    if (!model) return fail('Magpie 模型目录中没有此 ID');
    provider = modelId.split('/')[0];
    if (!modelId.includes('/') || provider !== model.owned_by) return fail('此模型没有可确认的额度账号');
  }
  const accounts = roster.data;
  const quotaRows = quotas.data;
  const exact = roster.data.filter(entry => entry.id === accountId && accountId !== undefined);
  const candidates = accountId
    ? (exact.length ? exact : roster.data.filter(entry => entry.provider === accountId))
    : roster.data.filter(entry => entry.provider === provider);
  if (!candidates.length) return fail(accountId ? 'Magpie 账号列表中没有此 ID' : '此模型没有可用的额度账号');
  if (accountId && candidates.length !== 1) return fail(`有 ${candidates.length} 个候选额度账号，请填写唯一 accountId`);
  return candidates.map((selected): Result => {
    const failure = (error: string): Result => ({ accountId: selected.id, error, account: null });
    if (!selected.provider || (provider && selected.provider !== provider)) return failure('所选账号不属于此模型的提供方');
    if (selected.on === false) return failure('账号已停用');
    const siblings = accounts.filter(entry => entry.provider === selected.provider);
    const rows = quotaRows.filter(entry => entry.provider === selected.provider);
    // Magpie does not put account IDs on quota rows. Join by a unique provider/user pair,
    // or by provider only when both sides contain exactly one row and users do not conflict.
    const user = selected.user?.trim();
    const matches = user && siblings.filter(entry => entry.user?.trim() === user).length === 1
      ? rows.filter(entry => entry.user?.trim() === user) : [];
    const sole = siblings.length === 1 && rows.length === 1 && (!user || !rows[0].user?.trim() || rows[0].user.trim() === user);
    if (matches.length !== 1 && !sole) return failure('无法将所选账号唯一关联到额度记录');
    return { accountId: selected.id, account: toAccount(matches.length === 1 ? matches[0] : rows[0], 0) };
  });
}
