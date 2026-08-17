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

export type EditorMode = 'read' | 'edit'

export interface EditorDoc {
  path: string
  basename: string
  content: string
  dirty: boolean
  mode: EditorMode
  error?: string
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
}

export function basenameOf(path: string): string {
  const normalized = path.replace(/\\/g, '/')
  const idx = normalized.lastIndexOf('/')
  return idx >= 0 ? normalized.slice(idx + 1) : normalized
}

/** 该文件支持的模式列表（第一个为默认）。 */
export function modesForPath(path: string): readonly EditorMode[] {
  const ext = path.split('.').pop()?.toLowerCase() ?? ''
  if (ext === 'md' || ext === 'markdown') return ['read', 'edit']
  return ['edit']
}

const EMPTY: EditorState = { docs: [], activePath: null }

export function createEditorStore(
  readFile: (sessionId: string, path: string) => Promise<{ path: string; content: string }>,
  saveFile: (sessionId: string, path: string, content: string) => Promise<void>,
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

  function open(sessionId: string, path: string) {
    const s = getState(sessionId)
    if (s.docs.some((d) => d.path === path)) {
      setState(sessionId, { ...s, activePath: path })
      return
    }
    const stub: EditorDoc = {
      path,
      basename: basenameOf(path),
      content: '',
      dirty: false,
      mode: modesForPath(path)[0] ?? 'edit',
    }
    setState(sessionId, { docs: [...s.docs, stub], activePath: path })

    readFile(sessionId, path)
      .then((res) => {
        const cur = getState(sessionId)
        setState(sessionId, {
          ...cur,
          docs: cur.docs.map((d) => (d.path === path ? { ...d, content: res.content } : d)),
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
    await saveFile(sessionId, d.path, d.content)
    const cur = getState(sessionId)
    setState(sessionId, {
      ...cur,
      docs: cur.docs.map((x) => (x.path === path ? { ...x, dirty: false } : x)),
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
  }
}
