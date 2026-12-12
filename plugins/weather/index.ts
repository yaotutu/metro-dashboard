import { defineCollectionPlugin, tileSizes } from '@metro-dashboard/plugin-sdk';

const refreshMs = 15 * 60_000;

function coordinate(value: unknown, limit: number, field: string): string {
  if (typeof value === 'string' && /^[+-]?\d+(\.\d+)?$/.test(value.trim()) && Math.abs(Number(value)) <= limit) {
    return value.trim();
  }
  throw new Error(`Weather requires a valid config.${field}`);
}

function condition(code: number): string {
  if (code === 0) return '晴';
  if (code === 1 || code === 2) return '部分多云';
  if (code === 3) return '阴';
  if (code === 45 || code === 48) return '雾';
  if ([51, 53, 55, 56, 57].includes(code)) return '毛毛雨';
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return '雨';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return '雪';
  if ([95, 96, 99].includes(code)) return '雷雨';
  return '天气未知';
}

async function collectTile({ signal, config }: { signal: AbortSignal; config?: Readonly<Record<string, unknown>> }) {
  const latitude = coordinate(config?.latitude, 90, 'latitude');
  const longitude = coordinate(config?.longitude, 180, 'longitude');
  const name = typeof config?.name === 'string' ? config.name.trim() : '天气';
  const params = new URLSearchParams({
    latitude, longitude,
    current: 'temperature_2m,apparent_temperature,weather_code',
    forecast_days: '1',
  });
  const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, { signal, cache: 'no-store' });
  if (!response.ok) throw new Error(`Open-Meteo request failed (${response.status})`);
  const data = await response.json() as { current?: Record<string, unknown> } | null;
  const { temperature_2m: temperature, apparent_temperature: feelsLike, weather_code: code } = data?.current ?? {};
  if (typeof temperature !== 'number' || !Number.isFinite(temperature) || typeof code !== 'number' || !Number.isInteger(code)) {
    throw new Error('Open-Meteo returned invalid current conditions');
  }
  return {
    refreshMs,
    content: {
      block: 'value' as const,
      caption: `${name} · ${condition(code)}`,
      value: String(Math.round(temperature)),
      unit: '°C',
      ...(typeof feelsLike === 'number' && Number.isFinite(feelsLike) ? {
        flip: { value: String(Math.round(feelsLike)), unit: '°C', label: '体感温度' },
      } : {}),
    },
  };
}

export default defineCollectionPlugin({
  metadata: {
    supportedSizes: [{ columns: 2, rows: 2 }, { columns: 4, rows: 2 }],
    id: 'weather',
    title: 'Weather',
    description: 'Show current weather from Open-Meteo for a configured location.',
    kind: 'integration',
    config: {
      latitude: { label: '纬度', type: 'number', min: -90, max: 90, example: '31.23', description: '十进制度数，范围 −90 到 90。', required: true },
      longitude: { label: '经度', type: 'number', min: -180, max: 180, example: '121.47', description: '十进制度数，范围 −180 到 180。', required: true },
      name: { label: '地点名称', description: '磁贴上显示的地点名。' },
    },
  },
  cacheMs: refreshMs,
  collectTile,
  async collect(context) {
    const { content } = await collectTile(context);
    return { version: 1, refreshMs, tiles: [{ id: 'weather', span: tileSizes.square, content }] };
  },
});
