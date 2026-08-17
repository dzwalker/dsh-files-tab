/**
 * Monaco 装配（浏览器半）：
 * - 只引 editor.api + 精选 basic-languages（Monarch 高亮，主线程，不需 worker）；
 * - MonacoEnvironment 用空 worker stub（不启用 IntelliSense/校验，但编辑+高亮正常）；
 * - 扩展名 → Monaco language id 的映射。
 */

import * as monaco from 'monaco-editor/esm/vs/editor/editor.api'
import 'monaco-editor/esm/vs/basic-languages/python/python.contribution'
import 'monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution'
import 'monaco-editor/esm/vs/basic-languages/typescript/typescript.contribution'
import 'monaco-editor/esm/vs/basic-languages/markdown/markdown.contribution'
import 'monaco-editor/esm/vs/basic-languages/yaml/yaml.contribution'
import 'monaco-editor/esm/vs/basic-languages/html/html.contribution'
import 'monaco-editor/esm/vs/basic-languages/css/css.contribution'
import 'monaco-editor/esm/vs/basic-languages/shell/shell.contribution'
import 'monaco-editor/esm/vs/basic-languages/sql/sql.contribution'
import 'monaco-editor/esm/vs/basic-languages/cpp/cpp.contribution'
import 'monaco-editor/esm/vs/basic-languages/go/go.contribution'
import 'monaco-editor/esm/vs/basic-languages/rust/rust.contribution'
import 'monaco-editor/esm/vs/basic-languages/java/java.contribution'
import 'monaco-editor/esm/vs/basic-languages/xml/xml.contribution'

let envSet = false
/** 首次创建编辑器前设置环境（空 worker，避免 Monaco 找不到 worker 报错）。 */
export function ensureEnv(): void {
  if (envSet) return
  envSet = true
  const g = self as unknown as { MonacoEnvironment?: unknown }
  g.MonacoEnvironment = {
    getWorker(): Worker {
      const blob = new Blob(['self.onmessage=function(){}'], { type: 'application/javascript' })
      return new Worker(URL.createObjectURL(blob))
    },
  }
}

const EXT_LANG: Record<string, string> = {
  py: 'python',
  ts: 'typescript',
  tsx: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  json: 'json',
  md: 'markdown',
  markdown: 'markdown',
  yaml: 'yaml',
  yml: 'yaml',
  html: 'html',
  htm: 'html',
  css: 'css',
  scss: 'css',
  sh: 'shell',
  bash: 'shell',
  zsh: 'shell',
  sql: 'sql',
  c: 'cpp',
  h: 'cpp',
  cpp: 'cpp',
  cc: 'cpp',
  hpp: 'cpp',
  go: 'go',
  rs: 'rust',
  java: 'java',
  xml: 'xml',
}

/** 从文件路径推断 Monaco language id（未知则 plaintext）。 */
export function langForPath(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() ?? ''
  return EXT_LANG[ext] ?? 'plaintext'
}

export { monaco }
