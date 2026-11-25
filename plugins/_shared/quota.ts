import { tileTones, type TileIcon, type TileTone } from '../../src/components/metro/types';
import type { TileSpec } from '../../src/lib/protocol/manifest';
import { templateSizeOptions } from '../../src/lib/protocol/templates';

export type QuotaWindow = {
  id: string;
  label: string;
  remainingFraction: number;
  resetsAt?: string | null;
};

export type QuotaAccount = {
  id: string;
  name: string;
  windows: QuotaWindow[];
  balance?: string;
  error?: string;
};

export function quotaTiles(accounts: readonly QuotaAccount[], options: {
  id: string;
  name: string;
  toneOffset: number;
  icon: TileIcon;
  span(account: QuotaAccount, itemCount: number): TileSpec['span'];
  /** Pin a hue for a named account; the rotation fills in the rest. */
  tone?(account: QuotaAccount, index: number): TileTone | undefined;
}): TileSpec[] {
  return accounts.flatMap((account, index) => {
    if (account.error) return [];
    const items = account.windows
      .filter(({ remainingFraction }) => Number.isFinite(remainingFraction))
      .map(({ id, label, remainingFraction, resetsAt }) => ({
        id, label, value: remainingFraction, ...(resetsAt ? { resetsAt } : {}),
      }));
    const balance = account.balance?.trim();
    if (!items.length && !balance) return [];
    const span = options.span(account, items.length);
    return [{
      id: `${options.id}:quota:${account.id}`,
      span,
      tone: options.tone?.(account, index) ?? tileTones[(options.toneOffset + index) % tileTones.length],
      sizeOptions: templateSizeOptions(span),
      content: {
        block: 'meters', title: account.name, source: options.name, items,
        icon: balance ? 'wallet' : options.icon, ...(balance ? { balance } : {}),
      },
    }];
  });
}
