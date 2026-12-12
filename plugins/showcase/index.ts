import { asSingleTileContent, defineCollectionPlugin, type MetroManifest, type TileSpec, templateSizeOptions } from '@metro-dashboard/plugin-sdk';

const period = 24_000;
const beat = 4_000;

export function showcaseManifest(now: number, language: 'zh' | 'en' = 'zh'): MetroManifest {
  const text = (zh: string, en: string) => language === 'en' ? en : zh;
  const step = Math.floor(now / beat);
  const phase = Math.floor((now % period) / beat);
  const agents = [{ id: 'claude', name: 'Build Agent' }, { id: 'codex', name: 'Review Agent' }];
  const targets = [{ id: 'atlas', name: 'Atlas', provider: 'Fast route' }, { id: 'nova', name: 'Nova', provider: 'Deep route' }];
  const tiles: TileSpec[] = [
    { id: 'routing', tone: 'petrol', span: { columns: 4, rows: 2 }, content: {
      block: 'routing', title: text('实时路由', 'Live Routing'), source: text('演示', 'Demo'), agents, targets,
      hops: [{ id: `demo-${step}`, seq: step, agent: agents[phase % 2].id, target: targets[Math.floor(phase / 2) % 2].id, status: 200, ms: 420, at: new Date(step * beat).toISOString() }],
    } },
    { id: 'photos', tone: 'accent', span: { columns: 4, rows: 2 }, content: {
      block: 'photo', title: text('地平线', 'Horizon'), images: [
        { src: '/photos/example/lake.jpg', alt: text('山间湖泊', 'Alpine lake') },
        { src: '/photos/example/desert.jpg', alt: text('沙漠地貌', 'Desert') },
        { src: '/photos/example/lighthouse.jpg', alt: text('海岸灯塔', 'Coastal lighthouse') },
      ],
    } },
    { id: 'traffic', tone: 'accent', span: { columns: 2, rows: 2 }, content: {
      block: 'value', caption: text('今日请求', 'Requests Today'), value: String(84 + phase * 3), icon: 'activity',
      flip: { value: '99.9', unit: '%', label: text('成功率', 'Success Rate') },
    } },
    { id: 'metrics', tone: 'accent', span: { columns: 2, rows: 2 }, content: {
      block: 'cluster', label: text('性能概览', 'Performance'), items: [
        { id: 'latency', title: text('延迟', 'Latency'), value: String(82 - phase), unit: 'ms', icon: 'activity', tone: 'accent' },
        { id: 'jobs', title: text('任务', 'Jobs'), value: String(24 + phase), icon: 'layers', tone: 'accent' },
        { id: 'online', title: text('在线', 'Online'), value: '8', icon: 'sparkles', tone: 'accent' },
        { id: 'models', title: text('模型', 'Models'), value: '2', icon: 'bird', tone: 'accent' },
      ],
    } },
    { id: 'trend', span: { columns: 4, rows: 2 }, content: {
      block: 'chart', title: text('流量趋势', 'Traffic'), source: 'Metro', unit: text('次', 'requests'),
      points: [24, 18, 30, 35, 27, 38, 55, 48, 64, 77, 69, 84 + phase * 3].map((value, index) => ({ id: `hour-${index}`, label: `${8 + index}:00`, value })),
    } },
    { id: 'gallery', span: { columns: 4, rows: 2 }, content: {
      block: 'photo', title: text('海岸线', 'Coastline'), images: [{ src: '/photos/example/lighthouse.jpg', alt: text('海岸灯塔', 'Coastal lighthouse') }, { src: '/photos/example/creek.jpg', alt: text('溪流', 'Creek') }],
    } },
    { id: 'capacity', tone: 'violet', span: { columns: 2, rows: 2 }, content: language === 'en' ? {
      block: 'value', caption: 'Inference Quota', value: String(78 - phase * 9), unit: '%', icon: 'gauge',
      flip: { value: '47', unit: 'min', label: 'Until Reset' },
    } : {
      block: 'meters', title: text('推理额度', 'Inference Quota'), source: 'Metro', icon: 'gauge',
      items: [{ id: 'short', label: text('短周期', 'Short Window'), value: phase === 4 ? .23 : .78 - .09 * phase, resetsAt: new Date(now - now % period + 47 * 60_000).toISOString() }, { id: 'long', label: text('长周期', 'Long Window'), value: .86 }],
    } },
    { id: 'status', tone: 'accent', span: { columns: 2, rows: 2 }, content: {
      block: 'value', caption: text('服务可用性', 'Service Uptime'), value: '99.9', unit: '%', icon: 'sparkles',
      flip: { value: '8', label: text('在线服务', 'Online Services') },
    } },
  ];
  const order = ['photos', 'routing', 'traffic', 'metrics', 'trend', 'gallery', 'capacity', 'status'];
  tiles.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  return {
    version: 1, refreshMs: 5_000,
    tiles: tiles.map(tile => ({ ...tile, sizeOptions: templateSizeOptions(tile.span) })),
  };
}

export default defineCollectionPlugin({
  metadata: {
    supportedSizes: [{ columns: 2, rows: 2 }, { columns: 4, rows: 2 }],
    id: 'showcase', title: 'Showcase', description: 'Display animated tiles driven by simulated data.', kind: 'demo', config: {
      scene: {
        label: '示例场景', description: '从演示内容中选择一块磁贴。', type: 'select', required: true, default: 'routing',
        choices: showcaseManifest(0).tiles.map(({ id, content }) => ({
          value: id,
          label: content.block === 'value' ? content.caption ?? id : content.block === 'cluster' ? content.label : content.title,
        })),
      },
      language: {
        label: '显示语言', description: '留空时使用插件服务的默认语言。', type: 'select',
        choices: [{ value: 'zh', label: '简体中文' }, { value: 'en', label: 'English' }],
      },
    }, environment: ['SHOWCASE_LANGUAGE'],
  },
  cacheMs: 0,
  async collectTile(context): Promise<import('@metro-dashboard/plugin-sdk').PluginTileContent> {
    const manifest = await this.collect(context);
    const tile = manifest.tiles.find(entry => entry.id === context.config?.scene);
    if (!tile) return { content: { block: 'text', title: 'showcase', text: '暂时没有此项内容' } };
    return { content: asSingleTileContent(tile.content), notification: tile.notification, refreshMs: 5000 };
  },
  async collect({ config }) {
    const language = config?.language ?? process.env.SHOWCASE_LANGUAGE;
    return showcaseManifest(Date.now(), language === 'en' ? 'en' : 'zh');
  },
  subscribe(notify) {
    const interval = setInterval(notify, beat);
    return () => clearInterval(interval);
  },
});
