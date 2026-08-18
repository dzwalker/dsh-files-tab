/**
 * 文件工具条：左侧模式切换 button group（多模式文件才显示），右侧保存 + 状态。
 * 配色对齐 DSH：段组容器用 toolbar 半透明底，选中段用 layer-1 抬起（柔和，非黑底），
 * 未选中段字用 label-primary 保证对比；保存是唯一的 primary 强调按钮。
 */

import { useState, type CSSProperties } from 'react'
import type { FilesKey } from './locales.ts'
import type { EditorMode } from './store.ts'

export interface ToolbarProps {
  modes: readonly EditorMode[]
  mode: EditorMode
  onModeChange: (mode: EditorMode) => void
  dirty: boolean
  canSave: boolean
  status: string
  onSave: () => void
  externallyChanged: boolean
  conflict: boolean
  onReload: () => void
  t: (key: FilesKey, params?: Record<string, unknown>) => string
}

const styles: Record<string, CSSProperties> = {
  bar: { display: 'flex', gap: 10, alignItems: 'center' },
  group: {
    display: 'inline-flex', borderRadius: 14, overflow: 'hidden', padding: 2,
    background: 'var(--dsw-alias-interactive-bg-hover)',
  },
  segBase: {
    padding: '4px 14px', cursor: 'pointer', fontSize: 12, border: 'none', borderRadius: 12,
    background: 'transparent', color: 'var(--dsw-alias-label-primary)', lineHeight: '18px',
    transition: 'background 0.12s',
  },
  segActive: {
    background: 'var(--dsw-alias-interactive-bg-active)', fontWeight: 600,
  },
  spacer: { flex: 1 },
  saveBtn: {
    padding: '0 16px', height: 30, borderRadius: 15, border: 'none', cursor: 'pointer',
    background: 'var(--dsw-alias-button-primary-fill)',
    color: 'var(--dsw-alias-label-primary-foreground)', fontSize: 13, fontWeight: 600,
    transition: 'background 0.12s',
  },
  saveBtnHover: { background: 'var(--dsw-alias-button-primary-hover)' },
  saveBtnDisabled: { opacity: 0.4, cursor: 'not-allowed' },
  status: { fontSize: 12, color: 'var(--dsw-alias-label-tertiary)' },
  stalePill: {
    display: 'inline-flex', alignItems: 'center', gap: 8, height: 30, padding: '0 6px 0 12px',
    borderRadius: 15, fontSize: 12, lineHeight: '30px',
    color: 'var(--dsw-alias-state-warn-primary)',
    background: 'color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, transparent)',
    borderWidth: 1, borderStyle: 'solid',
    borderColor: 'color-mix(in srgb, var(--dsw-alias-state-warn-primary) 45%, transparent)',
  },
  staleIcon: { fontSize: 13, lineHeight: '30px' },
  staleReload: {
    border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600, height: 24, padding: '0 12px',
    borderRadius: 12, color: 'var(--dsw-alias-label-primary-foreground)',
    background: 'var(--dsw-alias-state-warn-primary)', transition: 'opacity 0.12s',
  },
}

export function Toolbar({ modes, mode, onModeChange, dirty, canSave, status, onSave, externallyChanged, conflict, onReload, t }: ToolbarProps) {
  const [saveHover, setSaveHover] = useState(false)
  const [reloadHover, setReloadHover] = useState(false)
  const modeLabel = (m: EditorMode) =>
    m === 'read' ? t('mode.read') : m === 'preview' ? t('mode.preview') : t('mode.edit')

  return (
    <div style={styles.bar}>
      {modes.length > 1 && (
        <div style={styles.group} role="group" aria-label={t('tab')}>
          {modes.map((m) => {
            const active = m === mode
            return (
              <button
                key={m}
                type="button"
                onClick={() => onModeChange(m)}
                style={{
                  ...styles.segBase,
                  ...(active ? styles.segActive : {}),
                }}
              >
                {modeLabel(m)}
              </button>
            )
          })}
        </div>
      )}

      {externallyChanged && (
        <div style={styles.stalePill} role="status">
          <span style={styles.staleIcon} aria-hidden="true">⟳</span>
          <span>{conflict ? t('stale.conflict') : t('stale.hint')}</span>
          <button
            type="button"
            onClick={onReload}
            onMouseEnter={() => setReloadHover(true)}
            onMouseLeave={() => setReloadHover(false)}
            style={{ ...styles.staleReload, ...(reloadHover ? { opacity: 0.85 } : {}) }}
          >
            {t('stale.reload')}
          </button>
        </div>
      )}

      <span style={styles.spacer} />

      <span style={styles.status}>{status || (dirty ? t('dirty') : t('saved'))}</span>
      <button
        type="button"
        onClick={onSave}
        disabled={!canSave}
        onMouseEnter={() => setSaveHover(true)}
        onMouseLeave={() => setSaveHover(false)}
        style={{
          ...styles.saveBtn,
          ...(canSave && saveHover ? styles.saveBtnHover : {}),
          ...(canSave ? {} : styles.saveBtnDisabled),
        }}
      >
        {t('save')}
      </button>
    </div>
  )
}
