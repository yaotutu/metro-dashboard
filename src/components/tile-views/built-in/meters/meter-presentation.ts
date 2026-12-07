import type { TileDimensions } from '../../../metro/types';
import type { ContentBlock } from '../../../../lib/protocol/manifest';

type Readings = Pick<Extract<ContentBlock, { block: 'meters' }>, 'items' | 'balance'>;

/** Reserve space for the highest-priority readings in source order, without changing the feed. */
export function meterPresentation({ items, balance }: Readings, { columns, rows }: TileDimensions) {
  const amount = balance?.trim() || undefined;
  const wide = columns >= 4 && rows >= 2;
  const hasDetails = columns >= 2 && rows >= 2;
  const perRow = Math.min(columns, 2);
  const readingRows = rows >= 4 || (wide && !amount) ? 2 : 1;
  return {
    items: items.slice(0, perRow * readingRows),
    balance: wide || !items.length ? amount : undefined,
    showUsed: hasDetails,
  };
}
