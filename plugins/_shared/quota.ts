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

/**
 * One line is enough to say why an account has no numbers. Upstream messages
 * can run long; the wall is a glance, not a log.
 */
function reasonLine(error: string): string {
  const line = error.split(/[;；\n]/)[0].trim();
  return line.length > 48 ? `${line.slice(0, 47)}…` : line;
}

export function quotaTiles(accounts: readonly QuotaAccount[], options: {
  id: string;
  name: string;
  toneOffset: number;
  icon: TileIcon;
  span(account: QuotaAccount, itemCount: number): TileSpec['span'];
  /** Pin a hue for a named account; the rotation fills in the rest. */
  tone?(account: QuotaAccount, index: number): TileTone | undefined;
}): TileSpec[] {
  return accounts.flatMap((account, index): TileSpec[] => {
    const items = account.windows
      .filter(({ remainingFraction }) => Number.isFinite(remainingFraction))
      .map(({ id, label, remainingFraction, resetsAt }) => ({
        id, label, value: remainingFraction, ...(resetsAt ? { resetsAt } : {}),
      }));
    const balance = account.balance?.trim();
    const span = options.span(account, items.length);
    const tone = options.tone?.(account, index) ?? tileTones[(options.toneOffset + index) % tileTones.length];
    // An account the upstream knows but cannot read still belongs on the wall:
    // say why instead of letting the tile vanish.
    if (account.error) {
      return [{
        id: `${options.id}:quota:${account.id}`,
        span,
        tone,
        sizeOptions: templateSizeOptions(span),
        content: {
          block: 'meters', title: account.name, source: options.name, items: [],
          icon: options.icon, note: reasonLine(account.error),
        },
      }];
    }
    if (!items.length && !balance) return [];
    return [{
      id: `${options.id}:quota:${account.id}`,
      span,
      tone,
      sizeOptions: templateSizeOptions(span),
      content: {
        block: 'meters', title: account.name, source: options.name, items,
        icon: balance ? 'wallet' : options.icon, ...(balance ? { balance } : {}),
      },
    }];
  });
}
