'use client';

import { memo, type ReactNode } from 'react';
import { MetroStat, Tile, TileCluster, tileSizes, type TileSpan } from '@/components/metro';
import type { TileSpec } from '@/lib/protocol/manifest';
import { builtInViews } from './built-in';
import { customViews } from './custom';
import type { Block, BlockName, ViewRegistry } from './contracts';

type Props = { tile: TileSpec; span: TileSpan; order: number; motionControl?: ReactNode };

const views: ViewRegistry = { ...builtInViews, ...customViews };

function renderSingle<K extends BlockName>(block: K, content: Block<NoInfer<K>>, props: Props) {
  const view = views[block];
  const className = typeof view.className === 'function' ? view.className(content) : view.className;
  return <Tile id={props.tile.id} span={props.span} tone={props.tile.tone} order={props.order} wallpaper={view.wallpaper} className={className}>
    {view.render(content, props)}
  </Tile>;
}

export const TileContent = memo(function TileContent(props: Props) {
  const { tile, span, order } = props;
  const { content } = tile;
  if (content.block !== 'cluster') return renderSingle(content.block, content, props);
  return <TileCluster id={tile.id} span={span} label={content.label} columns={content.columns} compactColumns={content.compactColumns}>
    {content.items.map((item, index) => <Tile key={item.id} span={tileSizes.small} className="stat-tile" tone={item.tone ?? tile.tone} order={order + index}>
      <MetroStat variant="iconic" stat={{ title: item.title, primary: { value: item.value, unit: item.unit, icon: item.icon } }} />
    </Tile>)}
  </TileCluster>;
});
