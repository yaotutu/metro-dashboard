/**
 * Magpie 适配器（本地 AI 网关，https://github.com/yetone/magpie）
 *
 * 数据源：
 *   GET {MAGPIE_URL}/v1/magpie/quotas  各账号额度（订阅型/套餐型/余额型，失败账号带 error）
 *   GET {MAGPIE_URL}/v1/magpie/usage   近 30 天用量统计 + 按日序列
 */
import type {
  PlatformResult,
  QuotaAccount,
  QuotaAdapter,
  QuotaWindow,
  UsageSeriesPoint,
  UsageSummary,
} from '../types';

const BASE_URL = (process.env.MAGPIE_URL ?? 'http://127.0.0.1:3425').replace(/\/$/, '');

interface MagpieWindow {
  name?: string;
  used?: number;
  remaining?: number;
  resetsAt?: string | null;
}

interface MagpieQuotaEntry {
  provider?: string;
  name?: string;
  kind?: string;
  plan?: string;
  user?: string;
  balance?: string;
  error?: string;
  readAt?: string;
  lastServedAt?: string;
  windows?: MagpieWindow[] | null;
}

interface MagpieUsage {
  period?: string;
  since?: string;
  calls?: number;
  errors?: number;
  input?: number;
  output?: number;
  cache_read?: number;
  cost?: number;
  series?: { label?: string; time?: string; calls?: number }[];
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
  const kind =
    entry.kind === 'subscription' || entry.kind === 'balance' || entry.kind === 'plan'
      ? entry.kind
      : 'plan';
  const subtitleParts = [entry.plan?.toUpperCase(), entry.user].filter(Boolean);
  return {
    id: `magpie:${entry.provider ?? idx}`,
    name: entry.name ?? entry.provider ?? `账号 ${idx + 1}`,
    subtitle: subtitleParts.join(' · ') || undefined,
    kind,
    status: entry.error ? 'error' : 'ok',
    error: entry.error,
    balance: entry.balance,
    readAt: entry.readAt ?? entry.lastServedAt,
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
  const series: UsageSeriesPoint[] = (u.series ?? [])
    .filter((p) => p.time)
    .map((p) => ({ time: p.time as string, label: p.label ?? '', value: p.calls ?? 0 }))
    .slice(-14); // 只取最近 14 天
  return {
    periodLabel: `近 30 天（自 ${u.since?.slice(0, 10) ?? '—'}）`,
    stats,
    series,
    seriesLabel: '每日调用次数（近 14 天）',
  };
}

async function getJson<T>(path: string, timeoutMs = 8000): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${BASE_URL}${path}`, { signal: ctrl.signal, cache: 'no-store' });
    if (!res.ok) throw new Error(`${path} HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export const magpieAdapter: QuotaAdapter = {
  id: 'magpie',
  displayName: 'Magpie',
  description: '本地 AI 网关：各中转账号额度 + 30 天用量',
  async fetch(): Promise<PlatformResult> {
    const fetchedAt = new Date().toISOString();
    // quotas 是主数据；usage 是附加数据，失败不影响主展示
    const [quotasSettled, usageSettled] = await Promise.allSettled([
      getJson<{ data?: MagpieQuotaEntry[] }>('/v1/magpie/quotas'),
      getJson<MagpieUsage>('/v1/magpie/usage'),
    ]);

    if (quotasSettled.status === 'rejected') {
      const reason = String(quotasSettled.reason?.message ?? quotasSettled.reason);
      throw new Error(
        `无法连接 Magpie 网关（${BASE_URL}）：${reason}。请确认 Magpie 正在运行，或通过 MAGPIE_URL 修改地址。`,
      );
    }

    const accounts = (quotasSettled.value.data ?? []).map(toAccount);
    const usage =
      usageSettled.status === 'fulfilled' ? toUsageSummary(usageSettled.value) : null;

    const allFailed = accounts.length > 0 && accounts.every((a) => a.status === 'error');
    return {
      adapterId: 'magpie',
      displayName: 'Magpie',
      status: allFailed ? 'partial' : 'ok',
      accounts,
      usage,
      fetchedAt,
    };
  },
};
