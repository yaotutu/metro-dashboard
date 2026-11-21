import type { QuotaWidget } from '@/lib/dashboard/widgets';

const percent = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 1 });

export default function QuotaValue({ window: quota }: { window: QuotaWidget['windows'][number] }) {
  const remaining = Math.min(1, Math.max(0, quota.remainingFraction));
  const remainingText = percent.format(remaining);

  return (
    <div className="quota-window">
      <dt>{quota.label}</dt>
      <dd className="remaining-value" data-low={remaining <= 0.25}>
        <span className="sr-only">剩余</span>
        <strong key={remainingText} className="live-value">{remainingText.slice(0, -1)}<span>%</span></strong>
      </dd>
      <dd className="used-value">已用 {percent.format(1 - remaining)}</dd>
    </div>
  );
}
