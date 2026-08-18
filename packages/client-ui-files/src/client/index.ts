/**
 * client 半：挂载 host 半生成的 Remote，并在会话视图环注册「文件」tab。
 */

import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
// Type-only: the 'conversation.view' SlotMap row (declared by the slot's owning package).
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
// Type-only: the slots service Context merge (ctx.slots).
import type {} from '@deepseek-ai/dsh-client-ui-slots'
// Type-only: the locale service Context merge (ctx.locale).
import type {} from '@deepseek-ai/dsh-client-locale/client'
// Type-only: the generated Remote namespace merge (ctx.remote.files).
import type {} from '@deepseek-ai/dsh-api-remotes'
import TYPERT_REMOTE from '@dzwalker/dsh-host-files/remote'
import { FilesView } from './FilesView.tsx'
import { en, NS, zh } from './locales.ts'
import { createEditorStore } from './store.ts'

// 本包自己挂载的 Remote 命名空间形状（供 ctx.get('remote.files') 断言）。
// 全部 agent-scoped（首参 agentId=sessionId）：相对路径需按会话 cwd 解析。
type Ok<T> = { ok: true; value: T }
type Err = { ok: false; error: { message: string } }
type DirEntry = { name: string; type: 'file' | 'directory'; relPath: string }
type FilesRemote = {
  readFile(agentId: string, args: { path: string }): Promise<Ok<{ path: string; content: string }> | Err>
  readBytes(agentId: string, args: { path: string; maxBytes?: number }): Promise<Ok<{ path: string; base64: string; mime: string; truncated: boolean }> | Err>
  saveFile(agentId: string, args: { path: string; content: string }): Promise<Ok<{ path: string; ok: boolean }> | Err>
  listDir(agentId: string, args: { path: string }): Promise<Ok<{ dir: string; entries: DirEntry[] }> | Err>
  searchFiles(agentId: string, args: { query: string; limit?: number }): Promise<Ok<{ files: string[]; truncated: boolean }> | Err>
}

/** dialog 用的文件浏览能力（会话作用域已由 FilesView 绑定 sessionId）。 */
export interface FileBrowser {
  listDir(dir: string): Promise<DirEntry[]>
  searchFiles(query: string): Promise<{ files: string[]; truncated: boolean }>
}

/** 读取图片字节（base64 + mime），供阅读视图内联渲染 md 相对路径图片。 */
export type ReadImage = (sessionId: string, path: string) => Promise<{ base64: string; mime: string }>

export const inject = ['slots', 'remote', 'locale'] as const

export async function apply(ctx: ClientContext): Promise<() => Promise<void>> {
  // 本插件自己挂载 remote，不能 inject 'remote.files'（会等待自己），
  // 因此用 ctx.get 可选查找（挂载在 apply 内，读/写发生在点击时）。
  const getRemote = (): FilesRemote => {
    const r = ctx.get('remote.files') as FilesRemote | undefined
    if (r === undefined) throw new Error('files remote 尚未挂载')
    return r
  }

  const readFile = async (sessionId: string, path: string): Promise<{ path: string; content: string }> => {
    const result = await getRemote().readFile(sessionId, { path })
    if (!result.ok) throw new Error(`readFile failed: ${result.error.message}`)
    return result.value
  }

  const saveFile = async (sessionId: string, path: string, content: string): Promise<void> => {
    const result = await getRemote().saveFile(sessionId, { path, content })
    if (!result.ok) throw new Error(`saveFile failed: ${result.error.message}`)
  }

  const readBytes = async (
    sessionId: string,
    path: string,
  ): Promise<{ path: string; base64: string; mime: string; truncated: boolean }> => {
    const result = await getRemote().readBytes(sessionId, { path })
    if (!result.ok) throw new Error(`readBytes failed: ${result.error.message}`)
    return result.value
  }

  // 读图片字节（供阅读视图内联渲染 md 相对路径图片）。
  const readImage: ReadImage = async (sessionId, path) => {
    const res = await readBytes(sessionId, path)
    return { base64: res.base64, mime: res.mime }
  }

  // 会话作用域的文件浏览器工厂：FilesView 传入 sessionId 得到 dialog 用的能力。
  const fileBrowser = (sessionId: string): FileBrowser => ({
    async listDir(dir: string) {
      const result = await getRemote().listDir(sessionId, { path: dir })
      if (!result.ok) throw new Error(result.error.message)
      return result.value.entries
    },
    async searchFiles(query: string) {
      const result = await getRemote().searchFiles(sessionId, { query })
      if (!result.ok) throw new Error(result.error.message)
      return { files: result.value.files, truncated: result.value.truncated }
    },
  })

  const store = createEditorStore(readFile, saveFile, readBytes)

  // 注册中英字典，t 作为 thunk 跟随当前语言。
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ui-files: dictionaries')
  const t = ctx.locale.bind(NS)

  // 提供 files 服务：上游 @deepseek-ai/dsh-client-ui-conversation 的 openFile
  // 通过 ctx.get('files') 命中后调用 .open(sessionId, path) 并 setView('files')，
  // 把对话里点击的文件路由到「文件」tab 打开。
  ctx.provide('files', {
    open(sessionId: string, path: string): void {
      store.open(sessionId, path)
    },
  })

  ctx.slots.inject('conversation.view', () =>
    ctx.slots.register(
      {
        name: 'conversation.view',
        id: 'files',
        order: 20,
        label: () => t('tab'),
        locale: NS,
        inject: () => ({ store, fileBrowser, readImage, t }),
      },
      FilesView,
    ),
  )

  // 挂载 remote；失败不阻断 tab（读文件时才报错）。
  let unmountRemote: () => Promise<void> = async () => {}
  try {
    unmountRemote = await ctx.remote.$mount(TYPERT_REMOTE)
  } catch (err) {
    console.error('[files] remote mount failed:', err)
  }

  return async () => {
    await unmountRemote()
  }
}
