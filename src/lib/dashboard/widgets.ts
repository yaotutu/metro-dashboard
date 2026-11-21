import type { MetroStatData, MetroStatFace, TileIcon, TileSpan, TileTone } from '../../components/metro/types';

/** Sizes, hues and icons come from the Metro tile kit (src/components/metro). */
export { tileSizes, tileTones } from '../../components/metro/types';
export type { TileSpan, TileTone, TileIcon } from '../../components/metro/types';

type WidgetBase = {
  /** Stable within the source across refreshes. */
  id: string;
  span: TileSpan;
  tone?: TileTone;
};

/** One face of a metric tile; MetroStat renders this shape directly. */
export type MetricFace = MetroStatFace;
export type MetricData = MetroStatData;

type QuotaWindowData = { id: string; label: string; remainingFraction: number; resetsAt?: string | null };
export type QuotaWidget = WidgetBase & {
  kind: 'quota';
  title: string;
  source: string;
  icon: TileIcon;
  windows: readonly QuotaWindowData[];
  balance?: string;
};

export type MetricWidget = WidgetBase & MetricData & { kind: 'metric'; variant?: 'iconic' | 'headline' };
export type MetricGroupWidget = WidgetBase & {
  kind: 'metric-group';
  label: string;
  items: readonly (Pick<MetricData, 'title' | 'primary'> & { id: string; tone?: TileTone })[];
  columns?: number;
  compactColumns?: number;
};

export type TrendPoint = { id: string; label: string; value: number };
export type TrendWidget = WidgetBase & {
  kind: 'trend';
  title: string;
  source: string;
  unit?: string;
  valueLabel: string;
  latestSuffix?: string;
  /** Source owns chronological order; the last item is the most recent. */
  points: readonly TrendPoint[];
};

export type NoticeWidget = WidgetBase & { kind: 'notice'; title: string; text: string; source?: string; icon?: TileIcon };
export type DashboardWidget = QuotaWidget | MetricWidget | MetricGroupWidget | TrendWidget | NoticeWidget;

/** A source validates and translates its external payload to display-only data. */
export interface WidgetSource {
  id: string;
  refreshMs?: number;
  read(signal: AbortSignal): Promise<readonly DashboardWidget[]>;
}
