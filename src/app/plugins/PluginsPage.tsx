'use client';

import { useEffect, useEffectEvent, useState, useTransition, type CSSProperties, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, LayoutGrid, Package, Plug } from 'lucide-react';
import { tileSizes, tileTones, type PluginConfigChoice, validatePluginConfig, type PluginMetadata, type TileSpec, type TileSpan, type PluginPermissions, type WallLayoutSnapshot } from '@metro-dashboard/plugin-sdk';
import { TileContent } from '@/components/tile-views/TileContent';
import { WallLayoutEditor } from './WallLayoutEditor';

type Source = { id: string; plugin: string; size: string; tone: string; mode: 'tile' | 'page'; span?: TileSpan; config: Record<string, string> };

const toneNames = { accent: '蓝色', emerald: '翠绿色', violet: '紫色', petrol: '青色', crimson: '红色', orange: '橙色', magenta: '洋红色' };
type Directory = {
  title: string;
  credentials?: Record<string, Record<string, boolean>>;
  catalog: { spec: string; title: string; config?: Record<string, string>; permissions?: PluginPermissions }[];
  installed: { spec: string; metadata: PluginMetadata; permissions: PluginPermissions; builtin?: boolean }[];
  enabled: Source[];
};

function sizesFor(metadata?: PluginMetadata) {
  return Object.entries(tileSizes).filter(([, dimensions]) => metadata?.supportedSizes.some(base => {
    const scale = dimensions.columns / base.columns;
    return Number.isInteger(scale) && scale >= 1 && base.rows * scale === dimensions.rows;
  }));
}

const packageName = (spec: string) => spec.slice(0, spec.lastIndexOf('@'));
const packageVersion = (spec: string) => spec.slice(spec.lastIndexOf('@') + 1);

function newerRelease(candidate: string, installed: string) {
  const next = packageVersion(candidate);
  if (!/^\d+\.\d+\.\d+$/.test(next)) return false;
  const current = packageVersion(installed);
  const parts = current.split('-')[0].split('.').map(Number);
  for (const [index, part] of next.split('.').entries()) {
    const diff = Number(part) - parts[index];
    if (diff) return diff > 0;
  }
  return current.includes('-');
}

function permissionSummary(permissions?: PluginPermissions) {
  return [
    permissions?.network && '访问网络',
    permissions?.subprocess && '运行本地命令',
    ...(permissions?.environment ?? []).map(name => `读取环境变量 ${name}`),
    ...(permissions?.read ?? []).map(path => `读取 ${path}`),
  ].filter(Boolean).join('、') || '无额外权限';
}

const sections = [
  { id: 'enabled', label: '磁贴管理', icon: Plug },
  { id: 'layout', label: '预览', icon: LayoutGrid },
  { id: 'catalog', label: '插件管理', icon: Package },
] as const;

