'use client';

import { Check, Expand, RotateCcw } from 'lucide-react';
import type { CSSProperties } from 'react';
import { sizeChoicesFor } from './tile-sizing';
import { isSameSpan, type MetroSizeOption, type TileSpan } from './types';
import { useTileProfile } from './useTileDimensions';

/** The WP8.1 app bar that slides up while rearranging: resize picker, reset, done. */
export function EditAppBar({ options, activeSpan, pickerOpen, onTogglePicker, onSize, onReset, onDone }: {
  /** The sizes the entry being edited may take; more than one shows the resize picker. */
  options: readonly MetroSizeOption[];
  /** Current span of that entry, to mark the active size in the picker. */
  activeSpan?: TileSpan;
  pickerOpen: boolean;
  onTogglePicker(): void;
  onSize(span: TileSpan): void;
  onReset(): void;
  onDone(): void;
}) {
  const resizable = options.some(option => !activeSpan || !isSameSpan(option.span, activeSpan));
  const profile = useTileProfile(pickerOpen && resizable);
  const choices = pickerOpen ? sizeChoicesFor(options, activeSpan, profile) : [];
  return (
    <div className="start-appbar" role="toolbar" aria-label="编辑开始屏幕">
      {resizable && (
        <div className="appbar-menu">
          <button type="button" className="appbar-button" onClick={onTogglePicker} aria-expanded={pickerOpen} aria-label="调整磁贴大小">
            <Expand size={20} strokeWidth={1.6} aria-hidden="true" />
            <span>调整大小</span>
          </button>
          {pickerOpen && (
            <div className="size-picker" role="menu" aria-label="磁贴大小（列 × 行）">
              {choices.map(({ option, dimensions: { columns, rows }, size, active }) => {
                const original = `${option.span.columns}×${option.span.rows}`;
                const label = option.label === original ? size : `${option.label} ${size}`;
                return (
                  <button key={size} type="button" role="menuitemradio" title={label} aria-label={label}
                    aria-checked={active} className="size-option" onClick={() => onSize(option.span)}>
                    <span className="size-glyph" style={{ '--option-columns': columns, '--option-rows': rows } as CSSProperties} aria-hidden="true" />
                    <span className="size-label">{size}{label !== size && <small>{option.label}</small>}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
      <button type="button" className="appbar-button" onClick={onReset} aria-label="恢复默认排列">
        <RotateCcw size={20} strokeWidth={1.6} aria-hidden="true" />
        <span>恢复默认</span>
      </button>
      <button type="button" className="appbar-button appbar-done" onClick={onDone} aria-label="完成编辑">
        <Check size={20} strokeWidth={1.6} aria-hidden="true" />
        <span>完成</span>
      </button>
    </div>
  );
}
