import { randomUUID } from 'node:crypto';
import { readDashboardConfig, type ConfigSource } from './dashboard-config';
import { readWallLayout } from './wall-layout';
import { loaderRevision } from './loaders';

const boot = randomUUID();
let lastSources: readonly ConfigSource[] | undefined;
let configRevision = 0;

export function GET() {
  const { title, sources } = readDashboardConfig();
  if (lastSources !== sources) {
    lastSources = sources;
    configRevision++;
  }
  return Response.json({
    title,
    layout: readWallLayout(),
    sources: sources.map(({ id, format, name, tone, size, tiles, plugins }) => ({
      id, format, name, tone, size, tiles,
      revision: `${boot}:${configRevision}:${plugins ? loaderRevision(plugins[0]) : 0}`,
    })),
  });
}
