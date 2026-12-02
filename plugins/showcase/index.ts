import type { CollectionPlugin } from '../../src/lib/protocol/collection-plugin';
import type { MetroManifest, TileSpec } from '../../src/lib/protocol/manifest';
import { templateSizeOptions } from '../../src/lib/protocol/templates';

const period = 24_000;
const beat = 4_000;

export function showcaseManifest(now: number): MetroManifest {
  const step = Math.floor(now / beat);
  const phase = Math.floor((now % period) / beat);
  const agents = [{ id: 'claude', name: 'Build Agent' }, { id: 'codex', name: 'Review Agent' }];
  const targets = [{ id: 'atlas', name: 'Atlas', provider: 'Fast route' }, { id: 'nova', name: 'Nova', provider: 'Deep route' }];
  const tiles: TileSpec[] = [
    { id: 'routing', tone: 'petrol', span: { columns: 4, rows: 2 }, content: {
      block: 'routing', title: '实时路由', source: '演示', agents, targets,
      hops: [{ id: `demo-${step}`, seq: step, agent: agents[phase % 2].id, target: targets[Math.floor(phase / 2) % 2].id, status: 200, ms: 420, at: new Date(step * beat).toISOString() }],
    } },
    { id: 'photos', tone: 'accent', span: { columns: 4, rows: 2 }, content: {
      block: 'photo', title: '地平线', images: [
        { src: '/photos/example/lake.jpg', alt: '山间湖泊' },
        { src: '/photos/example/desert.jpg', alt: '沙漠地貌' },
        { src: '/photos/example/lighthouse.jpg', alt: '海岸灯塔' },
      ],
    } },
    { id: 'traffic', tone: 'accent', span: { columns: 2, rows: 2 }, content: {
      block: 'value', caption: '今日请求', value: String(84 + phase * 3), icon: 'activity',
      flip: { value: '99.9', unit: '%', label: '成功率' },
    } },
    { id: 'metrics', tone: 'accent', span: { columns: 2, rows: 2 }, content: {
      block: 'cluster', label: '性能概览', items: [
        { id: 'latency', title: '延迟', value: String(82 - phase), unit: 'ms', icon: 'activity', tone: 'accent' },
        { id: 'jobs', title: '任务', value: String(24 + phase), icon: 'layers', tone: 'accent' },
        { id: 'online', title: '在线', value: '8', icon: 'sparkles', tone: 'accent' },
        { id: 'models', title: '模型', value: '2', icon: 'bird', tone: 'accent' },
      ],
    } },
    { id: 'trend', span: { columns: 4, rows: 2 }, content: {
      block: 'chart', title: '流量趋势', source: 'Metro', unit: '次',
      points: [24, 18, 30, 35, 27, 38, 55, 48, 64, 77, 69, 84 + phase * 3].map((value, index) => ({ id: `hour-${index}`, label: `${8 + index}:00`, value })),
    } },
    { id: 'gallery', span: { columns: 4, rows: 2 }, content: {
      block: 'photo', title: '海岸线', images: [{ src: '/photos/example/lighthouse.jpg', alt: '海岸灯塔' }, { src: '/photos/example/creek.jpg', alt: '溪流' }],
    } },
    { id: 'capacity', tone: 'violet', span: { columns: 2, rows: 2 }, content: {
      block: 'meters', title: '推理额度', source: 'Metro', icon: 'gauge',
      items: [{ id: 'short', label: '短周期', value: phase === 4 ? .23 : .78 - .09 * phase, resetsAt: new Date(now - now % period + 47 * 60_000).toISOString() }, { id: 'long', label: '长周期', value: .86 }],
    } },
    { id: 'status', tone: 'accent', span: { columns: 2, rows: 2 }, content: {
      block: 'value', caption: '服务可用性', value: '99.9', unit: '%', icon: 'sparkles',
      flip: { value: '8', label: '在线服务' },
    } },
  ];
  const order = ['photos', 'routing', 'traffic', 'metrics', 'trend', 'gallery', 'capacity', 'status'];
  tiles.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  return {
    version: 1, refreshMs: 5_000,
    tiles: tiles.map(tile => ({ ...tile, sizeOptions: templateSizeOptions(tile.span) })),
  };
}

export default {
  cacheMs: 0,
  async collect() { return showcaseManifest(Date.now()); },
  subscribe(notify) {
    const interval = setInterval(notify, beat);
    return () => clearInterval(interval);
  },
} satisfies CollectionPlugin;
