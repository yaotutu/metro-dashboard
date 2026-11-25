import { TileGlyph } from '@/components/metro/TileGlyph';
import type { TileSpan } from '@/components/metro/types';
import { useTileDimensions } from '@/components/metro/useTileDimensions';
import type { ContentBlock } from '@/lib/protocol/manifest';

type NoteBlock = Extract<ContentBlock, { block: 'text' }>;

export default function NoteCard({ spec, span }: { spec: NoteBlock; span: TileSpan }) {
  const { columns, rows } = useTileDimensions(span);
  const { title, text, source, icon } = spec;
  const titleOnly = columns === 1 && rows === 1;
  const showDetails = columns >= 2 && rows >= 2;

  return (
    <article className="tile-view notice-content" data-title-only={titleOnly}>
      <header className="notice-heading">
        {showDetails && <TileGlyph icon={icon} className="tile-glyph" />}
        <h2 className="tile-caption" title={title}>{title}</h2>
      </header>
      <p className={titleOnly ? 'sr-only' : 'notice-copy'} data-rows={rows} title={text}>{text}</p>
      {source && <small className={showDetails ? 'notice-source' : 'sr-only'} title={source}>{source}</small>}
    </article>
  );
}
