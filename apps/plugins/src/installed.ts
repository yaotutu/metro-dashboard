import { execFile, fork, type ChildProcess } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { delimiter, join, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import {
  packageSpecPattern, parseSupportedSizes, PLUGIN_API_VERSION, pluginIdPattern,
  validatePluginConfig, type PluginConfigChoice, type PluginMetadata, type PluginPermissions, type PluginTileContent, type RegisteredCollectionPlugin,
} from '@metro-dashboard/plugin-sdk';
import { readDashboardConfig } from './dashboard-config';
import { setLoader } from './loaders';

const run = promisify(execFile);
const worker = join(__dirname, 'worker.js');
export const store = resolve(process.env.METRO_PLUGIN_STORE ?? '.metro-plugins');
const stateFile = join(store, 'installed.json');
const catalogDir = resolve(process.env.METRO_PLUGIN_ARTIFACTS ?? '.metro-plugins/artifacts');
const envName = /^[A-Z_][A-Z0-9_]*$/;
const excludedEnv = /^(?:NODE_|NPM_|PNPM_|DYLD_|LD_|METRO_|PATH$|HOME$)/;
type Inspection = { metadata: PluginMetadata; cacheMs?: number; timeoutMs?: number; push?: boolean };
type Installed = Inspection & { spec: string; folder: string; entry: string; permissions: PluginPermissions };

function readJson(path: string) { return JSON.parse(readFileSync(path, 'utf8')); }

function permissions(value: unknown): PluginPermissions {
  if (value === undefined) return {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('权限必须是对象');
  const { network, subprocess, environment, read } = value as PluginPermissions;
  if ((network !== undefined && typeof network !== 'boolean') || (subprocess !== undefined && typeof subprocess !== 'boolean')
      || (environment !== undefined && (!Array.isArray(environment) || environment.some(name => typeof name !== 'string' || !envName.test(name) || excludedEnv.test(name))))
      || (read !== undefined && (!Array.isArray(read) || read.some(path => typeof path !== 'string' || !path.startsWith('/') || /[\r\n,*]/.test(path))))) {
    throw new Error('权限声明无效');
  }
  return { network, subprocess, environment: [...new Set(environment)], read: [...new Set(read)] };
}

function enforce(requested: PluginPermissions, granted: PluginPermissions) {
  if ((requested.network && !granted.network) || (requested.subprocess && !granted.subprocess)
      || requested.environment?.some(name => !granted.environment?.includes(name))
      || requested.read?.some(path => !granted.read?.includes(path))) {
    throw new Error('安装需要管理员批准插件声明的全部权限');
  }
}

const running = new Map<string, Set<ChildProcess>>();

function retire(folder: string) {
  for (const child of running.get(folder) ?? []) child.kill();
  try { rmSync(folder, { recursive: true, force: true }); }
  catch { console.warn('Could not remove retired plugin files'); }
}

function launch(record: Pick<Installed, 'folder' | 'entry' | 'permissions'>, operation: string, overrides?: Record<string, string | undefined>) {
  const { folder, entry, permissions: grant } = record;
  const env = Object.fromEntries((grant.environment ?? []).flatMap(name => process.env[name] === undefined ? [] : [[name, process.env[name]]]));
  if (grant.subprocess) env.PATH = ['/usr/bin', '/bin', '/usr/local/bin'].join(delimiter);
  const child = fork(worker, [entry, operation], {
    env: { ...env, ...overrides, NODE_ENV: 'production' },
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    execArgv: [
      '--permission',
      `--allow-fs-read=${folder}`, `--allow-fs-read=${worker}`,
      ...(grant.network ? ['--allow-net'] : []),
      ...(grant.subprocess ? ['--allow-child-process'] : []),
      ...(grant.read ?? []).map(path => `--allow-fs-read=${path}`),
    ],
  });
  const children = running.get(folder) ?? new Set<ChildProcess>();
  running.set(folder, children);
  children.add(child);
  child.once('close', () => {
    children.delete(child);
    if (!children.size) running.delete(folder);
  });
  return child;
}

function call<T>(record: Pick<Installed, 'folder' | 'entry' | 'permissions'>, operation: string, message = {}, signal = AbortSignal.timeout(10_000), overrides?: Record<string, string | undefined>): Promise<T> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const child = launch(record, operation, overrides);
    const abort = () => finish(signal.reason);
    function finish(error?: unknown, value?: T) {
      signal.removeEventListener('abort', abort);
      child.kill();
      if (error !== undefined) reject(error);
      else resolve(value as T);
    }
    signal.addEventListener('abort', abort, { once: true });
    child.once('error', finish);
    child.once('exit', () => finish(new Error('插件进程提前退出')));
    child.once('message', (result: { error?: string; value: T }) => finish(result.error ? new Error(result.error) : undefined, result.value));
    child.send(message, error => { if (error) finish(error); });
  });
}

