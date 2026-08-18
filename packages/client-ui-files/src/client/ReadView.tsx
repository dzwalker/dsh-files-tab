/**
 * 阅读模式视图：左侧可收起 TOC + 右侧正文。
 *
 * 正文渲染：MarkdownText 只支持 http/https 图片，相对路径图片（如
 * `images/x/y.png`）会被降级为 alt 文本。因此这里把「独立成行的相对路径图片」
 * 切成单独 segment，用 host 的 readBytes（loadImage）拉字节 → blob URL 内联渲染；
 * 其余文本仍交给 MarkdownText。图片路径相对 md 文件所在目录解析。
 */

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { MarkdownText } from '@deepseek-ai/dsh-client-ui-primitives'
import type { FilesKey } from './locales.ts'
import { buildTocTree, extractHeadings, tocMaxDepth, type TocItem } from './toc.ts'

export interface ReadViewProps {
  content: string
  /** 当前 md 文件路径（用于把相对图片路径解析为可读路径）。 */
  docPath: string
  /** 读图片字节：入参为已解析好的文件路径，返回 base64 + mime。 */
  loadImage: (path: string) => Promise<{ base64: string; mime: string }>
  t: (key: FilesKey, params?: Record<string, unknown>) => string
}

/** md 正文切片：md 文本块，或需内联加载的（相对路径）图片。 */
type Segment =
  | { kind: 'md'; text: string }
  | { kind: 'img'; alt: string; src: string }

/** 该图片 src 是否需要走 loadImage（相对/本地路径）；http(s)/data 交给 MarkdownText。 */
function isLocalImageSrc(src: string): boolean {
  return !/^(https?:|data:)/i.test(src.trim())
}

