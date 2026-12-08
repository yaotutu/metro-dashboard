import type { ReactNode } from 'react';
import { FlipFaces, LiveValue, TileGlyph, type TileSpan } from '@/components/metro';
import { useTileDimensions } from '@/components/metro/useTileDimensions';
import { LOW_THRESHOLD, type ContentBlock } from '@metro-dashboard/plugin-sdk';
import QuotaWindow from './Meter';
import { meterPresentation } from './meter-presentation';

type MetersBlock = Extract<ContentBlock, { block: 'meters' }>;

/** Live tiles flip to their back face for a moment; the reset countdown lives there, like a real flip tile. */
function until(iso?: string): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const minutes = Math.round((ms - Date.now()) / 60_000);
  if (minutes <= 0) return '即将重置';
  if (minutes < 60) return `${minutes} 分钟后`;
  if (minutes < 2880) return `${Math.round(minutes / 60)} 小时后`;
  return `${Math.round(minutes / 1440)} 天后`;
}

/** The `meters` content block: quota-style gauges with a reset-countdown back face. */
export default function AccountCard({ spec, span, motionControl }: { spec: MetersBlock; span: TileSpan; motionControl?: ReactNode }) {
  const { title, source, icon, note } = spec;
  const dimensions = useTileDimensions(span);
  const { items, balance, showUsed } = meterPresentation(spec, dimensions);
  const count = items.length;
  // A number followed by a unit can use the same hierarchy as the other readouts.
  const balanceParts = balance?.match(/^([+-]?\d[\d,.]*)\s+([\p{L}][\p{L}\p{N}._-]*)$/u);
  const balanceAmount = balanceParts?.[1] ?? balance;
  const lowCount = spec.items.filter((item) => item.value <= (item.lowAt ?? LOW_THRESHOLD)).length;
  const resets = spec.items.flatMap((item) => {
    const at = until(item.resetsAt);
    return at ? [{ id: item.id, label: item.label, at }] : [];
  });
  const visibleResets = resets.slice(0, count);

  const badge = <LiveValue as="span" className="tile-badge" value={lowCount} hidden={lowCount === 0} />;
  const caption = (
    <footer className="account-label tile-caption-line">
      <h2 className="tile-caption" title={title}>{title}</h2>
      {showUsed ? source && <span className="tile-caption-meta" title={source}>{source}</span> : badge}
    </footer>
  );
  const groups = spec.groups ?? [];
  const visibleGroups = groups.slice(0, dimensions.columns >= 3 ? 2 : 1);
  const groupedFace = (reset: boolean) => <>
    {showUsed && badge}
    <div className="account-group-body">
      <div className="account-groups" data-columns={visibleGroups.length}>
        {visibleGroups.map(group => {
          const readings = spec.items.filter(item => item.groupId === group.id).slice(0, dimensions.rows > 1 ? 2 : 1);
          return <section key={group.id} className="account-group">
            <h3>{group.label}</h3>
            <dl>{readings.map(item => <div key={item.id}>
              <dt title={item.label}>{item.label}</dt>
              <dd><LiveValue value={reset ? until(item.resetsAt) ?? '—' : `${Math.round(item.value * 1000) / 10}%`} /></dd>
            </div>)}</dl>
            {!reset && group.detail && <p title={group.detail}>{group.detail}</p>}
          </section>;
        })}
      </div>
      {showUsed && <p className="account-group-meta">{[reset ? '额度重置' : note, groups.length > visibleGroups.length ? `另有 ${groups.length - visibleGroups.length} 个账号` : undefined].filter(Boolean).join(' · ')}</p>}
    </div>
    {caption}
  </>;
  const face = (
    <>
      {showUsed && badge}
      <div className="account-face">
        {(count > 0 || (showUsed && icon)) && (
          <div className="account-overview" data-single={count === 1}>
            {showUsed && count <= 2 && <TileGlyph icon={icon} className="account-symbol tile-glyph" />}
            {count > 0 && (
              <dl className="quota-windows" data-single={count === 1} data-many={count > 2}>
                {items.map((item) => <QuotaWindow key={item.id} item={item} showUsed={showUsed} />)}
              </dl>
            )}
          </div>
        )}
        {balanceAmount && (
          <p className="balance" data-primary={count === 0}>
            <span>余额</span>{' '}
            <span className="balance-readout" title={balance}>
              <LiveValue value={balanceAmount} />
              {balanceParts && <> <span>{balanceParts[2]}</span></>}
            </span>
          </p>
        )}
        {note && <p className="account-note" title={note}>{note}</p>}
      </div>
      {caption}
    </>
  );

  // The moving faces are hidden from assistive tech, so the description carries everything they show.
  const summary = [
    ...(note ? [note] : []),
    ...groups.map(group => [group.label, group.detail].filter(Boolean).join('：')),
    ...spec.items.map((item) => `${item.label} 剩余 ${Math.round(item.value * 100)}%`),
    ...(spec.balance ? [`余额 ${spec.balance}`] : []),
    ...resets.map(({ label, at }) => `${label} 重置 ${at}`),
  ].join('，');

  return (
    <article className="tile-view account-content" data-brief={!showUsed} data-narrow={dimensions.columns === 1} aria-label={`${[title, source].filter(Boolean).join(' · ')}${lowCount ? `，${lowCount} 项余量低` : ''}`}>
      <FlipFaces fullTile className="account-flip" description={summary} front={groups.length ? groupedFace(false) : face}
        back={groups.length ? (resets.length ? groupedFace(true) : undefined) : visibleResets.length ? (
          <>
            <div className="account-reset">
              {showUsed && <h3>额度重置</h3>}
              <ul>{visibleResets.map(({ id, label, at }) => <li key={id}><span title={label}>{label}</span><LiveValue value={at} /></li>)}</ul>
            </div>
            {caption}
          </>
        ) : undefined} />
      {motionControl && <div className="tile-motion-controls">{motionControl}</div>}
    </article>
  );
}
