import { Asterisk, Bird, Code, Database, Download, Hexagon, Moon, Rocket, SquareTerminal, Terminal } from 'lucide-react';
import type { AgentGlyph } from './agentGlyphs';

/** 图标键 → 画法。磁贴上真正的字形由这里决定。 */
export const AGENT_GLYPH_ICONS = {
  asterisk: Asterisk,
  bird: Bird,
  code: Code,
  database: Database,
  download: Download,
  hexagon: Hexagon,
  moon: Moon,
  rocket: Rocket,
  'square-terminal': SquareTerminal,
  terminal: Terminal,
} satisfies Record<AgentGlyph, typeof Terminal>;
