import type { TileDimensions } from './tile-types';
import { parseSupportedSizes, type ContentBlock, type MetroManifest, type TileNotification, type TileSpec } from './manifest';
import type { AppPayload, TileTemplateId } from './templates';

/** A single-tile collector supplies content, never tile identity or geometry. */
export type PluginTileContent = {
  template: Exclude<TileTemplateId, 'stats'>;
  title?: string;
  data: Record<string, unknown>;
} | { content: Exclude<ContentBlock, { block: 'cluster' }>; notification?: TileNotification; refreshMs?: number };

/** Convert a collection view to content that fits a single shell. */
export function asSingleTileContent(content: ContentBlock): Exclude<ContentBlock, { block: 'cluster' }> {
  return content.block === 'cluster' ? {
    block: 'text', title: content.label ?? '统计',
    text: content.items.map(item => `${item.title}：${item.value}${item.unit ?? ''}`).join('\n'),
  } : content;
}

/** Public configuration values. Plugins must return labels and IDs safe for administrators to see. */
export type PluginConfigChoice = { value: string; label: string };

/** Server-side contract for a trusted plugin in plugins/<id>/index.ts. */
export type CollectionPlugin = {
  /** How long viewers share a successful read. Defaults to 30 seconds. */
  cacheMs?: number;
  /** Maximum read time. Defaults to 10 seconds. */
  timeoutMs?: number;
  /** Runs on demand. Pass the signal to upstream requests and other long-running work. */
  collect(context: { signal: AbortSignal; config?: Readonly<Record<string, unknown>>; previous?: MetroManifest }): Promise<AppPayload | MetroManifest>;
  collectTile?(context: { signal: AbortSignal; config?: Readonly<Record<string, unknown>>; previous?: MetroManifest }): Promise<PluginTileContent>;
  discoverChoices?(context: { field: string; signal: AbortSignal }): Promise<readonly PluginConfigChoice[]>;
  /** Optional lower-first sort key within a group of plugins. Equal keys preserve source order. */
  tilePriority?(tile: TileSpec): number;
  /**
   * Optional push channel for upstreams that stream. The plugin calls `notify` when its
   * data changed; the server re-reads and pushes the new snapshot to viewers. Return the
   * unsubscribe function so the server can drop the listener.
   */
  subscribe?(notify: () => void, context: { config?: Readonly<Record<string, unknown>> }): () => void;
};

/** Tile fields are serialized as strings. The type determines the editor and validation. */
export type PluginConfigField = {
  label?: string;
  description: string;
  required?: boolean;
  default?: string;
  example?: string;
  modeLabel?: string;
} & (
  | { type?: 'text'; choices?: never; discoverable?: never }
  | { type: 'number'; min?: number; max?: number; choices?: never; discoverable?: never }
  | { type: 'select'; choices: readonly PluginConfigChoice[]; discoverable?: never }
  | { type?: 'select'; choices?: never; discoverable: true }
);

/** User-provided credentials shared across the installed plugin's tile instances. */
export type PluginCredential = {
  label: string;
  description: string;
  environment: string;
};

/** Public catalog metadata. Never include environment variable values. */
export type PluginMetadata<Id extends string = string> = {
  id: Id;
  title: string;
  description: string;
  kind: 'integration' | 'builtin' | 'demo';
  config?: Readonly<Record<string, PluginConfigField>>;
  credentials?: Readonly<Record<string, PluginCredential>>;
  /** A plugin may require exactly one of these configuration fields. */
  chooseOne?: readonly string[];
  environment?: readonly string[];
  /** Base layouts shared by every supported configuration. The wall derives larger integer multiples. */
  supportedSizes: readonly [TileDimensions, ...TileDimensions[]];
};

export type RegisteredCollectionPlugin<Id extends string = string> = CollectionPlugin & {
  collectTile: NonNullable<CollectionPlugin['collectTile']>;
  metadata: PluginMetadata<Id>;
};

export function defineCollectionPlugin<const Id extends string, T extends CollectionPlugin>(plugin: T & { metadata: PluginMetadata<Id>; collectTile: NonNullable<CollectionPlugin['collectTile']> }): T & RegisteredCollectionPlugin<Id> {
  if (!parseSupportedSizes(plugin.metadata.supportedSizes)) {
    throw new Error(`${plugin.metadata.id}: invalid or missing supportedSizes`);
  }
  return plugin;
}

export function validatePluginConfig(metadata: PluginMetadata, config?: Readonly<Record<string, unknown>>) {
  const fields = metadata.config ?? {};
  if (metadata.chooseOne && metadata.chooseOne.filter(key => config?.[key] !== undefined).length !== 1) {
    throw new Error('请选择一种数据来源并填写对应选项');
  }
  for (const key of Object.keys(config ?? {})) {
    if (!Object.hasOwn(fields, key)) throw new Error(`${metadata.id}: unknown config field ${key}`);
  }
  for (const [key, field] of Object.entries(fields)) {
    const value = config?.[key];
    if (value === undefined && !field.required) continue;
    if (typeof value !== 'string' || !value.trim()) throw new Error(`${metadata.id}: config.${key} must be a non-empty string`);
    if (field.type === 'number') {
      const number = Number(value);
      if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim()) || !Number.isFinite(number)
          || number < (field.min ?? -Infinity) || number > (field.max ?? Infinity)) {
        throw new Error(`${field.label ?? key}超出有效数字范围`);
      }
    }
    if (field.choices && !field.choices.some(choice => choice.value === value)) {
      throw new Error(`请选择有效的${field.label ?? key}`);
    }
  }
}
