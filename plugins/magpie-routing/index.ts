import { tileSizes } from '../../src/components/metro/types';
import type { CollectionPlugin } from '../../src/lib/protocol/collection-plugin';
import type { MetroManifest } from '../../src/lib/protocol/manifest';
import { templateSizeOptions } from '../../src/lib/protocol/templates';
import { readRouting, type RoutingTrace } from './upstream';

/** 路由舞台要放下左右两列节点，默认给一个 4×2 的宽砖。 */
const span = tileSizes.wide;

/**
 * 路由舞台：左边是发请求的 agent，中间是 Magpie，右边是它选中的模型。
 * 数据来自实时 trace，所以磁贴的刷新节奏比额度墙更密。
 */
export function magpieRoutingManifest(trace: RoutingTrace): MetroManifest {
  return {
    version: 1,
    refreshMs: 5_000,
    tiles: [{
      id: 'magpie:routing',
      span,
      // 和墙上其它磁贴同一套配色：深底、白字，线用白，飞的鸟用亮色。
      tone: 'magenta',
      sizeOptions: templateSizeOptions(span),
      content: {
        block: 'routing',
        title: '实时路由',
        source: 'Magpie',
        agents: trace.agents,
        targets: trace.targets,
        hops: trace.hops,
        totals: trace.totals,
      },
    }],
  };
}

export default {
  cacheMs: 5_000,
  timeoutMs: 12_000,
  async collect({ signal }) {
    return magpieRoutingManifest(await readRouting(signal));
  },
} satisfies CollectionPlugin;
