import { tileSizes } from '../../src/components/metro/types';
import { asSingleTileContent, defineCollectionPlugin } from '../../src/lib/protocol/collection-plugin';
import type { MetroManifest } from '../../src/lib/protocol/manifest';
import { templateSizeOptions } from '../../src/lib/protocol/templates';
import { openRouteStream, readRouting, readTrace, type RoutingTrace } from './upstream';

/** 路由舞台要放下左右两列节点，默认给一个 4×2 的宽砖。 */
const span = tileSizes.wide;

/** 一批事件只重读一次 trace：一次请求会连着来四五个事件。 */
const STREAM_DEBOUNCE_MS = 80;
/** 流断了就重连。 */
const STREAM_RETRY_MS = 1_000;
/** 请求还在飞时，隔多久再读一次 trace——等它落地。 */
const FOLLOW_UP_MS = 700;
/** 最多追多少次：请求一直没落地就别追了，看板靠轮询兜底。 */
const FOLLOW_UP_LIMIT = 40;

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

export default defineCollectionPlugin({
  metadata: {
    supportedSizes: [{ columns: 4, rows: 2 }, { columns: 4, rows: 4 }],
    id: 'magpie-routing', title: 'Magpie Routing', description: 'Stream agent-to-model routing activity.', kind: 'integration', environment: ['MAGPIE_URL'],
  },
  // 不缓存：浏览器问一次就取一次 trace。磁贴是"此刻"的画面，
  // 缓存一秒就慢一秒——磁砖上的鸟比 Magpie 自己的页面晚到，看着像另一台机器。
  cacheMs: 0,
  timeoutMs: 12_000,
  async collectTile(context): Promise<import('../../src/lib/protocol/collection-plugin').PluginTileContent> {
    const tile = (await this.collect(context)).tiles[0];
    if (!tile) return { content: { block: 'text', title: 'magpie-routing', text: '暂时没有此项内容' } };
    return { content: asSingleTileContent(tile.content), notification: tile.notification, refreshMs: 5000 };
  },
  async collect({ signal }) {
    return magpieRoutingManifest(await readRouting(signal));
  },
  /**
   * Push channel: Magpie's own event stream says when a route happened, so the
   * server can push the new snapshot to the wall instead of waiting for the next
   * poll. The stream carries no data — it is the signal, the trace stays the truth.
   */
  subscribe(notify) {
    const controller = new AbortController();
    const timers = new Set<ReturnType<typeof setTimeout>>();
    let debounce: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    let follows = 0;

    const later = (fn: () => void, ms: number) => {
      const timer = setTimeout(() => { timers.delete(timer); fn(); }, ms);
      timers.add(timer);
    };

    /**
     * 读一次 trace，告诉看板；如果还有请求在飞，隔一会儿再读一次——
     * 上游事件比 trace 落盘早一点，等到落地才有最终的状态和耗时。
     */
    const pump = async () => {
      if (stopped) return;
      try {
        const trace = await readTrace(controller.signal, true);
        if (stopped) return;
        notify();
        const flying = (trace.routes ?? []).some((route) => route.done === false);
        if (!flying) {
          follows = 0;
          return;
        }
        if (follows < FOLLOW_UP_LIMIT) {
          follows += 1;
          later(() => { void pump(); }, FOLLOW_UP_MS);
        }
      } catch {
        // 上游读不到：看板靠轮询兜底。
      }
    };

    const bump = () => {
      if (stopped || debounce) return;
      debounce = setTimeout(() => {
        debounce = undefined;
        void pump();
      }, STREAM_DEBOUNCE_MS);
    };

    void (async () => {
      while (!stopped) {
        try {
          await openRouteStream(controller.signal, bump);
        } catch {
          // The stream is gone; the wall keeps working on the poll underneath.
        }
        if (stopped) return;
        await new Promise((resolve) => { setTimeout(resolve, STREAM_RETRY_MS); });
      }
    })();

    return () => {
      stopped = true;
      if (debounce) clearTimeout(debounce);
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
      controller.abort();
    };
  },
});
