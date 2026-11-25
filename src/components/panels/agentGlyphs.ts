/**
 * Agent 名字 → 图标。
 *
 * 左列的 agent 名字又长又不齐，换成图标一眼就认得出来，列也窄了。
 * Magpie 的 agent 集合很小很稳定：按 id 认最稳（显示名随时会改，id 不会），
 * 显示名作为兜底。认不出来的都给终端图标——agent 本来就是个客户端。
 */

export type AgentGlyph =
  | 'asterisk'
  | 'bird'
  | 'code'
  | 'database'
  | 'download'
  | 'hexagon'
  | 'moon'
  | 'rocket'
  | 'square-terminal'
  | 'terminal';

export const AGENT_GLYPHS: Record<string, AgentGlyph> = {
  claude: 'asterisk', // Anthropic 的星芒
  'claude code': 'asterisk',
  codex: 'code',
  kimi: 'moon', // Moonshot
  'kimi code': 'moon',
  agy: 'rocket', // Antigravity：飞
  antigravity: 'rocket',
  'antigravity cli': 'rocket',
  t3code: 'square-terminal',
  't3 code': 'square-terminal',
  curl: 'download',
  node: 'hexagon', // Node.js 的六边形
  memory: 'database',
  magpie: 'bird',
};

export const FALLBACK_AGENT_GLYPH: AgentGlyph = 'terminal';

const normalize = (value: string) => value.trim().toLowerCase();

/** 先按 id 找，再按显示名找，都没有就用通用图标。 */
export function agentGlyph(id: string, name: string): AgentGlyph {
  return AGENT_GLYPHS[normalize(id)] ?? AGENT_GLYPHS[normalize(name)] ?? FALLBACK_AGENT_GLYPH;
}
