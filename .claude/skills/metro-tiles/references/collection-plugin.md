# 采集插件示例

示例将一个提供 CPU 温度与磁盘余量的 NAS HTTP 接口映射成两块系统磁贴。假定上游返回如下 JSON，实际接入时按用户提供的接口契约调整字段。

```json
{ "cpuC": 52, "freeBytes": 620000000000, "totalBytes": 1000000000000 }
```

## 插件代码

将下面的代码放在 `plugins/nas-health/index.ts`。两条独立声明复用同一个插件；每个实例根据 `metric` 返回一个模板。

```ts
import {
  defineCollectionPlugin,
  type CollectionPlugin,
  type PluginTileContent,
} from '../../src/lib/protocol/collection-plugin';

type Context = Parameters<CollectionPlugin['collect']>[0];
type TemplateContent = Extract<PluginTileContent, { template: string }>;

async function collectTile({ signal, config }: Context): Promise<TemplateContent> {
  const { endpoint, metric } = config ?? {};
  if (typeof endpoint !== 'string' || (metric !== 'cpu' && metric !== 'storage')) {
    throw new Error('NAS requires an endpoint and a cpu or storage metric');
  }
  const url = new URL(endpoint);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('NAS endpoint must use HTTP or HTTPS without embedded credentials');
  }

  const token = process.env.NAS_API_TOKEN;
  const response = await fetch(url, {
    signal,
    redirect: 'error',
    cache: 'no-store',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) throw new Error(`NAS API returned HTTP ${response.status}`);
  const readings = await response.json() as Record<string, unknown> | null;

  if (metric === 'cpu') {
    const value = readings?.cpuC;
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new Error('NAS CPU temperature is unavailable');
    }
    return { template: 'stat', title: 'CPU 温度', data: { value: String(value), unit: '°C' } };
  }

  const free = readings?.freeBytes;
  const total = readings?.totalBytes;
  if (typeof free !== 'number' || typeof total !== 'number'
      || !Number.isFinite(free) || !Number.isFinite(total) || total <= 0 || free < 0 || free > total) {
    throw new Error('NAS storage readings are invalid');
  }
  return {
    template: 'gauge',
    title: 'NAS 存储',
    data: { items: [{ id: 'disk', label: '剩余空间', value: free / total, lowAt: 0.15 }] },
  };
}

export default defineCollectionPlugin({
  metadata: {
    id: 'nas-health',
    title: 'NAS 状态',
    description: '显示 NAS 的 CPU 温度或磁盘余量。',
    kind: 'integration',
    supportedSizes: [{ columns: 2, rows: 2 }, { columns: 4, rows: 2 }],
    config: {
      endpoint: { description: 'NAS 读数接口的 HTTP(S) 地址。', required: true },
      metric: { description: 'cpu 或 storage。', required: true },
    },
    environment: ['NAS_API_TOKEN'],
  },
  collectTile,
  async collect(context) {
    return { tiles: [{ id: 'reading', ...await collectTile(context) }] };
  },
});
```

如果接口需要 Bearer Token，在看板进程环境或 `.env.local` 设置 `NAS_API_TOKEN`。修改环境变量后重启进程。根据真实接口调整认证方式和字段，凭证和请求逻辑留在服务端。

## 启用配置

把示例中的地址换成看板主机可以访问的 NAS API，将两条对象加入当前配置的 `sources`。

```json
[
  {
    "app": "nas-cpu",
    "plugin": "nas-health",
    "size": "square",
    "config": { "endpoint": "http://192.168.1.20:8080/metrics", "metric": "cpu" }
  },
  {
    "app": "nas-storage",
    "plugin": "nas-health",
    "size": "wide",
    "config": { "endpoint": "http://192.168.1.20:8080/metrics", "metric": "storage" }
  }
]
```

如果用上述响应测试，`/api/feed/nas-cpu` 应有主读数 `52 °C`，`/api/feed/nas-storage` 应有 `0.62` 的剩余比例，页面显示为 62%。验证失败时，先检查接口返回、字段类型和插件配置，再按 [数据源排查](../../../../docs/data-sources.md#接入后的检查顺序) 检查快照和渲染。
