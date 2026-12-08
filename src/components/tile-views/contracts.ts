import type { ReactNode } from 'react';
import type { TileSpan } from '@/components/metro';
import type { ContentBlock } from '@metro-dashboard/plugin-sdk';

type SingleBlock = Exclude<ContentBlock, { block: 'cluster' }>;
export type BlockName = SingleBlock['block'];
export type Block<K extends BlockName> = Extract<SingleBlock, { block: K }>;
type ViewContext = { span: TileSpan; motionControl?: ReactNode };
type View<K extends BlockName> = {
  className: string | ((content: Block<K>) => string);
  wallpaper?: boolean;
  render(content: Block<K>, context: ViewContext): ReactNode;
};
export type ViewRegistry = { [K in BlockName]: View<K> };
