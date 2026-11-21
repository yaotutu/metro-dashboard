/**
 * 统一额度数据模型 —— 本项目的「通用能力」层。
 *
 * 任何平台（Magpie / Google / 未来的 OpenAI、Anthropic……）的适配器，
 * 最终都归一到这几个结构上；前端只消费这个模型，不感知具体平台。
 */

/** 单个额度窗口的剩余比例分档，由前端根据 remainingFraction 计算 */
export type Severity = 'good' | 'warning' | 'critical';

export interface QuotaWindow {
  /** 窗口唯一 id，如 '5h' | 'weekly' | 'gemini-weekly' */
  id: string;
  /** 展示名，如「5 小时额度」「周额度」 */
  label: string;
  /** 剩余比例 0..1（归一化后的唯一权威字段） */
  remainingFraction: number;
  /** 重置时间 ISO 字符串 */
  resetsAt?: string | null;
  /** 补充说明（如「将于 4 天 20 小时后完全恢复」） */
  note?: string;
}

export interface QuotaAccount {
  /** 平台内唯一 id */
  id: string;
  /** 展示名，如 'Codex'、'Gemini Models' */
  name: string;
  /** 副标题：套餐 / 账号邮箱 / 模型列表等 */
  subtitle?: string;
  kind: 'subscription' | 'plan' | 'balance';
  status: 'ok' | 'error';
  /** 账号级错误（如「该平台已下线余额接口」），有错误时窗口可能为空 */
  error?: string;
  windows: QuotaWindow[];
  /** 余额文本，如 '62360.22 credits' */
  balance?: string;
  /** 数据读取时间 ISO */
  readAt?: string;
}

export interface UsageStat {
  label: string;
  value: string;
}

export interface UsageSeriesPoint {
  /** ISO 时间，用于排序与 tooltip */
  time: string;
  /** 展示标签，如 '11月20日' */
  label: string;
  value: number;
}

/** 平台级用量汇总（可选，有 30 天统计的平台才提供） */
export interface UsageSummary {
  periodLabel: string;
  stats: UsageStat[];
  series?: UsageSeriesPoint[];
  seriesLabel?: string;
}

export interface PlatformResult {
  adapterId: string;
  displayName: string;
  /** ok = 全部成功；partial = 拿到了部分数据；error = 整个平台失败 */
  status: 'ok' | 'partial' | 'error';
  error?: string;
  accounts: QuotaAccount[];
  usage?: UsageSummary | null;
  fetchedAt: string;
}

/**
 * 适配器契约 —— 新增一个平台只需实现这个接口并注册到 adapters/index.ts。
 */
export interface QuotaAdapter {
  id: string;
  displayName: string;
  description: string;
  /** 拉取并归一化该平台的额度数据。实现内部不应抛出致命异常之外的问题：
   *  单账号失败请落到对应 QuotaAccount.status='error'，整体失败才 reject。 */
  fetch(): Promise<PlatformResult>;
}

export interface QuotasResponse {
  fetchedAt: string;
  platforms: PlatformResult[];
}
