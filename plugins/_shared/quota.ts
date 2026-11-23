import { tileSizes, tileTones, type TileIcon } from '../../src/components/metro/types';
import type { TileSpec } from '../../src/lib/protocol/manifest';
import { sizeLabels } from '../../src/lib/protocol/templates';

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

export function sizeOptions(ids: readonly (keyof typeof sizeLabels)[]) {
  return ids.map((id) => ({ id, label: sizeLabels[id], span: tileSizes[id] }));
}

export function quotaTiles(accounts: readonly QuotaAccount[], options: {
  id: string;
  name: string;
  toneOffset: number;
  icon: TileIcon;
  span(account: QuotaAccount, itemCount: number): TileSpec['span'];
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
    return [{
      id: `${options.id}:quota:${account.id}`,
      span: options.span(account, items.length),
      tone: tileTones[(options.toneOffset + index) % tileTones.length],
      sizeOptions: sizeOptions(['square', 'wide', 'tall', 'large']),
      content: {
        block: 'meters', title: account.name, source: options.name, items,
        icon: balance ? 'wallet' : options.icon, ...(balance ? { balance } : {}),
      },
    }];
  });
}
