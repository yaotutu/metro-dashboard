'use client';

import { useEffect, useState, type DragEvent } from 'react';
import type { TileSpec } from '@metro-dashboard/plugin-sdk';
import { DashboardWall } from '@/components/dashboard/DashboardWall';

type Preview = { tiles: TileSpec[]; title: string; selected?: string; disabled: boolean };

function tileAt(target: EventTarget) {
  return target instanceof Element ? target.closest<HTMLElement>('[data-widget-id]') : null;
}

export default function WallPreview() {
  const [preview, setPreview] = useState<Preview>();

  useEffect(() => {
    function receive(event: MessageEvent) {
      if (event.origin !== location.origin || event.source !== window.parent || event.data?.type !== 'metro-preview') return;
      setPreview(event.data.preview);
    }
    window.addEventListener('message', receive);
    window.parent.postMessage({ type: 'metro-preview-ready' }, location.origin);
    return () => window.removeEventListener('message', receive);
  }, []);

  useEffect(() => {
    for (const tile of document.querySelectorAll<HTMLElement>('[data-widget-id]')) {
      tile.tabIndex = 0;
      tile.draggable = !preview?.disabled;
      tile.toggleAttribute('data-tile-selected', tile.dataset.widgetId === preview?.selected);
    }
  }, [preview]);

  function drop(event: DragEvent) {
    const target = tileAt(event.target)?.dataset.widgetId;
    if (!target || preview?.disabled) return;
    event.preventDefault();
    window.parent.postMessage({ type: 'metro-preview-move', id: event.dataTransfer.getData('application/x-metro-tile'), target }, location.origin);
  }

  if (!preview) return null;
  return <div className="admin-previewWall"
    onKeyDown={event => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const tile = tileAt(event.target);
      if (!tile || event.target !== tile) return;
      event.preventDefault();
      tile.click();
    }}
    onClickCapture={event => {
      const id = tileAt(event.target)?.dataset.widgetId;
      if (!id) return;
      event.preventDefault();
      event.stopPropagation();
      window.parent.postMessage({ type: 'metro-preview-select', id }, location.origin);
    }}
    onDragStart={event => {
      const id = tileAt(event.target)?.dataset.widgetId;
      if (!id || preview.disabled || event.target !== tileAt(event.target)) {
        event.preventDefault();
        return;
      }
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('application/x-metro-tile', id);
    }}
    onDragOver={event => {
      if (!preview.disabled && tileAt(event.target) && event.dataTransfer.types.includes('application/x-metro-tile')) {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
      }
    }}
    onDrop={drop}>
    <DashboardWall tiles={preview.tiles} title={preview.title} packing="ordered" />
  </div>;
}