/** 把 md 源码切成 md/img 段：只抽「独立成行的本地图片」，跳过围栏代码块。 */
function segmentContent(md: string): Segment[] {
  const segments: Segment[] = []
  let buf: string[] = []
  let inFence = false
  let fenceChar = ''
  const flush = () => {
    if (buf.length > 0) {
      segments.push({ kind: 'md', text: buf.join('\n') })
      buf = []
    }
  }
  for (const line of md.split('\n')) {
    const fence = /^ {0,3}(`{3,}|~{3,})/.exec(line)
    if (fence) {
      const ch = fence[1]![0]!
      if (!inFence) { inFence = true; fenceChar = ch }
      else if (fenceChar === ch) { inFence = false; fenceChar = '' }
      buf.push(line)
      continue
    }
    // 独立成行的图片：`![alt](src)` 或 `![alt](src "title")`，前后仅空白。
    const m = inFence ? null : /^\s*!\[([^\]]*)\]\(\s*<?([^)\s"']+)>?(?:\s+["'][^"']*["'])?\s*\)\s*$/.exec(line)
    if (m && isLocalImageSrc(m[2]!)) {
      flush()
      segments.push({ kind: 'img', alt: m[1]!.trim(), src: m[2]!.trim() })
      continue
    }
    buf.push(line)
  }
  flush()
  return segments
}

/** 解析相对 md 文件目录的图片路径（处理 ./ 与 ../；绝对路径原样返回）。 */
function resolveImagePath(docPath: string, src: string): string {
  if (src.startsWith('/')) return src
  const dir = docPath.replace(/\\/g, '/').replace(/\/[^/]*$/, '')
  const parts = (dir ? dir.split('/') : []).concat(src.split('/'))
  const out: string[] = []
  for (const p of parts) {
    if (p === '' || p === '.') continue
    if (p === '..') { if (out.length && out[out.length - 1] !== '..') out.pop(); else out.push(p) }
    else out.push(p)
  }
  return out.join('/')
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

/** 内联图片：拉字节 → blob URL；随 src 变化重载，卸载时回收。 */
function MdImage({
  docPath,
  alt,
  src,
  loadImage,
  t,
}: {
  docPath: string
  alt: string
  src: string
  loadImage: (path: string) => Promise<{ base64: string; mime: string }>
  t: (key: FilesKey, params?: Record<string, unknown>) => string
}) {
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    let objectUrl: string | null = null
    setUrl(null)
    setFailed(false)
    const target = resolveImagePath(docPath, src)
    loadImage(target)
      .then(({ base64, mime }) => {
        if (cancelled) return
        const binary = atob(base64)
        const bytes = new Uint8Array(binary.length)
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
        objectUrl = URL.createObjectURL(new Blob([bytes], { type: mime }))
        setUrl(objectUrl)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [docPath, src, loadImage])

  if (failed) {
    return <span style={styles.imgFailed} title={src}>{t('imageFailed', { alt: alt || src })}</span>
  }
  if (url === null) {
    return <span style={styles.imgLoading} title={src}>{t('imageLoading')}</span>
  }
  return <img src={url} alt={alt} title={alt || undefined} style={styles.img} loading="lazy" decoding="async" />
}

/** 折叠指示三角：展开时朝下，折叠时朝右（一个 chevron SVG 旋转）。 */
function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      width={14}
      height={14}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      style={{ transform: open ? 'rotate(90deg)' : 'none', transition: 'transform 0.12s ease' }}
    >
      <path
        d="M6 4l4 4-4 4"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function TocNode({
  item,
  id,
  depth,
  collapsed,
  onToggle,
  onJump,
  t,
}: {
  item: TocItem
  id: string
  depth: number
  collapsed: Set<string>
  onToggle: (id: string) => void
  onJump: (item: TocItem) => void
  t: (key: FilesKey, params?: Record<string, unknown>) => string
}) {
  const hasChildren = item.children.length > 0
  const isCollapsed = collapsed.has(id)
  return (
    <li style={styles.tocItem}>
      <div style={styles.tocRow}>
        {hasChildren ? (
          <button
            type="button"
            onClick={() => onToggle(id)}
            style={styles.tocToggle}
            title={isCollapsed ? t('tocNodeExpand') : t('tocNodeCollapse')}
            aria-label={isCollapsed ? t('tocNodeExpand') : t('tocNodeCollapse')}
            aria-expanded={!isCollapsed}
          >
            <Chevron open={!isCollapsed} />
          </button>
        ) : (
          <span style={styles.tocToggleSpacer} />
        )}
        <a
          href="#"
          style={{ ...styles.tocLink, paddingLeft: 2 + (depth - 1) * 12 }}
          onClick={(e) => {
            e.preventDefault()
            onJump(item)
          }}
          title={item.text}
        >
          {item.text}
        </a>
      </div>
      {hasChildren && !isCollapsed && (
        <ul style={styles.tocList}>
          {item.children.map((c, i) => (
            <TocNode
              key={`${id}.${i}`}
              item={c}
              id={`${id}.${i}`}
              depth={depth + 1}
              collapsed={collapsed}
              onToggle={onToggle}
              onJump={onJump}
              t={t}
            />
          ))}
        </ul>
      )}
    </li>
  )
}

/** 收集所有「有子节点、且其所在层级 >= minLevel」的节点 id（用于折叠到某一级）。 */
function collectCollapsibleIds(items: TocItem[], minDepth: number, prefix = '', depth = 1, acc: Set<string> = new Set()): Set<string> {
  items.forEach((item, i) => {
    const id = prefix === '' ? String(i) : `${prefix}.${i}`
    if (item.children.length > 0) {
      if (depth >= minDepth) acc.add(id)
      collectCollapsibleIds(item.children, minDepth, id, depth + 1, acc)
    }
  })
  return acc
}

export function ReadView({ content, docPath, loadImage, t }: ReadViewProps) {
  const [tocOpen, setTocOpen] = useState(true)
  const contentRef = useRef<HTMLDivElement | null>(null)
  const toc = useMemo(() => (content ? buildTocTree(extractHeadings(content)) : []), [content])
  const segments = content ? segmentContent(content) : []
  const maxDepth = useMemo(() => tocMaxDepth(toc), [toc])

  // 被折叠的节点 id 集合（id = 索引路径，如 "0.1.2"）。
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  // 当前生效的层级预设（1/2/3 表示"展开到该级"；null=手动/全展开）。
  const [levelPreset, setLevelPreset] = useState<number | null>(null)

  // 切换文档：重置为全展开。
  useEffect(() => {
    setCollapsed(new Set())
    setLevelPreset(null)
  }, [docPath])

  const toggleNode = (id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
    setLevelPreset(null) // 手动操作后不再高亮层级预设。
  }

  // 展开到第 n 级：折叠所有 depth>=n 且有子节点的节点。
  const applyLevel = (n: number) => {
    setCollapsed(collectCollapsibleIds(toc, n))
    setLevelPreset(n)
  }

  // 全部展开。
  const expandAll = () => {
    setCollapsed(new Set())
    setLevelPreset(null)
  }

  const jump = (item: TocItem) => {
    const el = contentRef.current
    if (!el) return
    // 直接跳到对应位置，不做滚动动画。
    findHeadingByText(el, item.text, item.level)?.scrollIntoView({ behavior: 'auto', block: 'start' })
  }

  // 层级按钮：1..3 中不超过 maxDepth 的，加末尾 'a'（全部展开）。
  const levelButtons = [1, 2, 3].filter((n) => n <= maxDepth)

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
          {maxDepth > 1 && (
            <div style={styles.tocLevels} role="group" aria-label={t('tocLevelGroup')}>
              {levelButtons.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => applyLevel(n)}
                  style={{ ...styles.tocLevelBtn, ...(levelPreset === n ? styles.tocLevelBtnActive : {}) }}
                  title={t('tocLevelTo', { n })}
                  aria-pressed={levelPreset === n}
                >
                  {n}
                </button>
              ))}
              <button
                type="button"
                onClick={expandAll}
                style={{ ...styles.tocLevelBtn, ...(levelPreset === null ? styles.tocLevelBtnActive : {}) }}
                title={t('tocLevelAll')}
                aria-pressed={levelPreset === null}
              >
                a
              </button>
            </div>
          )}
          <ul style={styles.tocList}>
            {toc.map((item, i) => (
              <TocNode
                key={String(i)}
                item={item}
                id={String(i)}
                depth={1}
                collapsed={collapsed}
                onToggle={toggleNode}
                onJump={jump}
                t={t}
              />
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
        {segments.map((seg, i) =>
          seg.kind === 'img' ? (
            <MdImage
              key={`img-${i}-${seg.src}`}
              docPath={docPath}
              alt={seg.alt}
              src={seg.src}
              loadImage={loadImage}
              t={t}
            />
          ) : (
            <MarkdownText key={`md-${i}`} text={seg.text} />
          ),
        )}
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
  tocRow: { display: 'flex', alignItems: 'center', gap: 2 },
  tocToggle: {
    flex: 'none',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 20,
    height: 22,
    padding: 0,
    border: 'none',
    background: 'transparent',
    cursor: 'pointer',
    color: 'var(--dsw-alias-label-secondary)',
    lineHeight: 0,
  },
  tocToggleSpacer: { flex: 'none', width: 20, height: 22 },
  tocLevels: {
    position: 'sticky',
    top: 26,
    display: 'flex',
    gap: 4,
    padding: '0 8px 8px',
    background: 'var(--dsw-alias-bg-layer-1)',
    zIndex: 1,
  },
  tocLevelBtn: {
    flex: 'none',
    minWidth: 22,
    height: 22,
    padding: '0 6px',
    borderRadius: 6,
    // 用长写避免 border/borderColor 简写混用导致切换时残留黑边（同 chip 坑）。
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'var(--dsw-alias-border-l2)',
    background: 'transparent',
    cursor: 'pointer',
    color: 'var(--dsw-alias-label-secondary)',
    fontSize: 12,
    lineHeight: '20px',
  },
  tocLevelBtnActive: {
    background: 'var(--dsw-alias-bg-module-platform)',
    borderColor: 'var(--dsw-static-neutral-bluish-400)',
    color: 'var(--dsw-alias-label-primary)',
    fontWeight: 600,
  },
  tocLink: {
    flex: 1,
    minWidth: 0,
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
  img: {
    display: 'block',
    maxWidth: '100%',
    height: 'auto',
    margin: '12px auto',
    borderRadius: 8,
    border: '1px solid var(--dsw-alias-border-l1)',
    background: 'var(--dsw-alias-bg-layer-2)',
  },
  imgLoading: {
    display: 'block',
    margin: '12px 0',
    padding: '12px 14px',
    borderRadius: 8,
    fontSize: 12,
    color: 'var(--dsw-alias-label-tertiary)',
    background: 'var(--dsw-alias-bg-layer-2)',
    border: '1px dashed var(--dsw-alias-border-l2)',
  },
  imgFailed: {
    display: 'block',
    margin: '12px 0',
    padding: '12px 14px',
    borderRadius: 8,
    fontSize: 12,
    color: 'var(--dsw-alias-state-error-primary)',
    background: 'var(--dsw-alias-bg-layer-2)',
    border: '1px dashed var(--dsw-alias-state-error-primary)',
  },
}
