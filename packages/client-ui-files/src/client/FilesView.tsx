/**
 * 「文件」视图：会话顶部的文件 tab 内容。
 *
 * 布局（自上而下）：chips 栏（已打开文件 + 末尾「打开…」）；Toolbar（左=模式切换，
 * 右=保存+状态）；下方按 mode 分发：read → ReadView，edit → MonacoEditor。
 * 「打开文件」弹窗（OpenFileDialog）作为浮层覆盖在本视图内。
 */

import { useEffect, useState, useSyncExternalStore, type CSSProperties } from 'react'
import type { FileBrowser, ReadImage } from './index.ts'
import type { FilesKey } from './locales.ts'
import { MonacoEditor } from './MonacoEditor.tsx'
import { OpenFileDialog } from './OpenFileDialog.tsx'
import { PreviewView } from './PreviewView.tsx'
import { ReadView } from './ReadView.tsx'
import { Toolbar } from './Toolbar.tsx'
import { modesForPath, type EditorMode, type EditorStore } from './store.ts'

export type T = (key: FilesKey, params?: Record<string, unknown>) => string

/** 轮询当前激活文档外部变更的周期（ms）。 */
const POLL_INTERVAL = 5000

export interface FilesViewProps {
  store: EditorStore
  fileBrowser: (sessionId: string) => FileBrowser
  readImage: ReadImage
  t: T
  // 标准 slot 注入的会话快照选择器，取当前 sessionId 供保存 Remote 的 agent lookup 用。
  useSession: <S>(selector: (snapshot: { sessionId: string }) => S) => S
}

const styles: Record<string, CSSProperties> = {
  root: { position: 'relative', display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, overflow: 'hidden', boxSizing: 'border-box', gap: 10, padding: 14 },
  chips: { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', minHeight: 30 },
  chip: {
    display: 'inline-flex', alignItems: 'center', gap: 7, padding: '4px 10px',
    borderRadius: 8, cursor: 'pointer', fontSize: 13, userSelect: 'none', outline: 'none',
    background: 'transparent', color: 'var(--dsw-alias-label-primary)',
    borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--dsw-alias-border-l2)',
  },
  chipActive: {
    background: 'var(--dsw-alias-bg-module-platform)',
    borderColor: 'var(--dsw-static-neutral-bluish-400)',
  },
  chipClose: { border: 'none', background: 'transparent', color: 'inherit', cursor: 'pointer', padding: 0, fontSize: 15, opacity: 0.6 },
  openChip: {
    display: 'inline-flex', alignItems: 'center', padding: '4px 12px', borderRadius: 8,
    cursor: 'pointer', fontSize: 13, userSelect: 'none', background: 'transparent',
    color: 'var(--dsw-alias-label-tertiary)',
    border: '1px dashed var(--dsw-alias-border-l2)',
  },
  openBtn: {
    padding: '0 18px', height: 34, borderRadius: 17, cursor: 'pointer',
    background: 'transparent', color: 'var(--dsw-alias-label-primary)',
    border: '1px solid var(--dsw-alias-border-l2)', fontSize: 13, fontWeight: 500,
  },
  empty: { flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, color: 'var(--dsw-alias-label-secondary)' },
  editor: {
    flex: 1, minHeight: 0, width: '100%', boxSizing: 'border-box', position: 'relative',
    borderRadius: 10, border: '1px solid var(--dsw-alias-border-l2)', overflow: 'hidden',
    background: 'var(--dsw-alias-bg-layer-1)',
  },
}

