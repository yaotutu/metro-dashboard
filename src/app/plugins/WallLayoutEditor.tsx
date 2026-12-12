'use client';

import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Monitor, Smartphone } from 'lucide-react';
import { sameJson, type WallLayoutSnapshot } from '@metro-dashboard/plugin-sdk';
import { applyLayout, moveId } from '@/components/metro/layout';
import { useManifests } from '@/components/dashboard/useManifests';
import { useSources } from '@/components/dashboard/useSources';

export function WallLayoutEditor({ save, editableIds }: { save(layout: WallLayoutSnapshot): Promise<WallLayoutSnapshot>; editableIds: readonly string[] }) {
  const sources = useSources();
  const feed = useManifests(sources.sources, sources.refreshKey);
  const frame = useRef<HTMLIFrameElement>(null);
  const [portrait, setPortrait] = useState(false);
  const [selection, setSelection] = useState('');
  const [draft, setDraft] = useState<WallLayoutSnapshot>();
  const [recentSave, setRecentSave] = useState<{ previous: string; layout: WallLayoutSnapshot }>();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const saved = recentSave?.previous === sources.layout.revision ? recentSave.layout : sources.layout;
  const layout = draft ?? saved;
  const dirty = !!draft && (!sameJson(layout.order, saved.order) || !sameJson(layout.spans, saved.spans));
  const tiles = useMemo(() => applyLayout(feed.tiles, layout), [feed.tiles, layout]);
  const selected = tiles.find(tile => tile.id === selection) ?? tiles[0];
  const index = selected ? tiles.indexOf(selected) : -1;
  const sourceId = selected?.id.split(':')[0];
  const settingsId = sourceId && editableIds.includes(sourceId) ? sourceId : undefined;

  const syncPreview = useEffectEvent(() => {
    frame.current?.contentWindow?.postMessage({
      type: 'metro-preview',
      preview: { tiles, title: sources.title, selected: selected?.id, disabled: saving },
    }, location.origin);
  });

  function update(next: WallLayoutSnapshot) {
    setDraft(next);
    setMessage('');
  }

  function move(id: string, toIndex: number) {
    if (saving || toIndex < 0) return;
    const visible = tiles.map(tile => tile.id);
    const order = moveId(visible, id, toIndex);
    if (order === visible) return;
    setSelection(id);
    update({ ...layout, order: [...order, ...layout.order.filter(tileId => !visible.includes(tileId))] });
  }

  const receive = useEffectEvent((event: MessageEvent) => {
    if (event.origin !== location.origin || event.source !== frame.current?.contentWindow) return;
    const { type, id, target } = event.data ?? {};
    if (type === 'metro-preview-ready') syncPreview();
    if (type === 'metro-preview-select' && tiles.some(tile => tile.id === id)) setSelection(id);
    if (type === 'metro-preview-move') move(id, tiles.findIndex(tile => tile.id === target));
  });

  useEffect(() => {
    const onMessage = (event: MessageEvent) => receive(event);
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);
  useEffect(() => {
    syncPreview();
  }, [tiles, sources.title, layout.order, selected?.id, saving]);

  async function persist() {
    setSaving(true);
    setMessage('');
    try {
      const result = await save(layout);
      setRecentSave({ previous: sources.layout.revision, layout: result });
      setDraft(undefined);
      setMessage('已应用，展示屏会自动同步。');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '布局保存失败');
    } finally {
      setSaving(false);
    }
  }

  const loading = sources.loading || feed.loading;
  return <section aria-label="展示屏布局">
    <div className="admin-previewToolbar">
      <h2>展示屏预览</h2>
      <div className="admin-orientation" role="group" aria-label="预览方向">
        <button type="button" aria-pressed={!portrait} onClick={() => setPortrait(false)}><Monitor size={16} />横屏</button>
        <button type="button" aria-pressed={portrait} onClick={() => setPortrait(true)}><Smartphone size={16} />竖屏</button>
      </div>
      {selected && <div className="admin-actions admin-moveActions" role="group" aria-label="移动选中的磁贴">
        <button type="button" disabled={saving || index <= 0} onClick={() => move(selected.id, index - 1)}><ArrowLeft size={15} aria-hidden="true" />左移</button>
        <button type="button" disabled={saving || index >= tiles.length - 1} onClick={() => move(selected.id, index + 1)}><ArrowRight size={15} aria-hidden="true" />右移</button>
        {settingsId && <Link href={`/plugins/settings/${encodeURIComponent(settingsId)}`}
          onNavigate={event => {
            if (saving || (dirty && !window.confirm('离开前尚未应用顺序更改。放弃更改并打开设置？'))) event.preventDefault();
          }}>编辑磁贴</Link>}
      </div>}
    </div>
    <div className="admin-previewStage" data-portrait={portrait}>
      <iframe ref={frame} src="/plugins/preview" title="展示屏实时预览" />
      {!tiles.length && <p role="status">{loading ? '正在读取磁贴…' : '启用来源后，可以在这里调整磁贴。'}</p>}
    </div>
    <div className="admin-layoutFooter">
      <button className="admin-primary" type="button" disabled={saving || !dirty} onClick={() => void persist()}>{saving ? '正在应用…' : '应用到展示屏'}</button>
      <button type="button" disabled={saving || (!layout.order.length && !Object.keys(layout.spans).length)} onClick={() => update({ revision: layout.revision, order: [], spans: {} })}>恢复默认</button>
      <button type="button" disabled={saving || !draft} onClick={() => { setDraft(undefined); setMessage(''); }}>放弃草稿</button>
      <span className="admin-layoutStatus" role="status">{message || (dirty ? '有未应用的更改' : '')}</span>
    </div>
  </section>;
}
