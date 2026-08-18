/**
 * 已打开文件的会话级状态源（React external store 契约）。
 *
 * 状态按 sessionId 分桶，每桶 immutable 更新；EMPTY 常量稳定引用，配合
 * useSyncExternalStore 不会空转。
 * open 的 sessionId 用于键控（读走 direct Remote）；save 还要把 sessionId 作为
 * agentId 传给 host 的 agent lookup（解析会话真实沙箱）。
 *
 * 每个文件有 mode（read 阅读 / edit 编辑）。可用模式由扩展名决定：md 支持
 * ['read','edit'] 且默认 read；其它只支持 ['edit']。
 */

export type EditorMode = 'read' | 'edit' | 'preview'

export interface EditorDoc {
  path: string
  basename: string
  content: string
  dirty: boolean
  mode: EditorMode
  error?: string | undefined
  /** 文档类别：text=文本(读/编辑)；binary=二进制预览(图片/PDF/CSV…)。 */
  kind: 'text' | 'binary'
  /** binary 预览用的 blob object URL（打开时创建，关闭时 revoke）。 */
  blobUrl?: string | undefined
  /** binary 预览的 MIME（host 依扩展名推断）。 */
  mime?: string | undefined
  /** binary 内容是否被大小上限截断。 */
  truncated?: boolean | undefined
  /** 最近一次从磁盘读到 / 保存成功的基线内容（用于外部变更比对）。 */
  loadedContent: string
  /** 磁盘内容较基线已变更且尚未处理。 */
  externallyChanged: boolean
  /** 检测到外部变更时缓存的磁盘最新内容（供 reload 直接应用）。 */
  diskContent?: string | undefined
}

export interface EditorState {
  docs: EditorDoc[]
  activePath: string | null
}

export interface EditorStore {
  getState(sessionId: string): EditorState
  subscribe(listener: () => void): () => void
  open(sessionId: string, path: string): void
  close(sessionId: string, path: string): void
  activate(sessionId: string, path: string): void
  setMode(sessionId: string, path: string, mode: EditorMode): void
  updateContent(sessionId: string, path: string, content: string): void
  save(sessionId: string, path: string): Promise<void>
  /** 重新读磁盘比对基线，检测外部变更（失败静默）。 */
  checkStale(sessionId: string, path: string): Promise<void>
  /** 以磁盘最新内容覆盖当前文档（丢弃本地未保存改动）。 */
  reload(sessionId: string, path: string): Promise<void>
}

export function basenameOf(path: string): string {
  const normalized = path.replace(/\\/g, '/')
  const idx = normalized.lastIndexOf('/')
  return idx >= 0 ? normalized.slice(idx + 1) : normalized
}

/** 走统一预览器（@cyntler/react-doc-viewer）的二进制/富文件扩展名。 */
export const PREVIEW_EXTS = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp', 'tif', 'tiff',
  'pdf', 'csv',
  'mp4', 'webm', 'ogg', 'mov',
])

/** 该路径是否走二进制预览（而非文本读/编辑）。 */
export function isPreviewPath(path: string): boolean {
  const ext = path.split('.').pop()?.toLowerCase() ?? ''
  return PREVIEW_EXTS.has(ext)
}

/** 该文件支持的模式列表（第一个为默认）。 */
export function modesForPath(path: string): readonly EditorMode[] {
  const ext = path.split('.').pop()?.toLowerCase() ?? ''
  if (isPreviewPath(path)) return ['preview']
  if (ext === 'md' || ext === 'markdown') return ['read', 'edit']
  return ['edit']
}

const EMPTY: EditorState = { docs: [], activePath: null }

