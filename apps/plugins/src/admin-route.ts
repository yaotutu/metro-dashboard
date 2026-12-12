import { randomUUID } from 'node:crypto';
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MAX_SOURCES, parseAppPolicy, tileSizes, tileTones, validatePluginConfig } from '@metro-dashboard/plugin-sdk';
import { resolveDashboardConfig } from './dashboard-config';
import { readWallLayout, saveWallLayout } from './wall-layout';
import { installedPlugins, installPlugin, pluginCatalog, pluginCredentialStatus, savePluginCredential, uninstallPlugin } from './installed';

import { pluginLoaders } from './loaders';
import { previewPluginTile } from './plugin-feed';
import push from './builtins/push';

function configurablePlugins() {
  return [...installedPlugins(), {
    metadata: push.metadata, spec: '@metro-dashboard/push@0.0.0', permissions: {}, builtin: true,
  }];
}

let changing = false;

function sourcesFile() {
  return resolve(process.env.DASHBOARD_CONFIG ?? 'dashboard.config.json');
}

function rawConfig(): { title?: string; sources: Record<string, unknown>[] } {
  const file = sourcesFile();
  try {
    const config = JSON.parse(readFileSync(file, 'utf8'));
    if (!config || !Array.isArray(config.sources)) throw new Error('看板配置必须包含来源列表');
    return config;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { sources: [] };
    throw error;
  }
}

function writeConfig(raw: ReturnType<typeof rawConfig>) {
  const file = sourcesFile();
  const temp = `${file}.${randomUUID()}`;
  try {
    writeFileSync(temp, JSON.stringify(raw, null, 2) + '\n', { mode: 0o600 });
    renameSync(temp, file);
  } finally { rmSync(temp, { force: true }); }
}

function updateSource(input: Record<string, unknown>) {
  const { id, plugin, config, size, tone, mode, action } = input;
  if (typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(id)) throw new Error('来源 ID 无效');
  const raw = rawConfig();
  const index = raw.sources.findIndex(source => source && (source.app ?? source.plugin) === id);
  if (action === 'disable') {
    if (index < 0 || typeof raw.sources[index].plugin !== 'string') throw new Error('该插件来源未启用');
    raw.sources.splice(index, 1);
  } else {
    if (input.edit === true) {
      if (index < 0 || raw.sources[index].plugin !== plugin) throw new Error('该磁贴已移除，请重新打开管理页');
    } else if (index >= 0 || resolveDashboardConfig(raw).sources.some(source => source.id === id)) {
      throw new Error('磁贴 ID 已被占用');
    }
    const selected = configurablePlugins().find(({ metadata }) => metadata.id === plugin);
    if (!selected) throw new Error('请先安装插件');
    if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('插件配置必须是对象');
    if (size !== '' && (typeof size !== 'string' || !Object.hasOwn(tileSizes, size))) throw new Error('请选择有效的磁贴尺寸');
    if (tone !== '' && (typeof tone !== 'string' || !(tileTones as readonly string[]).includes(tone))) throw new Error('请选择有效的磁贴颜色');
    if (mode !== 'tile' && mode !== 'page') throw new Error('请选择有效的默认分组');
    validatePluginConfig(selected.metadata, config as Record<string, unknown>);
    const dimensions = tileSizes[(size || 'square') as keyof typeof tileSizes];
    if (!selected.metadata.supportedSizes.some(base => {
      const scale = dimensions.columns / base.columns;
      return scale >= 1 && Number.isInteger(scale) && base.rows * scale === dimensions.rows;
    })) throw new Error('当前插件不支持这个尺寸');
    if (index < 0 && raw.sources.length >= MAX_SOURCES) throw new Error('已达到来源数量上限');
    const source: Record<string, unknown> = { ...raw.sources[index], app: id, plugin, config, mode: index < 0 ? 'tile' : mode };
    if (size) source.size = size;
    else delete source.size;
    if (tone) source.tone = tone;
    else delete source.tone;
    if (index < 0) {
      const layout = readWallLayout();
      const tileId = `${id}:tile`;
      if (layout.order.includes(tileId) || Object.hasOwn(layout.spans, tileId)) {
        const spans = { ...layout.spans };
        delete spans[tileId];
        saveWallLayout({ order: layout.order.filter(key => key !== tileId), spans }, layout.revision);
      }
      raw.sources.push(source);
    }
    else {
      if (input.resetSpan === true) {
        const layout = readWallLayout();
        const tileId = `${id}:tile`;
        if (Object.hasOwn(layout.spans, tileId)) {
          const spans = { ...layout.spans };
          delete spans[tileId];
          saveWallLayout({ ...layout, spans }, layout.revision);
        }
      }
      raw.sources[index] = source;
    }
  }
  writeConfig(raw);
}

