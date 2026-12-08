import { useId, useRef } from 'react';
import { TileGlyph } from '@/components/metro/TileGlyph';
import type { TileSpan } from '@/components/metro/types';
import { useTileDimensions } from '@/components/metro/useTileDimensions';
import type { ContentBlock } from '@metro-dashboard/plugin-sdk';

type NoteBlock = Extract<ContentBlock, { block: 'text' }>;

export default function NoteCard({ spec, span }: { spec: NoteBlock; span: TileSpan }) {
  const { columns, rows } = useTileDimensions(span);
  const { title, text, source, icon } = spec;
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const flow = rows === 1 && columns > 1 ? 'strip' : rows > columns ? 'tall' : 'stack';
  const titleOnly = columns === 1 && rows === 1;
  const showDetails = columns >= 2 && rows >= 2;

  return (
    <article className="tile-view notice-content" data-title-only={titleOnly} data-flow={flow}>
      <header className="notice-heading">
        {showDetails && <TileGlyph icon={icon} className="tile-glyph" />}
        <h2 className="tile-caption" title={title}>
          <button type="button" className="notice-open" aria-haspopup="dialog"
            onClick={() => dialog.current?.showModal()}>{title}</button>
        </h2>
      </header>
      <p className={titleOnly ? 'sr-only' : 'notice-copy'} data-rows={rows} title={text}>{text}</p>
      {source && <small className={showDetails ? 'notice-source' : 'sr-only'} title={source}>{source}</small>}
      <dialog ref={dialog} className="notice-dialog" aria-labelledby={titleId}>
        <h2 id={titleId}>{title}</h2>
        <p>{text}</p>
        {source && <small>{source}</small>}
        <form method="dialog"><button type="submit">关闭便签</button></form>
      </dialog>
    </article>
  );
}
