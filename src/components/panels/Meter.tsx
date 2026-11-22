import { LiveValue } from '@/components/metro';

const percent = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 1 });

/** One gauge of a `meters` block: label, remaining share, used share. */
export default function QuotaValue({ item }: { item: { label: string; value: number } }) {
  const remaining = Math.min(1, Math.max(0, item.value));
  const remainingText = percent.format(remaining);

  return (
    <div className="quota-window">
      <dt>{item.label}</dt>
      <dd className="remaining-value" data-low={remaining <= 0.25}>
        <span className="sr-only">剩余</span>
        <LiveValue value={remainingText}>{remainingText.slice(0, -1)}<span>%</span></LiveValue>
      </dd>
      <dd className="used-value">已用 {percent.format(1 - remaining)}</dd>
    </div>
  );
}
