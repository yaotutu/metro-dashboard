import type { CollectionPlugin } from '@metro-dashboard/plugin-sdk';

export const pluginLoaders = new Map<string, () => Promise<{ default: CollectionPlugin }>>();
const listeners = new Set<() => void>();

export function onLoadersChanged(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

const revisions = new Map<string, number>();
export function loaderRevision(id: string): number { return revisions.get(id) ?? 0; }

export function setLoader(id: string, loader?: () => Promise<{ default: CollectionPlugin }>) {
  if (loader) pluginLoaders.set(id, loader);
  else pluginLoaders.delete(id);
  revisions.set(id, loaderRevision(id) + 1);
  listeners.forEach(listener => listener());
}