export function createEditorStore(
  readFile: (sessionId: string, path: string) => Promise<{ path: string; content: string }>,
  saveFile: (sessionId: string, path: string, content: string) => Promise<void>,
  readBytes?: (
    sessionId: string,
    path: string,
  ) => Promise<{ path: string; base64: string; mime: string; truncated: boolean }>,
): EditorStore {
  const states = new Map<string, EditorState>()
  const listeners = new Set<() => void>()

  const getState = (sessionId: string): EditorState => states.get(sessionId) ?? EMPTY
  const emit = () => {
    for (const fn of listeners) fn()
  }
  const setState = (sessionId: string, next: EditorState) => {
    states.set(sessionId, next)
    emit()
  }

  /** base64 → blob object URL（浏览器端，供 <img>/<embed>/DocViewer 直接引用）。 */
  function base64ToBlobUrl(base64: string, mime: string): string {
    const binary = atob(base64)
    const len = binary.length
    const bytes = new Uint8Array(len)
    for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i)
    return URL.createObjectURL(new Blob([bytes], { type: mime }))
  }

  /** 二进制文件打开：拉 readBytes → 建 blobUrl。 */
  function openBinary(sessionId: string, path: string) {
    const stub: EditorDoc = {
      path,
      basename: basenameOf(path),
      content: '',
      dirty: false,
      mode: 'preview',
      kind: 'binary',
      loadedContent: '',
      externallyChanged: false,
    }
    const s0 = getState(sessionId)
    setState(sessionId, { docs: [...s0.docs, stub], activePath: path })

    if (readBytes === undefined) {
      const cur = getState(sessionId)
      setState(sessionId, {
        ...cur,
        docs: cur.docs.map((d) =>
          d.path === path ? { ...d, error: 'binary preview unavailable (readBytes not mounted)' } : d,
        ),
      })
      return
    }

    readBytes(sessionId, path)
      .then((res) => {
        const url = base64ToBlobUrl(res.base64, res.mime)
        const cur = getState(sessionId)
        // 若文档在异步期间已被关闭，立即回收 blobUrl 防泄漏。
        if (!cur.docs.some((d) => d.path === path)) {
          URL.revokeObjectURL(url)
          return
        }
        setState(sessionId, {
          ...cur,
          docs: cur.docs.map((d) =>
            d.path === path ? { ...d, blobUrl: url, mime: res.mime, truncated: res.truncated } : d,
          ),
        })
      })
      .catch((err) => {
        const cur = getState(sessionId)
        setState(sessionId, {
          ...cur,
          docs: cur.docs.map((d) =>
            d.path === path ? { ...d, error: err instanceof Error ? err.message : String(err) } : d,
          ),
        })
      })
  }

  function open(sessionId: string, path: string) {
    const s = getState(sessionId)
    if (s.docs.some((d) => d.path === path)) {
      setState(sessionId, { ...s, activePath: path })
      return
    }
    if (isPreviewPath(path)) {
      openBinary(sessionId, path)
      return
    }
    const stub: EditorDoc = {
      path,
      basename: basenameOf(path),
      content: '',
      dirty: false,
      mode: modesForPath(path)[0] ?? 'edit',
      kind: 'text',
      loadedContent: '',
      externallyChanged: false,
    }
    setState(sessionId, { docs: [...s.docs, stub], activePath: path })

    readFile(sessionId, path)
      .then((res) => {
        const cur = getState(sessionId)
        setState(sessionId, {
          ...cur,
          docs: cur.docs.map((d) =>
            d.path === path ? { ...d, content: res.content, loadedContent: res.content } : d,
          ),
        })
      })
      .catch((err) => {
        const cur = getState(sessionId)
        setState(sessionId, {
          ...cur,
          docs: cur.docs.map((d) =>
            d.path === path ? { ...d, error: err instanceof Error ? err.message : String(err) } : d,
          ),
        })
      })
  }

  function close(sessionId: string, path: string) {
    const s = getState(sessionId)
    const idx = s.docs.findIndex((d) => d.path === path)
    if (idx < 0) return
    // 回收二进制预览的 blob object URL，防内存泄漏。
    const closing = s.docs[idx]
    if (closing?.blobUrl) URL.revokeObjectURL(closing.blobUrl)
    const docs = s.docs.filter((d) => d.path !== path)
    let activePath = s.activePath
    if (activePath === path) activePath = docs[idx]?.path ?? docs[idx - 1]?.path ?? null
    setState(sessionId, { docs, activePath })
  }

  function activate(sessionId: string, path: string) {
    const s = getState(sessionId)
    if (s.docs.some((d) => d.path === path)) setState(sessionId, { ...s, activePath: path })
  }

  function setMode(sessionId: string, path: string, mode: EditorMode) {
    const s = getState(sessionId)
    if (!modesForPath(path).includes(mode)) return
    setState(sessionId, {
      ...s,
      docs: s.docs.map((d) => (d.path === path ? { ...d, mode } : d)),
    })
  }

  function updateContent(sessionId: string, path: string, content: string) {
    const s = getState(sessionId)
    setState(sessionId, {
      ...s,
      docs: s.docs.map((d) => (d.path === path ? { ...d, content, dirty: true } : d)),
    })
  }

  async function save(sessionId: string, path: string) {
    const d = getState(sessionId).docs.find((x) => x.path === path)
    if (!d) return
    const saved = d.content
    await saveFile(sessionId, d.path, saved)
    const cur = getState(sessionId)
    setState(sessionId, {
      ...cur,
      docs: cur.docs.map((x) =>
        x.path === path
          ? { ...x, dirty: false, loadedContent: saved, externallyChanged: false, diskContent: undefined }
          : x,
      ),
    })
  }

  async function checkStale(sessionId: string, path: string) {
    // 仅当文档仍打开时才检测（关闭后放弃）。
    const doc = getState(sessionId).docs.find((d) => d.path === path)
    if (!doc) return
    // 二进制预览无文本基线，不做外部变更检测。
    if (doc.kind === 'binary') return
    let disk: string
    try {
      disk = (await readFile(sessionId, path)).content
    } catch {
      // 瞬时/权限抖动：静默，不误报。
      return
    }
    const cur = getState(sessionId)
    const d = cur.docs.find((x) => x.path === path)
    if (!d) return
    const changed = disk !== d.loadedContent
    // 与当前状态一致则免于重渲染（useSyncExternalStore 不空转）。
    if (changed === d.externallyChanged && (!changed || d.diskContent === disk)) return
    setState(sessionId, {
      ...cur,
      docs: cur.docs.map((x) =>
        x.path === path
          ? { ...x, externallyChanged: changed, diskContent: changed ? disk : undefined }
          : x,
      ),
    })
  }

  async function reload(sessionId: string, path: string) {
    const d = getState(sessionId).docs.find((x) => x.path === path)
    if (!d) return
    let disk = d.diskContent
    if (disk === undefined) {
      try {
        disk = (await readFile(sessionId, path)).content
      } catch (err) {
        const cur = getState(sessionId)
        setState(sessionId, {
          ...cur,
          docs: cur.docs.map((x) =>
            x.path === path
              ? { ...x, error: err instanceof Error ? err.message : String(err) }
              : x,
          ),
        })
        return
      }
    }
    const content = disk
    const cur = getState(sessionId)
    setState(sessionId, {
      ...cur,
      docs: cur.docs.map((x) =>
        x.path === path
          ? {
              ...x,
              content,
              loadedContent: content,
              dirty: false,
              externallyChanged: false,
              diskContent: undefined,
              error: undefined,
            }
          : x,
      ),
    })
  }

  return {
    getState,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    open,
    close,
    activate,
    setMode,
    updateContent,
    save,
    checkStale,
    reload,
  }
}
