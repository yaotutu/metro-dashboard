'use client';

import { memo, type ReactNode } from 'react';
import { MetroStat, Tile, TileCluster, tileSizes, type TileSpan } from '@/components/metro';
import { tileLayoutFor } from '@/components/metro/tile-sizing';
import { useTileDimensions } from '@/components/metro/useTileDimensions';
import type { TileSpec } from '@metro-dashboard/plugin-sdk';
import { builtInViews } from './built-in';
import { customViews } from './custom';
import type { Block, BlockName, ViewRegistry } from './contracts';

type Props = { tile: TileSpec; span: TileSpan; order: number; motionControl?: ReactNode };

const views: ViewRegistry = { ...builtInViews, ...customViews };

function renderSingle<K extends BlockName>(block: K, content: Block<NoInfer<K>>, props: Props, layout: { base: TileSpan; scale: number }) {
  const view = views[block];
  const className = typeof view.className === 'function' ? view.className(content) : view.className;
  return <Tile id={props.tile.id} span={props.span} tone={props.tile.tone} order={props.order} wallpaper={view.wallpaper} className={className} layoutScale={layout.scale}>
    {view.render(content, { ...props, span: layout.base })}
  </Tile>;
}

export const TileContent = memo(function TileContent(props: Props) {
  const { tile, span, order } = props;
  const effective = useTileDimensions(span);
  const layout = tileLayoutFor(tile.supportedSizes, effective);
  if (!layout) {
    const supported = tile.supportedSizes?.map(({ columns, rows }) => `${columns}×${rows}`).join('、');
    return <Tile id={tile.id} span={span} tone={tile.tone} order={order} wallpaper={false}>
      <div className="tile-view tile-unsupported-size" role="status">
        <strong>尺寸不支持</strong>
        <span>支持 {supported} 及可用整数倍，请调整磁贴大小</span>
      </div>
    </Tile>;
  }
  const { content } = tile;
  if (content.block !== 'cluster') return renderSingle(content.block, content, props, layout);
  return <TileCluster id={tile.id} span={span} label={content.label} columns={content.columns} compactColumns={content.compactColumns}>
    {content.items.map((item, index) => <Tile key={item.id} span={tileSizes.small} className="stat-tile" tone={item.tone ?? tile.tone} order={order + index}>
      <MetroStat variant="iconic" stat={{ title: item.title, primary: { value: item.value, unit: item.unit, icon: item.icon } }} />
    </Tile>)}
  </TileCluster>;
});
