/**
 * 模型显示名。
 *
 * 上游给的型号是给机器看的：MiniMax-M3.1-Flash、gemini-4-neon、deepseek-ai/…，
 * 墙上读不完，右列那一格也放不下。右列下面本来就有一行厂商，模型名里
 * 重复厂商的那段就不用再说一遍。
 *
 * 顺序：表里写死的先用表里的；没有再按规则缩——去掉重复的厂商前缀、
 * 短横线换成空格、每个词改成该有的写法。
 */

/** 型号写死的短名：规则照顾不到的、或者只想换个说法的，写在这里。 */
export const MODEL_LABELS: Record<string, string> = {
  'minimax-m3.1-flash': 'M3.1 Flash',
  'gpt-5.1-codex': 'GPT-5.1 Codex',
  'kimi-for-coding': 'Kimi Coding',
};

/** 家族名：稳定的，改的是写法不是型号。 */
const FAMILY_WORDS: Record<string, string> = {
  ai: 'AI',
  claude: 'Claude',
  codex: 'Codex',
  deepseek: 'DeepSeek',
  gemini: 'Gemini',
  glm: 'GLM',
  gpt: 'GPT',
  kimi: 'Kimi',
  llama: 'Llama',
  minimax: 'MiniMax',
  qwen: 'Qwen',
  qwq: 'QwQ',
  sd: 'SD',
  veo: 'Veo',
};

/** 一个词该有的写法：家族名按约定缩写，其余首字母大写。 */
function titleWord(word: string): string {
  const known = FAMILY_WORDS[word.toLowerCase()];
  if (known) return known;
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** 厂商词：账号名里第一个词（"MiniMax (China)" → "MiniMax"）。 */
function vendorWord(provider: string): string {
  return provider.trim().split(/[\s(]/)[0]?.toLowerCase() ?? '';
}

export function modelLabel(name: string, provider = ''): string {
  const raw = name.trim();
  if (!raw) return '';
  const pinned = MODEL_LABELS[raw.toLowerCase()];
  if (pinned) return pinned;

  // 厂商下面已经有一行了，模型名里重复的那段就别再说一遍。
  // 剩下的还得像个型号（带数字），否则说明开头那个词不是厂商。
  const vendor = vendorWord(provider);
  let body = raw;
  if (vendor && raw.toLowerCase().startsWith(`${vendor}-`)) {
    const rest = raw.slice(vendor.length + 1);
    if (/\d/.test(rest)) body = rest;
  }

  const words = body.replace(/[-_]+/g, ' ').split(/\s+/).filter(Boolean).map(titleWord);
  return words.join(' ') || raw;
}
