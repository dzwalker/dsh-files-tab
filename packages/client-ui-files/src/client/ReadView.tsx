/**
 * 阅读模式视图：左侧可收起 TOC + 右侧 MarkdownText 渲染（移植自 md-viewer 的
 * DocumentsView 正文区，去掉 chips/openBar——那些由 FilesView 的 chips + toolbar 负责）。
 */

import { useRef, useState, type CSSProperties } from 'react'
import { MarkdownText } from '@deepseek-ai/dsh-client-ui-primitives'
import type { FilesKey } from './locales.ts'
import { buildTocTree, extractHeadings, type TocItem } from './toc.ts'

export interface ReadViewProps {
  content: string
  t: (key: FilesKey, params?: Record<string, unknown>) => string
}

function findHeadingByText(root: HTMLElement, text: string, level: number): HTMLElement | null {
  const normalized = text.trim()
  const tags = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6']
  const candidates = root.querySelectorAll(tags[level - 1] ?? 'h1')
  for (const el of Array.from(candidates)) {
    if ((el.textContent ?? '').trim() === normalized) return el as HTMLElement
  }
  for (const el of Array.from(root.querySelectorAll('h1,h2,h3,h4,h5,h6'))) {
    if ((el.textContent ?? '').trim().includes(normalized)) return el as HTMLElement
  }
  return null
}

function TocNode({ item, onJump }: { item: TocItem; onJump: (item: TocItem) => void }) {
  return (
    <li style={styles.tocItem}>
      <a
        href="#"
        style={{ ...styles.tocLink, paddingLeft: 8 + (item.level - 1) * 14 }}
        onClick={(e) => {
          e.preventDefault()
          onJump(item)
        }}
        title={item.text}
      >
        {item.text}
      </a>
      {item.children.length > 0 && (
        <ul style={styles.tocList}>
          {item.children.map((c) => (
            <TocNode key={c.text + c.level} item={c} onJump={onJump} />
          ))}
        </ul>
      )}
    </li>
  )
}

export function ReadView({ content, t }: ReadViewProps) {
  const [tocOpen, setTocOpen] = useState(true)
  const contentRef = useRef<HTMLDivElement | null>(null)
  const toc = content ? buildTocTree(extractHeadings(content)) : []

  const jump = (item: TocItem) => {
    const el = contentRef.current
    if (!el) return
    findHeadingByText(el, item.text, item.level)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div style={styles.body}>
      {tocOpen && toc.length > 0 && (
        <aside style={styles.toc}>
          <div style={styles.tocHeader}>
            <span>{t('toc')}</span>
            <button onClick={() => setTocOpen(false)} style={styles.tocCollapse} title={t('tocCollapse')} aria-label={t('tocCollapse')}>
              ‹
            </button>
          </div>
          <ul style={styles.tocList}>
            {toc.map((item) => (
              <TocNode key={item.text + item.level} item={item} onJump={jump} />
            ))}
          </ul>
        </aside>
      )}

      {!tocOpen && toc.length > 0 && (
        <button onClick={() => setTocOpen(true)} style={styles.tocExpand} title={t('tocExpand')} aria-label={t('tocExpand')}>
          ☰
        </button>
      )}

      <div ref={contentRef} style={styles.content}>
        <MarkdownText text={content} />
      </div>
    </div>
  )
}

const styles: Record<string, CSSProperties> = {
  body: {
    display: 'flex',
    position: 'absolute',
    inset: 0,
    minHeight: 0,
    alignItems: 'stretch',
    overflow: 'hidden',
  },
  toc: {
    width: 220,
    flex: 'none',
    minHeight: 0,
    alignSelf: 'stretch',
    borderRight: '1px solid var(--dsw-alias-border-l2)',
    overflowY: 'auto',
    padding: '8px 6px 12px',
  },
  tocHeader: {
    position: 'sticky',
    top: 0,
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '2px 8px 8px',
    fontSize: 12,
    fontWeight: 600,
    color: 'var(--dsw-alias-label-secondary)',
    background: 'var(--dsw-alias-bg-layer-1)',
    zIndex: 1,
  },
  tocCollapse: {
    border: 'none',
    background: 'transparent',
    cursor: 'pointer',
    color: 'var(--dsw-alias-label-secondary)',
    fontSize: 16,
    lineHeight: 1,
  },
  tocExpand: {
    position: 'absolute',
    top: 8,
    left: 8,
    zIndex: 20,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 30,
    height: 30,
    padding: 0,
    borderRadius: 8,
    border: '1px solid var(--dsw-alias-border-l2)',
    background: 'var(--dsw-alias-button-elevated-fill, var(--dsw-alias-bg-layer-2))',
    cursor: 'pointer',
    color: 'var(--dsw-alias-label-secondary)',
    fontSize: 14,
    lineHeight: 1,
    boxShadow: '0 2px 10px var(--dsw-alias-bg-mask-1, rgba(0,0,0,0.22))',
  },
  tocList: { listStyle: 'none', margin: 0, padding: 0 },
  tocItem: { margin: 0 },
  tocLink: {
    display: 'block',
    padding: '4px 8px',
    borderRadius: 6,
    color: 'var(--dsw-alias-label-secondary)',
    textDecoration: 'none',
    fontSize: 13,
    lineHeight: '18px',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  content: { flex: 1, minWidth: 0, minHeight: 0, alignSelf: 'stretch', overflowY: 'auto', padding: '16px 20px' },
}
