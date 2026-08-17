/**
 * 「打开文件」弹窗：居中浮层（无遮罩，dsh 主题 token）。
 * - 顶部输入框：既是路径快速输入（回车直接打开），也是文件名搜索筛选；
 * - 主区：无筛选 → 工作区目录树（懒加载 listDir）；有筛选 → 扁平搜索结果；
 * - 底部：打开 / 取消。
 */

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import type { FileBrowser } from './index.ts'
import type { FilesKey } from './locales.ts'

export interface OpenFileDialogProps {
  browser: FileBrowser
  t: (key: FilesKey, params?: Record<string, unknown>) => string
  onOpen: (path: string) => void
  onClose: () => void
}

interface DirEntry {
  name: string
  type: 'file' | 'directory'
  relPath: string
}

const SEARCH_DEBOUNCE = 200

export function OpenFileDialog({ browser, t, onOpen, onClose }: OpenFileDialogProps) {
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string>('')
  // 目录树：relPath -> 子项（undefined=未加载，[]=空/加载中）
  const [children, setChildren] = useState<Record<string, DirEntry[]>>({})
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [searchResults, setSearchResults] = useState<string[]>([])
  const [truncated, setTruncated] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const trimmed = query.trim()
  const searching = trimmed.length > 0

  // 根目录首次加载。
  useEffect(() => {
    loadDir('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 搜索（防抖）。
  useEffect(() => {
    if (!searching) {
      setSearchResults([])
      setTruncated(false)
      return
    }
    let live = true
    setLoading(true)
    const t = setTimeout(() => {
      browser.searchFiles(trimmed).then((r) => {
        if (!live) return
        setSearchResults(r.files)
        setTruncated(r.truncated)
        setLoading(false)
      }).catch((e) => {
        if (!live) return
        setError(e instanceof Error ? e.message : String(e))
        setLoading(false)
      })
    }, SEARCH_DEBOUNCE)
    return () => { live = false; clearTimeout(t) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trimmed])

  function loadDir(dir: string) {
    browser.listDir(dir).then((entries) => {
      setChildren((prev) => ({ ...prev, [dir]: entries }))
    }).catch((e) => setError(e instanceof Error ? e.message : String(e)))
  }

  function toggleDir(relPath: string) {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(relPath)) next.delete(relPath)
      else {
        next.add(relPath)
        if (children[relPath] === undefined) loadDir(relPath)
      }
      return next
    })
  }

  function confirmOpen(path?: string) {
    const p = (path ?? selected ?? trimmed).trim()
    if (!p) return
    onOpen(p)
    onClose()
  }

  // 递归渲染树节点。
  function renderTree(dir: string, depth: number): ReactNode {
    const entries = children[dir]
    if (entries === undefined) return <div style={{ ...styles.treeLoading, paddingLeft: 12 + depth * 16 }}>{t('dialog.loading')}</div>
    return entries.map((e) => {
      const isDir = e.type === 'directory'
      const isOpen = expanded.has(e.relPath)
      const isSel = selected === e.relPath
      return (
        <div key={e.relPath}>
          <div
            style={{ ...styles.row, paddingLeft: 8 + depth * 16, ...(isSel ? styles.rowSel : {}) }}
            onClick={() => (isDir ? toggleDir(e.relPath) : setSelected(e.relPath))}
            onDoubleClick={() => !isDir && confirmOpen(e.relPath)}
            title={e.relPath}
          >
            <span style={styles.icon}>{isDir ? (isOpen ? '▾' : '▸') : '·'}</span>
            <span style={styles.rowName}>{e.name}</span>
          </div>
          {isDir && isOpen && renderTree(e.relPath, depth + 1)}
        </div>
      )
    })
  }

  return (
    <div style={styles.overlay}>
      <div style={styles.panel} role="dialog" aria-label={t('dialog.aria')}>
        <input
          autoFocus
          value={query}
          onChange={(e) => { setQuery(e.target.value); setError('') }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') confirmOpen()
            if (e.key === 'Escape') onClose()
          }}
          placeholder={t('dialog.placeholder')}
          style={styles.input}
        />

        <div style={styles.list}>
          {error && <div style={styles.error}>⚠ {error}</div>}
          {searching ? (
            loading ? (
              <div style={styles.treeLoading}>{t('dialog.searching')}</div>
            ) : searchResults.length === 0 ? (
              <div style={styles.treeLoading}>{t('dialog.noMatch')}</div>
            ) : (
              <>
                {searchResults.map((f) => {
                  const isSel = selected === f
                  const slash = f.lastIndexOf('/')
                  const name = slash >= 0 ? f.slice(slash + 1) : f
                  const dir = slash >= 0 ? f.slice(0, slash) : ''
                  return (
                    <div
                      key={f}
                      style={{ ...styles.row, ...(isSel ? styles.rowSel : {}) }}
                      onClick={() => setSelected(f)}
                      onDoubleClick={() => confirmOpen(f)}
                      title={f}
                    >
                      <span style={styles.rowName}>{name}</span>
                      {dir && <span style={styles.rowDir}>{dir}</span>}
                    </div>
                  )
                })}
                {truncated && <div style={styles.treeLoading}>{t('dialog.truncated')}</div>}
              </>
            )
          ) : (
            renderTree('', 0)
          )}
        </div>

        <div style={styles.footer}>
          <span style={styles.selInfo}>{selected || trimmed || t('dialog.none')}</span>
          <span style={{ flex: 1 }} />
          <button type="button" style={styles.btnGhost} onClick={onClose}>{t('dialog.cancel')}</button>
          <button
            type="button"
            style={{ ...styles.btnPrimary, ...((selected || trimmed) ? {} : styles.btnDisabled) }}
            onClick={() => confirmOpen()}
            disabled={!selected && !trimmed}
          >
            {t('dialog.open')}
          </button>
        </div>
      </div>
    </div>
  )
}

