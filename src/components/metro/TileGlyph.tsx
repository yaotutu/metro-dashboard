import { Activity, AlertTriangle, Bird, CalendarDays, CircleDollarSign, Download, Gauge, Info, Layers, Settings, Sparkles, Upload, Wallet } from 'lucide-react';
import type { TileIcon } from './types';

const glyphs = {
  activity: Activity, alert: AlertTriangle, bird: Bird, calendar: CalendarDays, cost: CircleDollarSign, download: Download,
  gauge: Gauge, info: Info, layers: Layers, settings: Settings, sparkles: Sparkles, upload: Upload, wallet: Wallet,
} satisfies Record<TileIcon, typeof Activity>;

export function TileGlyph({ icon, className, strokeWidth = 1.8 }: { icon?: TileIcon; className?: string; strokeWidth?: number }) {
  const Glyph = icon && glyphs[icon];
  return Glyph ? <Glyph aria-hidden="true" className={className} strokeWidth={strokeWidth} /> : null;
}
