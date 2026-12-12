import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = process.cwd();
const output = resolve(process.env.METRO_PLUGIN_ARTIFACTS ?? '.metro-plugins/artifacts');
const temporary = mkdtempSync(join(tmpdir(), 'metro-plugin-pack-'));
const compiled = join(temporary, 'compiled');
const plugins = readdirSync('plugins', { withFileTypes: true }).filter(entry => entry.isDirectory() && !entry.name.startsWith('_')).map(entry => entry.name);

try {
  mkdirSync(output, { recursive: true });
  execFileSync(join(root, 'node_modules/.bin/tsc'), [
    '--target', 'ES2022', '--module', 'Node16', '--strict', '--skipLibCheck', '--rootDir', 'plugins', '--outDir', compiled,
    ...plugins.map(id => 'plugins/' + id + '/index.ts'),
  ], { stdio: 'inherit' });
  for (const id of ['plugin-sdk', 'quota-data']) {
    execFileSync('pnpm', ['--filter', '@metro-dashboard/' + id, 'pack', '--pack-destination', output], { stdio: 'inherit' });
  }

  const catalog = [];
  for (const id of plugins) {
    const pkg = JSON.parse(readFileSync(join('plugins', id, 'package.json'), 'utf8'));
    if (pkg.metro.id !== id) throw new Error('Plugin directory and package ID differ: ' + id);
    const folder = join(temporary, id);
    cpSync(join(compiled, id), folder, { recursive: true });
    writeFileSync(join(folder, 'package.json'), JSON.stringify(pkg, null, 2));
    execFileSync('npm', ['pack', '--ignore-scripts', '--pack-destination', output], { cwd: folder, stdio: 'inherit' });
    const permissions = { ...pkg.metro.permissions };
    if (id === 'photos') permissions.read = [join(root, 'public/examples/photo-app.json')];
    if (id === 'google') {
      permissions.environment = [...(permissions.environment ?? []), 'GOOGLE_TOKEN_FILE', 'GOOGLE_QUOTA_URL', 'GOOGLE_ANTIGRAVITY_UA', 'AGY_BIN'];
      permissions.read = [resolve(process.env.GOOGLE_TOKEN_FILE ?? join(homedir(), '.gemini/antigravity-cli/antigravity-oauth-token'))];
    }
    catalog.push({ spec: pkg.name + '@' + pkg.version, title: pkg.description, config: pkg.metro.exampleConfig, permissions });
  }
  writeFileSync(join(output, 'catalog.json'), JSON.stringify(catalog, null, 2) + '\n');
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
