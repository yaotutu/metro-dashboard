import { defineCollectionPlugin, parseClockBlock, tileSizes } from '@metro-dashboard/plugin-sdk';

const refreshMs = 3_600_000;

async function collectTile({ config }: { config?: Readonly<Record<string, unknown>> }) {
  const content = parseClockBlock({
    title: config?.title ?? '时间',
    timeZone: config?.timeZone ?? 'Asia/Shanghai',
  });
  if (!content) throw new Error('Clock requires a title and a valid IANA time zone');
  return { content, refreshMs };
}

export default defineCollectionPlugin({
  metadata: {
    supportedSizes: [{ columns: 1, rows: 1 }, { columns: 2, rows: 2 }, { columns: 4, rows: 2 }],
    id: 'clock',
    title: 'Clock',
    description: 'Display device time in a configured time zone.',
    kind: 'builtin',
    config: {
      timeZone: { label: '时区', default: 'Asia/Shanghai', description: '填写 IANA 时区，例如 Asia/Shanghai。' },
      title: { label: '显示标题', description: '可为时钟设置自定义名称。' },
    },
  },
  cacheMs: refreshMs,
  collectTile,
  async collect(context) {
    const { content, refreshMs } = await collectTile(context);
    return { version: 1, refreshMs, tiles: [{ id: 'clock', span: tileSizes.square, content }] };
  },
});
