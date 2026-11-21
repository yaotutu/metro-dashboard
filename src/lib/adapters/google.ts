/**
 * Google 适配器 —— Antigravity / Gemini 订阅额度（Google 账号 OAuth）。
 *
 * 原理（逆向 Antigravity CLI 得到）：
 *   POST https://daily-cloudcode-pa.googleapis.com/v1internal:retrieveUserQuotaSummary
 *   Authorization: Bearer <access_token>（来自 ~/.gemini/antigravity-cli/antigravity-oauth-token）
 *   User-Agent: antigravity/cli/x.y.z (aidev_client; ...)   ← 必需，否则 403 SUBSCRIPTION_REQUIRED
 *   Body: {}
 *
 * 返回 groups[] → buckets[]（bucketId / window / remainingFraction / resetTime）。
 *
 * token 过期处理：Google 不允许无 client_secret 的自主刷新（secret 内置在 CLI 中），
 * 因此过期时拉起一次 agy CLI 让它自己刷新 token 文件，然后重读。仍失败则提示重新登录。
 */
import { execFile } from 'child_process';
import { readFile } from 'fs/promises';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import type { PlatformResult, QuotaAccount, QuotaAdapter, QuotaWindow } from '../types';

const execFileAsync = promisify(execFile);

const TOKEN_FILE =
  process.env.GOOGLE_TOKEN_FILE ??
  path.join(os.homedir(), '.gemini', 'antigravity-cli', 'antigravity-oauth-token');
const QUOTA_URL =
  process.env.GOOGLE_QUOTA_URL ??
  'https://daily-cloudcode-pa.googleapis.com/v1internal:retrieveUserQuotaSummary';
/** 已知可用值（抓包自 agy 1.5.13）；Google 校验该 UA，升级 CLI 后如 403 可用环境变量覆盖 */
const USER_AGENT =
  process.env.GOOGLE_ANTIGRAVITY_UA ??
  'antigravity/cli/1.5.13 (aidev_client; os_type=darwin; arch=amd64; cl=1025641825; auth_method=consumer)';
const AGY_BIN = process.env.AGY_BIN ?? path.join(os.homedir(), '.gemini', 'bin', 'agy');

interface TokenFile {
  token?: { access_token?: string; refresh_token?: string; expiry?: string };
  auth_method?: string;
}

interface QuotaBucket {
  bucketId?: string;
  displayName?: string;
  window?: string;
  resetTime?: string;
  description?: string;
  remainingFraction?: number;
}

interface QuotaGroup {
  displayName?: string;
  description?: string;
  buckets?: QuotaBucket[];
}

const WINDOW_ZH: Record<string, string> = {
  weekly: '周额度',
  '5h': '5 小时',
  daily: '日额度',
  monthly: '月额度',
};

async function readToken(): Promise<TokenFile> {
  try {
    return JSON.parse(await readFile(/*turbopackIgnore: true*/ TOKEN_FILE, 'utf8')) as TokenFile;
  } catch {
    throw new Error(
      `未找到 Google 登录凭证（${TOKEN_FILE}）。请先安装并登录一次 Antigravity CLI（agy）。`,
    );
  }
}

function isFresh(t: TokenFile): boolean {
  const expiry = t.token?.expiry ? Date.parse(t.token.expiry) : NaN;
  if (!Number.isFinite(expiry)) return false;
  return expiry - Date.now() > 60_000;
}

/** token 过期时拉起 agy 触发其内部刷新，再重读文件（最多重试几秒） */
async function refreshViaCli(): Promise<void> {
  try {
    await execFileAsync(AGY_BIN, ['-p', '/usage'], { timeout: 40_000 });
  } catch {
    // agy 退出码非 0 也可能已完成 token 刷新，继续验证文件
  }
  for (let i = 0; i < 5; i++) {
    if (isFresh(await readToken())) return;
    await new Promise((r) => setTimeout(r, 1500));
  }
}

async function getAccessToken(): Promise<string> {
  let tokenFile = await readToken();
  if (!isFresh(tokenFile)) {
    await refreshViaCli();
    tokenFile = await readToken();
  }
  if (!isFresh(tokenFile) || !tokenFile.token?.access_token) {
    throw new Error(
      'Google 登录凭证已过期且自动刷新失败。请手动运行一次 agy（任意命令）完成登录后重试。',
    );
  }
  return tokenFile.token.access_token;
}

function toAccount(group: QuotaGroup, idx: number): QuotaAccount {
  const windows: QuotaWindow[] = (group.buckets ?? [])
    .filter((b) => typeof b.remainingFraction === 'number')
    .map((b, i) => ({
      id: b.bucketId ?? `b${i}`,
      label: WINDOW_ZH[b.window ?? ''] ?? b.displayName ?? '额度',
      remainingFraction: Math.max(0, Math.min(1, (b.remainingFraction as number))),
      resetsAt: b.resetTime ?? null,
      note: b.description,
    }));
  return {
    id: `google:${idx}`,
    name: group.displayName ?? `分组 ${idx + 1}`,
    subtitle: group.description,
    kind: 'subscription',
    status: 'ok',
    windows,
  };
}

async function callQuotaApi(accessToken: string): Promise<{ groups?: QuotaGroup[] }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12_000);
  try {
    const res = await fetch(QUOTA_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'User-Agent': USER_AGENT,
      },
      body: '{}',
      signal: ctrl.signal,
      cache: 'no-store',
    });
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const err = body.error as { message?: string; status?: string } | undefined;
      const message = err?.message ?? `HTTP ${res.status}`;
      throw new Error(`Google 额度接口返回 ${res.status}（${err?.status ?? ''}）：${message}`);
    }
    return body as { groups?: QuotaGroup[] };
  } finally {
    clearTimeout(timer);
  }
}

export const googleAdapter: QuotaAdapter = {
  id: 'google',
  displayName: 'Google AI',
  description: 'Antigravity / Gemini 订阅额度（Google 账号）',
  async fetch(): Promise<PlatformResult> {
    const accessToken = await getAccessToken();
    const data = await callQuotaApi(accessToken);
    const accounts = (data.groups ?? []).map(toAccount);
    return {
      adapterId: 'google',
      displayName: 'Google AI',
      status: accounts.length > 0 ? 'ok' : 'partial',
      error: accounts.length === 0 ? '接口未返回任何额度分组' : undefined,
      accounts,
      usage: null,
      fetchedAt: new Date().toISOString(),
    };
  },
};
