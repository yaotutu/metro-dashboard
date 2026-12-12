import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { defaultWallLayout, parseWallLayout, parseWallLayoutSnapshot } from '@metro-dashboard/plugin-sdk';

function layoutFile() {
  const config = resolve(process.env.DASHBOARD_CONFIG ?? 'dashboard.config.json');
  const key = createHash('sha256').update(config).digest('hex').slice(0, 16);
  return resolve(process.env.METRO_PLUGIN_STORE ?? '.metro-plugins', `wall-${key}.json`);
}

export function readWallLayout() {
  try {
    const layout = parseWallLayoutSnapshot(JSON.parse(readFileSync(layoutFile(), 'utf8')));
    if (!layout) throw new Error('保存的磁贴布局无效');
    return layout;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return defaultWallLayout;
    throw error;
  }
}

export function saveWallLayout(value: unknown, baseRevision: unknown) {
  const layout = parseWallLayout(value);
  if (!layout) throw new Error('布局数据无效');
  if (readWallLayout().revision !== baseRevision) return null;
  const next = { ...layout, revision: randomUUID() };
  const file = layoutFile();
  mkdirSync(dirname(file), { recursive: true });
  const temporary = `${file}.${next.revision}`;
  try {
    writeFileSync(temporary, JSON.stringify(next, null, 2) + '\n', { mode: 0o600 });
    renameSync(temporary, file);
  } finally { rmSync(temporary, { force: true }); }
  return next;
}
