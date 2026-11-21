'use client';

import { Check, Expand, RotateCcw } from 'lucide-react';
import { isSameSpan, type MetroSizeOption, type TileSpan } from './types';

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
  const resizable = options.length > 1;
  return (
    <div className="start-appbar" role="toolbar" aria-label="编辑开始屏幕">
      {resizable && (
        <div className="appbar-menu">
          <button type="button" className="appbar-button" onClick={onTogglePicker} aria-expanded={pickerOpen} aria-label="调整磁贴大小">
            <Expand size={20} strokeWidth={1.6} aria-hidden="true" />
            <span>调整大小</span>
          </button>
          {pickerOpen && (
            <div className="size-picker" role="menu" aria-label="磁贴大小">
              {options.map((option) => (
                <button key={option.id} type="button" role="menuitemradio"
                  aria-checked={activeSpan ? isSameSpan(activeSpan, option.span) : false}
                  className="size-option" onClick={() => onSize(option.span)}>
                  <span className={`size-glyph size-${option.id}`} aria-hidden="true" />
                  <span className="size-label">{option.label}</span>
                </button>
              ))}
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
