import { pathToFileURL } from 'node:url';
import type { RegisteredCollectionPlugin } from '@metro-dashboard/plugin-sdk';

const [entry, operation] = process.argv.slice(2);
let unsubscribe: (() => void) | undefined;

function report(value: unknown) {
  process.send?.(value);
}
process.once('disconnect', () => {
  try { unsubscribe?.(); } finally { process.exit(0); }
});

process.once('message', async (input: Parameters<RegisteredCollectionPlugin['collectTile']>[0] & { field?: string }) => {
  try {
    const imported = await import(pathToFileURL(entry).href);
    const plugin: RegisteredCollectionPlugin = imported.default?.default ?? imported.default;
    if (!plugin?.metadata || typeof plugin.collectTile !== 'function') throw new Error('invalid plugin export');
    if (operation === 'inspect') {
      report({ value: { metadata: plugin.metadata, cacheMs: plugin.cacheMs, timeoutMs: plugin.timeoutMs, push: typeof plugin.subscribe === 'function' } });
    } else if (operation === 'discover') {
      if (!input.field || !plugin.discoverChoices) throw new Error('插件未提供配置选项');
      report({ value: await plugin.discoverChoices({ field: input.field, signal: new AbortController().signal }) });
    } else if (operation === 'subscribe') {
      unsubscribe = plugin.subscribe?.(() => report({ update: true }), { config: input.config });
    } else {
      report({ value: await plugin.collectTile({ ...input, signal: new AbortController().signal }) });
    }
  } catch (error) {
    report({ error: error instanceof Error ? error.message : 'plugin failed' });
  }
});
