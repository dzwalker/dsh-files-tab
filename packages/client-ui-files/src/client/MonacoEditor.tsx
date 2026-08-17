/**
 * Monaco 编辑器 React 包装：命令式创建/销毁 monaco 实例，双向同步文档内容。
 *
 * 设计要点：
 * - 每个 path 复用一个 monaco Model（切 chip 只换 model，保留各自的 undo/滚动/光标）；
 * - 外部内容变化（如异步读到 content、切换文档）通过 setValue 同步进 model；
 * - 用户输入通过 onChange 回store；用「程序化写入中」标志避免回环。
 */

import { useEffect, useRef } from 'react'
import type { CSSProperties } from 'react'
import { ensureEnv, langForPath, monaco } from './monaco.ts'

export interface MonacoEditorProps {
  path: string
  value: string
  onChange: (next: string) => void
  onSave?: () => void
  style?: CSSProperties | undefined
}

export function MonacoEditor({ path, value, onChange, onSave, style }: MonacoEditorProps) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null)
  const models = useRef<Map<string, monaco.editor.ITextModel>>(new Map())
  const programmatic = useRef(false)
  // 用 ref 持有最新回调，避免因回调变化重建编辑器。
  const onChangeRef = useRef(onChange)
  const onSaveRef = useRef(onSave)
  onChangeRef.current = onChange
  onSaveRef.current = onSave

  // 创建一次编辑器实例（组件生命周期内）。
  useEffect(() => {
    ensureEnv()
    if (!hostRef.current) return
    const monacoTheme = () =>
      document.documentElement.style.colorScheme === 'light' ? 'vs' : 'vs-dark'
    const editor = monaco.editor.create(hostRef.current, {
      value: '',
      theme: monacoTheme(),
      automaticLayout: true,
      fontSize: 13,
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      tabSize: 2,
      renderWhitespace: 'selection',
    })
    editorRef.current = editor

    // 跟随 dsh 明暗切换（ui-theme 写 documentElement.style.colorScheme）。
    const themeObserver = new MutationObserver(() => monaco.editor.setTheme(monacoTheme()))
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] })

    editor.onDidChangeModelContent(() => {
      if (programmatic.current) return
      onChangeRef.current(editor.getValue())
    })
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      onSaveRef.current?.()
    })

    return () => {
      themeObserver.disconnect()
      editor.dispose()
      editorRef.current = null
      for (const m of models.current.values()) m.dispose()
      models.current.clear()
    }
  }, [])

  // path 变化：切换/新建对应 model。
  useEffect(() => {
    const editor = editorRef.current
    if (!editor) return
    let model = models.current.get(path)
    if (!model) {
      model = monaco.editor.createModel(value, langForPath(path))
      models.current.set(path, model)
    }
    editor.setModel(model)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path])

  // 外部 value 变化（异步读到内容 / 切文档后）：仅当与 model 现值不同才写入。
  useEffect(() => {
    const model = models.current.get(path)
    if (!model) return
    if (model.getValue() === value) return
    programmatic.current = true
    // pushEditOperations 保留 undo 栈；这里直接 setValue 简单可靠（读入/切换场景）。
    model.setValue(value)
    programmatic.current = false
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, value])

  return <div ref={hostRef} style={style} />
}