function register(record: Installed) {
  const plugin: RegisteredCollectionPlugin = {
    metadata: record.metadata, cacheMs: record.cacheMs, timeoutMs: record.timeoutMs,
    async collect() { throw new Error('installed plugins expose collectTile'); },
    async discoverChoices({ field, signal }) {
      return call<PluginConfigChoice[]>(record, 'discover', { field }, signal);
    },
    async collectTile({ signal, config, previous }) {
      const overrides = Object.fromEntries(credentialFields(record)
        .map(([field, definition]) => [definition.environment, readCredential(record, field)]));
      return call<PluginTileContent>(record, 'collect', { config, previous }, signal, overrides);
    },
  };
  if (record.push) plugin.subscribe = (notify, { config }) => {
    const child = launch(record, 'subscribe');
    child.on('error', () => child.kill());
    child.on('message', (message: { update?: boolean; error?: string }) => {
      if (message.error) child.kill();
      else if (message.update) notify();
    });
    child.send({ config }, error => { if (error) child.kill(); });
    return () => { child.kill(); };
  };
  setLoader(record.metadata.id, async () => ({ default: plugin }));
}

const installed = new Map<string, Installed>();
function credentialFields(record: Installed) {
  return Object.entries(record.metadata.credentials ?? {}).filter(([key, field]) =>
    /^[a-z][a-zA-Z0-9]{0,39}$/.test(key) && field && typeof field.environment === 'string'
    && record.permissions.environment?.includes(field.environment));
}

function credentialFile(record: Installed, field: string) {
  const packageName = packageSpecPattern.exec(record.spec)?.[1];
  const key = createHash('sha256').update(JSON.stringify([packageName, record.metadata.id, field])).digest('hex');
  return join(store, `credential-${key}`);
}

