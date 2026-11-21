import type { QuotaWidget } from '@/lib/dashboard/widgets';
import { FlipFaces, TileGlyph } from '@/components/metro';
import QuotaWindow from './Meter';

/** Live tiles flip to their back face for a moment; the reset countdown lives there, like a real flip tile. */
function until(iso?: string | null): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const minutes = Math.round((ms - Date.now()) / 60_000);
  if (minutes <= 0) return '即将重置';
  if (minutes < 60) return `${minutes} 分钟后`;
  if (minutes < 2880) return `${Math.round(minutes / 60)} 小时后`;
  return `${Math.round(minutes / 1440)} 天后`;
}

export default function AccountCard({ widget, order = 0 }: { widget: QuotaWidget; order?: number }) {
  const { title, source, windows, balance, icon } = widget;
  const count = windows.length;
  const lowCount = windows.filter((window) => window.remainingFraction <= 0.25).length;
  const resets = windows.flatMap((window) => {
    const at = until(window.resetsAt);
    return at ? [{ label: window.label, at }] : [];
  });

  const face = (
    <div className="account-face" data-single={count === 1}>
      {count <= 2 && <TileGlyph icon={icon} className="account-symbol" strokeWidth={1.7} />}
      {count > 0 && (
        <dl className="quota-windows" data-single={count === 1} data-many={count > 2}>
          {windows.map((window) => <QuotaWindow key={window.id} window={window} />)}
        </dl>
      )}
      {balance && (
        <p className="balance" data-primary={count === 0}><span>余额 </span><strong className="live-value" key={balance}>{balance}</strong></p>
      )}
    </div>
  );

  // The moving faces are hidden from assistive tech, so the description carries everything they show.
  const summary = [
    ...windows.map((window) => `${window.label} 剩余 ${Math.round(window.remainingFraction * 100)}%`),
    ...(balance ? [`余额 ${balance}`] : []),
    ...resets.map(({ label, at }) => `${label} 重置 ${at}`),
  ].join('，');

  return (
    <article className="account-content" data-flip={resets.length > 0}
      aria-label={`${source} · ${title}${lowCount ? `，${lowCount} 项余量低` : ''}`}>
      {resets.length ? (
        <FlipFaces className="account-flip" pace={12.5 + ((order * 7) % 11) * 0.85}
          description={summary}
          front={face}
          back={(
            <div className="account-face account-reset">
              <h3>重置</h3>
              <ul>{resets.map(({ label, at }) => <li key={label}><span>{label}</span><strong>{at}</strong></li>)}</ul>
            </div>
          )} />
      ) : face}
      {lowCount > 0 && <span key={lowCount} className="tile-badge" aria-hidden="true">{lowCount}</span>}
      <footer className="account-label">
        <h2 className="tile-caption">{title}</h2>
        <span>{source}</span>
      </footer>
    </article>
  );
}