async function request(body?: Record<string, unknown>, signal?: AbortSignal) {
  const response = await fetch('/api/plugins', {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    signal,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? '插件请求失败');
  return data;
}

export function PluginsPage({ initialView = 'enabled', settingsId, initialChoice }: { initialView?: 'enabled' | 'layout'; settingsId?: string; initialChoice?: string }) {
  const router = useRouter();
  const [switchingTile, startTileSwitch] = useTransition();
  const [section, setSection] = useState<typeof sections[number]['id']>(initialView);
  const [showInstaller, setShowInstaller] = useState(false);
  const [directory, setDirectory] = useState<Directory>();
  const [spec, setSpec] = useState('');
  const [permissions, setPermissions] = useState('{}');
  const [pendingInstall, setPendingInstall] = useState<Directory['catalog'][number]>();
  const [plugin, setPlugin] = useState('');
  const [id, setId] = useState('');
  const [size, setSize] = useState('');
  const [tone, setTone] = useState('');
  const [mode, setMode] = useState<Source['mode']>('tile');
  const [resetSpan, setResetSpan] = useState(false);
  const [editing, setEditing] = useState(false);
  const [config, setConfig] = useState<Record<string, string>>({});
  const [credentialInputs, setCredentialInputs] = useState<Record<string, string>>({});
  const [credentialRevision, setCredentialRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [choiceField, setChoiceField] = useState('');
  const [checking, setChecking] = useState('');
  const [choices, setChoices] = useState<Record<string, PluginConfigChoice[]>>({});
  const [preview, setPreview] = useState<{ key: string; tile: TileSpec } | { key: string; error: string }>();
  const [message, setMessage] = useState('');

  async function run(action?: () => Record<string, unknown>) {
    setBusy(true);
    setMessage('');
    try {
      const input = action?.();
      const result = input ? await request(input) : undefined;
      const updated: Directory = await request();
      setDirectory(updated);
      if (result?.metadata && section === 'enabled' && !settingsId) choosePlugin(updated, result.metadata.id);
      if (input?.action === 'disable' || (input?.action === 'enable' && !settingsId)) setPlugin('');
      if (input && input.action !== 'install' && input.action !== 'credential') {
        setMessage(input.action === 'enable' && !input.edit ? '已添加到看板末尾。' : '已保存，看板会自动同步。');
      }
      if (input?.action === 'install' && section === 'catalog') {
        setShowInstaller(false);
        setSpec('');
        setPermissions('{}');
        setMessage(input.update ? '插件已更新。' : '插件已安装。');
      }
      if (input?.action === 'credential') {
        setCredentialInputs(previous => ({ ...previous, [String(input.field)]: '' }));
        setCredentialRevision(value => value + 1);
        const metadata = updated.installed.find(item => item.metadata.id === input.plugin)?.metadata;
        if (metadata && Object.values(metadata.config ?? {}).some(field => field.discoverable)) {
          setChoices({});
          void loadChoices(metadata, choiceField);
        } else setMessage(result.configured ? '凭证已保存。' : '凭证已移除。');
      }
      if (input?.action === 'uninstall') setMessage('插件已卸载。');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '操作失败');
    } finally { setBusy(false); }
  }

  function submit(event: FormEvent, action?: () => Record<string, unknown>) {
    event.preventDefault();
    void run(action);
  }

  function choosePlugin(current: Directory, pluginId: string, source?: Source) {
    setSection('enabled');
    setPendingInstall(undefined);
    setCredentialInputs({});
    setEditing(!!source);
    setResetSpan(false);
    setChoices({});
    setPreview(undefined);
    setPlugin(pluginId);
    const ids = new Set(current.enabled.map(item => item.id));
    let nextId = pluginId;
    for (let n = 2; ids.has(nextId); n++) nextId = `${pluginId.slice(0, 39 - String(n).length)}-${n}`;
    setId(source?.id ?? nextId);
    const entry = current.installed.find(item => item.metadata.id === pluginId);
    const group = entry?.metadata.chooseOne ?? [];
    const field = group.find(name => source?.config[name]) ?? group[0] ?? '';
    setChoiceField(field);
    const example = current.catalog.find(item => item.spec === entry?.spec);
    const defaults = Object.entries(entry?.metadata.config ?? {}).flatMap(([name, definition]) => {
      const value = definition.default ?? example?.config?.[name];
      return value !== undefined && !definition.discoverable ? [[name, value]] : [];
    });
    setConfig(source?.config ?? Object.fromEntries(defaults));
    const choices = sizesFor(entry?.metadata);
    setSize(source ? source.size : choices.find(([key]) => key === 'square')?.[0] ?? choices[0]?.[0] ?? '');
    setTone(source?.tone ?? '');
    setMode(source?.mode ?? 'tile');
    setMessage('');
    if (entry) void loadChoices(entry.metadata, field);
  }

  const selected = directory?.installed.find(item => item.metadata.id === plugin);
  const savedSpan = settingsId ? directory?.enabled.find(source => source.id === settingsId)?.span : undefined;
  const availableSizes = sizesFor(selected?.metadata);
  const group = selected?.metadata.chooseOne;
  const filledConfig = Object.fromEntries(Object.entries(config).filter(([name, value]) =>
    value.trim() && (!group?.includes(name) || name === choiceField)));
  const missingPreviewData = Object.entries(selected?.metadata.config ?? {}).some(([name, field]) =>
    (group?.includes(name) ? name === choiceField : field.required) && !filledConfig[name]);
  const validSize = availableSizes.some(([key]) => key === (size || 'square'));
  let previewValidation: string | undefined;
  if (selected && !missingPreviewData) {
    try { validatePluginConfig(selected.metadata, filledConfig); }
    catch (error) { previewValidation = error instanceof Error ? error.message : '请检查配置'; }
  }
  const previewKey = section === 'enabled' && selected && !missingPreviewData && !previewValidation && validSize
    ? JSON.stringify({ action: 'preview', plugin, config: filledConfig, size, tone, credentialRevision })
    : undefined;
  const previewResult = preview?.key === previewKey ? preview : undefined;
  const previewTile = previewResult && 'tile' in previewResult ? previewResult.tile : undefined;
  const previewError = previewResult && 'error' in previewResult ? previewResult.error : undefined;

  useEffect(() => {
    if (!previewKey) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const result = await request(JSON.parse(previewKey), controller.signal);
        if (!controller.signal.aborted) setPreview({ key: previewKey, tile: result.tile });
      } catch (error) {
        if (!controller.signal.aborted) setPreview({
          key: previewKey, error: error instanceof Error ? error.message : '暂时无法预览磁贴',
        });
      }
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [previewKey]);

  async function loadChoices(metadata: PluginMetadata, active: string, retry?: string) {
    const fields = retry ? [retry] : Object.entries(metadata.config ?? {})
      .filter(([name, field]) => field.discoverable && (!metadata.chooseOne?.includes(name) || name === active))
      .map(([name]) => name);
    if (!fields.length) return;
    setChecking('choices');
    setMessage('');
    try {
      await Promise.all(fields.map(async field => {
        try {
          const result = await request({ action: 'choices', plugin: metadata.id, field });
          setChoices(previous => ({ ...previous, [field]: result.choices }));
          if (!result.choices.length) setMessage('没有可选数据。确认上游已配置后，可以重新读取。');
        } catch (error) {
          setMessage(error instanceof Error ? error.message : '读取插件数据失败');
        }
      }));
    } finally {
      setChecking('');
    }
  }

  const catalogByName = new Map(directory?.catalog.map(item => [packageName(item.spec), item]));
  const installedNames = new Set(directory?.installed.map(item => packageName(item.spec)));
  const contentOptions = [
    ...(directory?.installed.map(item => ({
      value: `installed:${item.metadata.id}`,
      label: catalogByName.get(packageName(item.spec))?.title ?? item.metadata.title,
    })) ?? []),
    ...[...catalogByName].filter(([name]) => !installedNames.has(name))
      .map(([, item]) => ({ value: `catalog:${item.spec}`, label: item.title })),
  ];
  const requiresConfig = !!group?.length || Object.values(selected?.metadata.config ?? {}).some(field => field.required);

  function renderFields() {
    if (!selected || !directory) return null;
    return Object.entries(selected.metadata.config ?? {}).filter(([name]) => !group?.includes(name) || name === choiceField).map(([name, field]) => {
      const value = config[name] ?? '';
      const options = field.choices ?? choices[name] ?? [];
      const update = (next: string) => setConfig(previous => ({ ...previous, [name]: next }));
      return <div className="admin-sourceField" key={name}>
        <label>{field.label ?? name}
          {field.type === 'select' || field.discoverable ? <select value={value} required={field.required || group?.includes(name)} disabled={checking === 'choices'} onChange={event => update(event.target.value)}>
            <option value="">{checking === 'choices' ? '正在读取…' : '请选择'}</option>
            {value && !options.some(choice => choice.value === value) && <option value={value}>{value}（当前配置）</option>}
            {options.map(choice => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
          </select> : <input value={value} type={field.type === 'number' ? 'number' : 'text'}
            min={field.type === 'number' ? field.min : undefined} max={field.type === 'number' ? field.max : undefined}
            step={field.type === 'number' ? 'any' : undefined} placeholder={field.example ?? directory.catalog.find(item => item.spec === selected.spec)?.config?.[name]} required={field.required || group?.includes(name)} onChange={event => update(event.target.value)} />}
          <small>{field.description}</small>
        </label>
        {field.discoverable && !checking && !options.length && <button type="button" disabled={busy} onClick={() => void loadChoices(selected.metadata, choiceField, name)}>
          重新读取
        </button>}
      </div>;
    });
  }

  const initialize = useEffectEvent((result: Directory) => {
    setDirectory(result);
    if (settingsId) {
      const source = result.enabled.find(item => item.id === settingsId);
      if (source && result.installed.some(item => item.metadata.id === source.plugin)) choosePlugin(result, source.plugin, source);
      else setMessage('找不到可配置的磁贴，或对应插件已卸载。');
    } else if (initialChoice) {
      const installed = result.installed.find(item => `installed:${item.metadata.id}` === initialChoice);
      if (installed) choosePlugin(result, installed.metadata.id);
      else {
        const catalog = result.catalog.find(item => `catalog:${item.spec}` === initialChoice);
        if (catalog) setPendingInstall(catalog);
        else setMessage('这个插件已不在目录中，请重新选择。');
      }
    }
  });

  useEffect(() => {
    const controller = new AbortController();
    void request(undefined, controller.signal).then(result => { if (!controller.signal.aborted) initialize(result); }).catch(error => {
      if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : '加载管理页失败');
    });
    return () => controller.abort();
  }, [settingsId, initialChoice]);

  return <main className="admin-page">
    <aside className="admin-sidebar">
      <header className="admin-brand"><LayoutGrid size={20} aria-hidden="true" /><strong>Metro Dashboard</strong></header>
      {directory && <nav aria-label="管理导航">{sections.map(({ id, label, icon: Icon }) => {
        const href = id === 'layout' && initialView !== 'layout' ? '/plugins/layout'
          : (settingsId || initialView === 'layout') && id === 'enabled' ? '/plugins' : undefined;
        const current = section === id ? 'page' : undefined;
        const content = <><Icon size={18} aria-hidden="true" />{label}</>;
        return href ? <Link key={id} href={href} aria-current={current}>{content}</Link> :
          <button key={id} type="button" disabled={busy} aria-current={current}
            onClick={() => { setSection(id); setMessage(''); }}>{content}</button>;
      })}</nav>}
      <Link className="admin-wallLink" href="/">打开看板 <ArrowUpRight size={15} aria-hidden="true" /></Link>
    </aside>
    <div className="admin-content">
      <header className="admin-heading">
        <h1>{directory ? sections.find(item => item.id === section)?.label : '看板管理'}</h1>
      </header>
      {!directory && (message
        ? <button type="button" disabled={busy} onClick={() => window.location.reload()}>重新加载</button>
        : <p role="status">正在加载管理页…</p>)}
      {section !== 'enabled' || !directory ? <p className="admin-status" role="status">{message}</p> : null}
      {directory && <>
      {!settingsId && <div hidden={section !== 'layout'}>

      <WallLayoutEditor editableIds={directory.enabled.filter(source => directory.installed.some(item => item.metadata.id === source.plugin)).map(source => source.id)} save={async (layout: WallLayoutSnapshot) => (
        await request({ action: 'layout', revision: layout.revision, layout })
      ).layout} />
      </div>}
      {section === 'catalog' && <section className="admin-pluginManager" aria-label="插件管理">
        <div className="admin-pluginHeader">
          <h2>已安装插件</h2>
          <button className="admin-primary" type="button" disabled={busy} aria-expanded={showInstaller}
            onClick={() => { setShowInstaller(value => !value); setMessage(''); }}>
            {showInstaller ? '收起安装' : '＋ 安装插件'}
          </button>
        </div>
        {showInstaller && <div className="admin-panel admin-pluginInstaller">
          <h3>可安装的插件</h3>
          <ul>{[...catalogByName].filter(([name]) => !installedNames.has(name)).map(([, item]) => <li key={item.spec}>
            <strong>{item.title}</strong>
            <button type="button" disabled={busy} onClick={() => {
              if (window.confirm(`安装「${item.title}」？\n所需权限：${permissionSummary(item.permissions)}`)) {
                void run(() => ({ action: 'install', spec: item.spec, permissions: item.permissions ?? {} }));
              }
            }}>安装</button>
          </li>)}</ul>
          {[...catalogByName.keys()].every(name => installedNames.has(name)) && <p>目录里的插件都已安装。</p>}
          <details>
            <summary>从 npm 安装其他插件</summary>
            <form onSubmit={event => submit(event, () => ({ action: 'install', spec: spec.trim(), permissions: JSON.parse(permissions) }))}>
              <label>包名与版本<input value={spec} onChange={event => setSpec(event.target.value)} required placeholder="example-plugin@1.0.0" /></label>
              <label>批准的权限（JSON）<textarea rows={3} value={permissions} onChange={event => setPermissions(event.target.value)} required /></label>
              <button type="submit" disabled={busy}>安装</button>
            </form>
          </details>
        </div>}
        <ul>{directory.installed.filter(item => !item.builtin).map(item => {
          const name = packageName(item.spec);
          const title = catalogByName.get(name)?.title ?? item.metadata.title;
          const update = directory.catalog.reduce<Directory['catalog'][number] | undefined>((latest, candidate) =>
            packageName(candidate.spec) === name && newerRelease(candidate.spec, latest?.spec ?? item.spec) ? candidate : latest, undefined);
          const inUse = directory.enabled.some(source => source.plugin === item.metadata.id);
          return <li key={item.metadata.id}>
            <div><strong>{title}</strong><small>版本 {packageVersion(item.spec)}{inUse ? ' · 有磁贴在使用' : ''}</small></div>
            <div className="admin-actions">
              {update && <button type="button" disabled={busy} onClick={() => {
                const grant = { ...item.permissions, ...update.permissions };
                if (window.confirm(`将「${title}」更新到 ${packageVersion(update.spec)}？\n所需权限：${permissionSummary(grant)}`)) {
                  void run(() => ({ action: 'install', spec: update.spec, permissions: grant, update: true }));
                }
              }}>更新</button>}
              <button type="button" disabled={busy || inUse} onClick={() => {
                if (window.confirm(`卸载「${title}」？`)) void run(() => ({ action: 'uninstall', plugin: item.metadata.id }));
              }}>卸载</button>
            </div>
          </li>;
        })}</ul>
        {!directory.installed.some(item => !item.builtin) && <p>还没有安装插件。</p>}
      </section>}
      {section === 'enabled' && <section className="admin-tileManager" aria-label="磁贴管理">
        <div className="admin-tileToolbar">
          <label>当前磁贴
            <select value={settingsId ?? ''} disabled={busy || switchingTile} onChange={event => {
              const next = event.target.value;
              startTileSwitch(() => router.push(`/plugins/settings/${encodeURIComponent(next)}`));
            }}>
              <option value="" disabled>选择已有磁贴</option>
              {settingsId && !directory.enabled.some(source => source.id === settingsId) &&
                <option value={settingsId} disabled>磁贴已移除</option>}
              {directory.enabled.map(source => {
                const item = directory.installed.find(entry => entry.metadata.id === source.plugin);
                const name = source.config.title || source.config.alias || source.config.name || source.config.account
                  || source.config.modelId || source.config.accountId || item?.metadata.title || source.id;
                return <option key={source.id} value={source.id} disabled={!item}>
                  {name}{name === source.id ? '' : ` · ${source.id}`}{item ? '' : '（插件未安装）'}
                </option>;
              })}
            </select>
          </label>
          <details className="admin-addMenu">
            <summary>＋ 添加磁贴</summary>
            <div className="admin-panel admin-addChoices">
              {contentOptions.length ? contentOptions.map(option => <button key={option.value} type="button"
                disabled={busy || switchingTile} onClick={event => {
                  const menu = event.currentTarget.closest('details');
                  if (menu) menu.open = false;
                  if (!settingsId) {
                    if (option.value.startsWith('installed:')) choosePlugin(directory, option.value.slice('installed:'.length));
                    else {
                      setPendingInstall(directory.catalog.find(item => `catalog:${item.spec}` === option.value));
                      setPlugin('');
                      setMessage('');
                    }
                  } else startTileSwitch(() => router.push(`/plugins?add=${encodeURIComponent(option.value)}`));
                }}>{option.label}</button>) : <p>目录中暂无可用插件。</p>}
            </div>
          </details>
          <details>
            <summary>看板设置</summary>
            <form onSubmit={event => submit(event, () => ({ action: 'title', title: new FormData(event.currentTarget).get('title') }))}>
              <label>看板标题<input name="title" key={directory.title} defaultValue={directory.title} maxLength={120} required /></label>
              <button type="submit" disabled={busy}>保存标题</button>
            </form>
          </details>
        </div>
        <div className="admin-tileDetail">
          <div className="admin-panel admin-sourceSettings">
            {settingsId && <h2>编辑磁贴</h2>}
            <p className="admin-status" role="status">{message}</p>
            {!settingsId && !selected && !pendingInstall && <p>从顶部添加磁贴，或选择已有磁贴进行编辑。</p>}
            {!settingsId && selected && <h2>{catalogByName.get(packageName(selected.spec))?.title ?? selected.metadata.title}</h2>}
            {pendingInstall && <div className="admin-sourceSettings">
              <p>添加「{pendingInstall.title}」需要先安装插件。</p>
              <small>{pendingInstall.spec} · {permissionSummary(pendingInstall.permissions)}</small>
              <button className="admin-primary" type="button" disabled={busy} onClick={() => void run(() => ({
                action: 'install', spec: pendingInstall.spec, permissions: pendingInstall.permissions ?? {},
              }))}>{busy ? '正在安装…' : '授权并继续'}</button>
            </div>}
            {Object.entries(selected?.metadata.credentials ?? {}).map(([field, definition]) => {
              const configured = directory.credentials?.[plugin]?.[field];
              if (configured === undefined) return null;
              const value = credentialInputs[field] ?? '';
              return <details className="admin-pluginCredential" key={`${plugin}:${field}`}>
                <summary>{definition.label}（{configured ? '已配置' : '选填'}）</summary>
                <form onSubmit={event => submit(event, () => ({ action: 'credential', plugin, field, value }))}>
                  <label>{configured ? '替换凭证' : '填写凭证'}
                    <input type="password" autoComplete="off" value={value} required maxLength={4096}
                      onChange={event => setCredentialInputs(previous => ({ ...previous, [field]: event.target.value }))} />
                  </label>
                  <small>{definition.description}</small>
                  <div className="admin-actions">
                    <button type="submit" disabled={busy || !value.trim()}>保存凭证</button>
                    {configured && <button type="button" disabled={busy} onClick={() => {
                      if (window.confirm(`移除「${definition.label}」？此操作会影响共用该凭证的磁贴。`)) {
                        void run(() => ({ action: 'credential', plugin, field, value: null }));
                      }
                    }}>移除凭证</button>}
                  </div>
                </form>
              </details>;
            })}
            {selected && <form onSubmit={event => submit(event, () => ({
              action: 'enable', edit: editing, plugin, id, size, tone, mode: editing ? mode : 'tile',
              config: filledConfig, resetSpan,
            }))}>
              {editing && <p>{selected.metadata.title} · {id}</p>}
              {group && <label>查看方式
                <select value={choiceField} disabled={!!checking} onChange={event => {
                  setChoiceField(event.target.value);
                  setMessage('');
                  void loadChoices(selected.metadata, event.target.value);
                }}>
                  {group.map(name => <option key={name} value={name}>{selected.metadata.config?.[name]?.modeLabel ?? selected.metadata.config?.[name]?.label ?? name}</option>)}
                </select>
              </label>}
              {editing || requiresConfig ? renderFields() : Object.keys(selected.metadata.config ?? {}).length > 0 &&
                <details><summary>自定义数据</summary>{renderFields()}</details>}
              <details open={editing || undefined}>
                <summary>尺寸和颜色</summary>
                <label>默认尺寸<select value={size} onChange={event => { setSize(event.target.value); if (savedSpan) setResetSpan(true); }}>
                  {availableSizes.some(([key]) => key === 'square') && <option value="">系统默认（2×2）</option>}
                  {!size && !availableSizes.some(([key]) => key === 'square') && <option value="" disabled>请选择支持的尺寸</option>}
                  {size && !availableSizes.some(([key]) => key === size) && <option value={size} disabled>先前配置：{size}</option>}
                  {availableSizes.map(([key, span]) => <option key={key} value={key}>{span.columns}×{span.rows}</option>)}
                </select></label>
                {savedSpan && <label>
                  <span><input className="admin-resetSpan" type="checkbox" checked={resetSpan} onChange={event => setResetSpan(event.target.checked)} /> 使用上方尺寸替换当前排版尺寸（{savedSpan.columns}×{savedSpan.rows}）</span>
                </label>}
                <label>磁贴颜色<select value={tone} onChange={event => setTone(event.target.value)}>
                  <option value="">自动</option>
                  {tileTones.map(value => <option value={value} key={value}>{toneNames[value]}</option>)}
                </select></label>
              </details>
              <details>
                <summary>高级设置</summary>
                <label>磁贴 ID<input value={id} onChange={event => setId(event.target.value)} readOnly={editing} required pattern={'[A-Za-z0-9][A-Za-z0-9_\\-]{0,39}'} /></label>
                {editing && <label>默认分组<select value={mode} onChange={event => setMode(event.target.value === 'page' ? 'page' : 'tile')}>
                  <option value="tile">跟在主屏磁贴之后</option>
                  <option value="page">主屏磁贴</option>
                </select></label>}
              </details>
              <div className="admin-actions">
                <button className="admin-primary" type="submit" disabled={busy || !!checking || !validSize || !!previewValidation}>{busy ? '正在保存…' : '保存'}</button>
                {settingsId ? <Link href="/plugins/layout">返回预览</Link> :
                  <button type="button" onClick={() => { setPlugin(''); setMessage(''); }} disabled={busy || !!checking}>取消</button>}
                {editing && <button type="button" disabled={busy || !!checking} onClick={() => {
                  if (window.confirm(`从展示屏移除磁贴 ${id}？`)) void run(() => ({ action: 'disable', id }));
                }}>移除磁贴</button>}
              </div>
            </form>}
          </div>
          <section className="admin-panel admin-addPreview" aria-label="磁贴预览">
          <h2>磁贴预览</h2>
          {previewTile ? <div className="admin-draftTile" style={{
            '--preview-columns': previewTile.span.columns, '--preview-rows': previewTile.span.rows,
          } as CSSProperties}><TileContent tile={previewTile} span={previewTile.span} order={0} /></div>
            : <p role="status">{previewError || previewValidation || (previewKey ? '正在加载预览…'
              : !selected ? '选择磁贴后自动预览。' : !validSize ? '请选择支持的尺寸。'
              : checking ? '正在读取可用数据…' : '完成必填项后自动预览。')}</p>}
          </section>
        </div>
      </section>}
      </>}
    </div>
  </main>;
}