const styles: Record<string, CSSProperties> = {
  overlay: {
    position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
    pointerEvents: 'none', zIndex: 50,
  },
  panel: {
    pointerEvents: 'auto', width: 720, maxWidth: '92%', height: 520, maxHeight: '88%',
    display: 'flex', flexDirection: 'column', gap: 10, padding: 14,
    background: 'var(--dsw-alias-bg-layer-2, #1e293b)',
    border: '1px solid var(--dsw-alias-border-l1, #475569)',
    borderRadius: 12, boxShadow: '0 12px 40px rgba(0,0,0,0.5)',
    color: 'var(--dsw-alias-label-primary, #e2e8f0)',
  },
  input: {
    width: '100%', boxSizing: 'border-box', padding: '9px 12px', borderRadius: 8,
    border: '1px solid var(--dsw-alias-border-l1, #475569)',
    background: 'var(--dsw-alias-bg-layer-1, #0f172a)',
    color: 'var(--dsw-alias-label-primary, #e2e8f0)', fontSize: 13, outline: 'none',
  },
  list: {
    flex: 1, minHeight: 0, overflowY: 'auto', borderRadius: 8,
    border: '1px solid var(--dsw-alias-border-l2, #334155)',
    background: 'var(--dsw-alias-bg-layer-1, #0f172a)', padding: 4,
  },
  row: {
    display: 'flex', alignItems: 'center', gap: 8, padding: '5px 8px', borderRadius: 6,
    cursor: 'pointer', fontSize: 13, userSelect: 'none', whiteSpace: 'nowrap',
  },
  rowSel: { background: 'var(--dsw-alias-interactive-bg-active)', color: 'var(--dsw-alias-label-primary)' },
  icon: { width: 14, textAlign: 'center', opacity: 0.7, flex: 'none' },
  rowName: { overflow: 'hidden', textOverflow: 'ellipsis' },
  rowDir: { marginLeft: 8, fontSize: 11, opacity: 0.5, overflow: 'hidden', textOverflow: 'ellipsis' },
  treeLoading: { padding: '8px 10px', fontSize: 12, opacity: 0.55 },
  error: { padding: '6px 10px', fontSize: 12, color: 'var(--dsw-alias-label-error)' },
  footer: { display: 'flex', alignItems: 'center', gap: 8 },
  selInfo: { fontSize: 12, opacity: 0.6, overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 380, whiteSpace: 'nowrap' },
  btnGhost: {
    padding: '0 16px', height: 32, borderRadius: 16, cursor: 'pointer', fontSize: 13,
    background: 'transparent', color: 'var(--dsw-alias-label-primary)',
    border: '1px solid var(--dsw-alias-border-l2)',
  },
  btnPrimary: {
    padding: '0 16px', height: 32, borderRadius: 16, border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 600,
    background: 'var(--dsw-alias-button-primary-fill)', color: 'var(--dsw-alias-label-primary-foreground)',
  },
  btnDisabled: { opacity: 0.4, cursor: 'not-allowed' },
}
