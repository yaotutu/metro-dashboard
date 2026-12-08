import { LiveValue } from '@/components/metro';
import { LOW_THRESHOLD } from '@metro-dashboard/plugin-sdk';

const percent = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 1 });

/** One gauge of a `meters` block: label, remaining share, optionally used share. */
export default function QuotaValue({ item, showUsed }: { item: { label: string; value: number; lowAt?: number }; showUsed: boolean }) {
  const remaining = item.value;
  const remainingText = percent.format(remaining);

  return (
    <div className="quota-window">
      <dt title={item.label}>{item.label}</dt>
      <dd className="remaining-value" data-low={remaining <= (item.lowAt ?? LOW_THRESHOLD)}>
        <span className="sr-only">剩余</span>
        <LiveValue value={remainingText}>{remainingText.slice(0, -1)}<span>%</span></LiveValue>
      </dd>
      {showUsed && <dd className="used-value">已用 {percent.format(1 - remaining)}</dd>}
    </div>
  );
}