function readCredential(record: Installed, field: string): string | undefined {
  try {
    return readFileSync(credentialFile(record, field), 'utf8').trim() || undefined;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

export function pluginCredentialStatus() {
  return Object.fromEntries([...installed.values()].flatMap(record => {
    const fields = credentialFields(record);
    if (!fields.length) return [];
    const id = record.metadata.id;
    return [[id, Object.fromEntries(fields.map(([key]) => [key, Boolean(readCredential(record, key))]))] as const];
  }));
}

export function savePluginCredential(plugin: unknown, field: unknown, value: unknown) {
  const record = typeof plugin === 'string' ? installed.get(plugin) : undefined;
  if (!record || typeof field !== 'string' || !credentialFields(record).some(([key]) => key === field)) {
    throw new Error('插件未声明或未获准读取此凭证');
  }
  const file = credentialFile(record, field);
  if (value === null) {
    rmSync(file, { force: true });
  } else {
    if (typeof value !== 'string' || !value.trim() || value.trim().length > 4096 || /[\x00-\x1f\x7f]/.test(value)) {
      throw new Error('请输入有效的单行凭证');
    }
    const temporary = `${file}.${randomUUID()}`;
    try {
      writeFileSync(temporary, value.trim(), { mode: 0o600, flag: 'wx' });
      renameSync(temporary, file);
    } finally { rmSync(temporary, { force: true }); }
  }
  register(record);
}

export function loadInstalled() {
  mkdirSync(store, { recursive: true, mode: 0o700 });
  if (!existsSync(stateFile)) return;
  for (const record of readJson(stateFile) as Installed[]) {
    installed.set(record.metadata.id, record);
    register(record);
  }
}

function save(next: Map<string, Installed>) {
  const tmp = `${stateFile}.${randomUUID()}`;
  try {
    writeFileSync(tmp, JSON.stringify([...next.values()], null, 2), { mode: 0o600 });
    renameSync(tmp, stateFile);
  } finally { rmSync(tmp, { force: true }); }
}

export function installedPlugins() {
  return [...installed.values()].map(({ metadata, spec, permissions }) => ({ metadata, spec, permissions }));
}

type CatalogEntry = { spec: string; title: string; permissions?: PluginPermissions; config?: Record<string, string> };
export function pluginCatalog(): CatalogEntry[] {
  const files = [join(catalogDir, 'catalog.json'), process.env.METRO_CUSTOM_CATALOG].filter((file): file is string => Boolean(file && existsSync(file)));
  return files.flatMap(file => (readJson(file) as CatalogEntry[]).filter(entry => packageSpecPattern.test(entry.spec)));
}

function artifact(spec: string) {
  const tar = join(catalogDir, spec.replace(/^@/, '').replaceAll('/', '-').replace('@', '-') + '.tgz');
  return existsSync(tar) ? tar : undefined;
}

export async function installPlugin(spec: string, grant: unknown) {
  const match = packageSpecPattern.exec(spec);
  if (!match) throw new Error('请使用 npm 包名和精确版本，例如 example-plugin@1.0.0');
  const [, name, version] = match;
  const granted = permissions(grant);
  const folder = join(store, 'packages', randomUUID());
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  try {
    writeFileSync(join(folder, 'package.json'), '{"private":true}');
    const local = artifact(spec);
    const bundled = local ? ['@metro-dashboard/plugin-sdk@0.1.0', '@metro-dashboard/quota-data@0.1.0'].flatMap(dependency => {
      const tar = artifact(dependency);
      return tar ? [tar] : [];
    }) : [];
    await run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--save-exact', ...(bundled.length ? ['--offline'] : []), '--', ...bundled, local ?? spec], {
      cwd: folder, timeout: 60_000, maxBuffer: 512_000,
      env: { NODE_ENV: 'production', PATH: process.env.PATH, HOME: folder, npm_config_userconfig: join(folder, 'user.npmrc'), npm_config_globalconfig: join(folder, 'global.npmrc'), npm_config_cache: join(store, 'npm-cache'), npm_config_registry: 'https://registry.npmjs.org/' },
    });
    const packageRoot = join(folder, 'node_modules', name);
    const manifest = readJson(join(packageRoot, 'package.json'));
    if (manifest.name !== name || manifest.version !== version || manifest.metro?.apiVersion !== PLUGIN_API_VERSION
        || typeof manifest.metro.id !== 'string' || !pluginIdPattern.test(manifest.metro.id) || manifest.metro.id === 'push') {
      throw new Error('插件包名、版本或 Metro API 声明不匹配');
    }
    enforce(permissions(manifest.metro.permissions), granted);
    const entry = realpathSync(createRequire(join(folder, 'package.json')).resolve(name));
    if (!entry.startsWith(realpathSync(packageRoot) + sep)) throw new Error('插件入口必须在包内');
    const launchConfig = { folder: realpathSync(folder), entry, permissions: granted };
    const info = await call<Inspection>(launchConfig, 'inspect');
    if (info.metadata.id !== manifest.metro.id || !parseSupportedSizes(info.metadata.supportedSizes)
        || typeof info.metadata.title !== 'string' || typeof info.metadata.description !== 'string') throw new Error('插件元数据无效');
    for (const [key, field] of Object.entries(info.metadata.credentials ?? {})) {
      if (!/^[a-z][a-zA-Z0-9]{0,39}$/.test(key) || typeof field?.label !== 'string'
          || typeof field.description !== 'string' || !envName.test(field.environment)
          || !granted.environment?.includes(field.environment)) throw new Error('插件凭证声明无效或缺少环境变量授权');
    }
    const current = installed.get(info.metadata.id);
    if (current && packageSpecPattern.exec(current.spec)?.[1] !== name) throw new Error('插件 ID 已被另一个包占用');
    for (const source of readDashboardConfig().sources) {
      if (source.kind === 'plugin' && source.plugins[0] === info.metadata.id) {
        validatePluginConfig(info.metadata, source.config);
      }
    }
    const record: Installed = { ...info, spec, ...launchConfig };
    const next = new Map(installed).set(info.metadata.id, record);
    save(next);
    installed.set(info.metadata.id, record);
    register(record);
    if (current) retire(current.folder);
    return info.metadata;
  } catch (error) {
    rmSync(folder, { recursive: true, force: true });
    throw error;
  }
}

export function uninstallPlugin(id: string) {
  const record = installed.get(id);
  if (!record) throw new Error('插件尚未安装');
  const next = new Map(installed);
  next.delete(id);
  save(next);
  installed.delete(id);
  setLoader(id);
  retire(record.folder);
}