export function FilesView({ store, fileBrowser, readImage, t, useSession }: FilesViewProps) {
  const sessionId = useSession((s) => s.sessionId)
  const state = useSyncExternalStore(store.subscribe, () => store.getState(sessionId))
  const [status, setStatus] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)

  const active = state.docs.find((d) => d.path === state.activePath)

  function save() {
    if (!active) return
    setStatus(t('saving'))
    store.save(sessionId, active.path).then(() => {
      setStatus(t('savedAt', { path: active.path }))
    }).catch((err) => {
      setStatus(t('saveFailed', { msg: err instanceof Error ? err.message : String(err) }))
    })
  }

  function reload() {
    if (!active) return
    store.reload(sessionId, active.path).then(() => {
      setStatus(t('stale.reloaded'))
    })
  }

  // 周期性轮询当前激活文档；页面隐藏时暂停，避免后台空转。
  useEffect(() => {
    if (!state.activePath) return
    const path = state.activePath
    // 激活切换时立即检查一次。
    void store.checkStale(sessionId, path)
    const id = window.setInterval(() => {
      if (document.hidden) return
      void store.checkStale(sessionId, path)
    }, POLL_INTERVAL)
    return () => window.clearInterval(id)
  }, [sessionId, state.activePath, store])

  // 重新可见 / 聚焦时，对全部已打开文档各检查一次（用户主动时刻）。
  useEffect(() => {
    const checkAll = () => {
      if (document.hidden) return
      for (const d of store.getState(sessionId).docs) void store.checkStale(sessionId, d.path)
    }
    const onVisible = () => {
      if (!document.hidden) checkAll()
    }
    window.addEventListener('focus', checkAll)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('focus', checkAll)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [sessionId, store])

  const dialog = dialogOpen ? (
    <OpenFileDialog
      browser={fileBrowser(sessionId)}
      t={t}
      onOpen={(path) => store.open(sessionId, path)}
      onClose={() => setDialogOpen(false)}
    />
  ) : null

  if (state.docs.length === 0) {
    return (
      <div style={styles.root}>
        <div style={styles.empty}>
          <div style={{ fontSize: 28 }}>📄</div>
          <div>{t('emptyTitle')}</div>
          <div style={{ fontSize: 12, maxWidth: 420, textAlign: 'center', lineHeight: '20px' }}>
            {t('emptyHint')}
          </div>
          <button type="button" style={styles.openBtn} onClick={() => setDialogOpen(true)}>
            {t('openFile')}
          </button>
        </div>
        {dialog}
      </div>
    )
  }

  const modes = active ? modesForPath(active.path) : (['edit'] as readonly EditorMode[])

  return (
    <div style={styles.root}>
      <div style={styles.chips}>
        {state.docs.map((doc) => {
          const isActive = doc.path === state.activePath
          return (
            <span
              key={doc.path}
              onClick={() => store.activate(sessionId, doc.path)}
              title={doc.path}
              style={{ ...styles.chip, ...(isActive ? styles.chipActive : {}) }}
            >
              {doc.error ? '⚠ ' : ''}
              {doc.externallyChanged ? (
                <span aria-label={t('stale.badge')} title={t('stale.badge')} style={{ color: 'var(--dsw-alias-state-warn-primary)' }}>⟳ </span>
              ) : ''}
              {doc.dirty ? '● ' : ''}
              <span>{doc.basename}</span>
              <span
                role="button"
                aria-label={`${t('dialog.cancel')} ${doc.basename}`}
                onClick={(e) => {
                  e.stopPropagation()
                  store.close(sessionId, doc.path)
                }}
                style={styles.chipClose}
              >
                ×
              </span>
            </span>
          )
        })}
        <span role="button" style={styles.openChip} onClick={() => setDialogOpen(true)} title={t('dialog.browseTitle')}>
          {t('openMore')}
        </span>
      </div>

      {active && !active.error && (
        <Toolbar
          modes={modes}
          mode={active.mode}
          onModeChange={(m) => store.setMode(sessionId, active.path, m)}
          dirty={active.dirty}
          canSave={active.mode === 'edit'}
          status={status}
          onSave={save}
          externallyChanged={active.externallyChanged}
          conflict={active.dirty && active.externallyChanged}
          onReload={reload}
          t={t}
        />
      )}

      {!active || active.error ? (
        <div style={styles.empty}>
          {active?.error ? t('readFailed', { msg: active.error }) : t('pickPrompt')}
        </div>
      ) : active.mode === 'preview' ? (
        <div style={styles.editor}>
          {active.blobUrl ? (
            <PreviewView
              uri={active.blobUrl}
              fileName={active.basename}
              mime={active.mime}
              truncated={active.truncated}
              t={t}
            />
          ) : (
            <div style={styles.empty}>{t('preview.loading')}</div>
          )}
        </div>
      ) : active.mode === 'read' ? (
        <div style={styles.editor}>
          <ReadView
            content={active.content}
            docPath={active.path}
            loadImage={(src) => readImage(sessionId, src)}
            t={t}
          />
        </div>
      ) : (
        <MonacoEditor
          path={active.path}
          value={active.content}
          onChange={(next) => store.updateContent(sessionId, active.path, next)}
          onSave={save}
          style={styles.editor}
        />
      )}

      {dialog}
    </div>
  )
}