export async function adminRoute(request: Request) {
  if (request.method === 'GET') {
    const { title, sources } = resolveDashboardConfig(rawConfig());
    const { spans } = readWallLayout();
    return Response.json({
      title,
      catalog: pluginCatalog(),
      installed: configurablePlugins(),
      credentials: pluginCredentialStatus(),
      enabled: sources.flatMap(source => source.kind === 'plugin' ? [{
        id: source.id, plugin: source.plugins[0], size: source.size ?? '', tone: source.tone ?? '',
        mode: source.mode, span: spans[`${source.id}:tile`], config: source.config ?? {},
      }] : []),
    });
  }
  if (request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
    return Response.json({ error: '请求必须使用 JSON' }, { status: 415 });
  }
  let ownsLock = false;
  try {
    const input = await request.json() as Record<string, unknown>;
    if (input.action === 'choices' || input.action === 'preview') {
      const plugin = configurablePlugins().find(item => item.metadata.id === input.plugin);
      if (!plugin) throw new Error('请先安装插件');
      if (input.action === 'preview') {
        if (!input.config || typeof input.config !== 'object' || Array.isArray(input.config)) throw new Error('插件配置必须是对象');
        return Response.json({ tile: await previewPluginTile(plugin.metadata.id, input.config as Record<string, unknown>, parseAppPolicy(input), request.signal) });
      }
      const field = input.field;
      if (typeof field !== 'string' || !Object.hasOwn(plugin.metadata.config ?? {}, field) || !plugin.metadata.config?.[field]?.discoverable) {
        throw new Error('此配置字段没有可读取的选项');
      }
      const registered = await pluginLoaders.get(plugin.metadata.id)?.();
      const choices = await registered?.default.discoverChoices?.({
        field, signal: AbortSignal.any([request.signal, AbortSignal.timeout(registered.default.timeoutMs ?? 10_000)]),
      });
      if (!Array.isArray(choices)) throw new Error('插件未返回可用选项');
      const unique = new Map<string, { value: string; label: string }>();
      for (const choice of choices.slice(0, 200)) {
        if (typeof choice?.value === 'string' && choice.value.trim() && choice.value.length <= 512
          && typeof choice.label === 'string' && choice.label.trim() && choice.label.length <= 512) {
          unique.set(choice.value, { value: choice.value, label: choice.label });
        }
      }
      return Response.json({ choices: [...unique.values()] });
    }
    if (changing) return Response.json({ error: '已有插件操作正在进行，请稍后重试' }, { status: 409 });
    changing = true;
    ownsLock = true;
    if (input.action === 'credential') {
      savePluginCredential(input.plugin, input.field, input.value);
      return Response.json({ configured: input.value !== null });
    }
    if (input.action === 'layout') {
      const layout = saveWallLayout(input.layout, input.revision);
      return layout ? Response.json({ layout }) : Response.json({ error: '布局已在别处更新，请重新读取后再保存' }, { status: 409 });
    }
    if (input.action === 'install' && typeof input.spec === 'string') return Response.json({ metadata: await installPlugin(input.spec, input.permissions) });
    if (input.action === 'title') {
      if (typeof input.title !== 'string' || !input.title.trim() || input.title.trim().length > 120) throw new Error('看板标题须为 1 到 120 个字符');
      writeConfig({ ...rawConfig(), title: input.title.trim() });
    } else if (input.action === 'enable' || input.action === 'disable') updateSource(input);
    else if (input.action === 'uninstall' && typeof input.plugin === 'string') {
      if (rawConfig().sources.some(source => source.plugin === input.plugin)) throw new Error('先停用该插件的全部实例');
      uninstallPlugin(input.plugin);
    } else throw new Error('未知插件操作');
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message.split('\n')[0].slice(0, 240) : '插件操作失败' }, { status: 400 });
  } finally { if (ownsLock) changing = false; }
}
