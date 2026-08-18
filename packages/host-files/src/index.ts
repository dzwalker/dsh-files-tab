/**
 * Host Remote for the client Files tab.
 * - readFile：不需 agent（fs.readText 不过沙箱闸）。
 * - saveFile：agent lookup，用 agent.session 解析会话真实沙箱策略（尊重 full-access）。
 * - listDir / searchFiles：agent lookup，以 agent.session.header.cwd 为工作区根，
 *   相对根做目录列举 / 递归文件名搜索（带忽略目录 + limit）。
 */

import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
// 引入 fs / sandbox-policy 的 Context 声明（ctx.fs / ctx.sandboxPolicy）。
import type {} from '@deepseek-ai/dsh-fs'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
// Typert 生成的 ./typert / ./remote 产物运行时 import Zod。
import type {} from 'zod'
import type {
  EditorBytesResult,
  EditorDirEntry,
  EditorFile,
  EditorListArgs,
  EditorListResult,
  EditorReadArgs,
  EditorReadBytesArgs,
  EditorSaveArgs,
  EditorSaveResult,
  EditorSearchArgs,
  EditorSearchResult,
} from './types.ts'

export type * from './types.ts'

/** 目录浏览 / 搜索时跳过的目录名。 */
const IGNORE_DIRS = new Set([
  '.git', 'node_modules', 'lib', 'dist', '.next', '.cache', 'coverage',
  '__pycache__', '.venv', 'venv', '.idea', '.vscode', '.turbo', 'out', 'build',
])

const DEFAULT_SEARCH_LIMIT = 500

/** 二进制预览默认大小上限（25MB）。 */
const DEFAULT_READ_BYTES_LIMIT = 25 * 1024 * 1024

/** 扩展名 → MIME（供前端 blob 预览；未知回落 application/octet-stream）。 */
const EXT_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  bmp: 'image/bmp',
  webp: 'image/webp',
  avif: 'image/avif',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  pdf: 'application/pdf',
  csv: 'text/csv',
  mp4: 'video/mp4',
  webm: 'video/webm',
  ogg: 'video/ogg',
  mov: 'video/quicktime',
}

function mimeForPath(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() ?? ''
  return EXT_MIME[ext] ?? 'application/octet-stream'
}

/** Host service exposing file ops to the browser half. */
export class FilesService extends TypertRemoteService {
  static inject = ['fs', 'sandboxPolicy']

  constructor(ctx: Context) {
    super(ctx, 'files')
  }

  @Remote('readFile')
  async readFile(agent: Agent, args: EditorReadArgs): Promise<EditorFile> {
    const cwd = agent.session.header.cwd
    const target = args.path.startsWith('/')
      ? await this.ctx.fs.resolve(args.path)
      : await this.ctx.fs.resolve(args.path, cwd ? { cwd } : {})
    const content = await this.ctx.fs.readText(target)
    return { path: args.path, content }
  }

  @Remote('readBytes')
  async readBytes(agent: Agent, args: EditorReadBytesArgs): Promise<EditorBytesResult> {
    const cwd = agent.session.header.cwd
    const target = args.path.startsWith('/')
      ? await this.ctx.fs.resolve(args.path)
      : await this.ctx.fs.resolve(args.path, cwd ? { cwd } : {})
    const limit = args.maxBytes && args.maxBytes > 0 ? args.maxBytes : DEFAULT_READ_BYTES_LIMIT
    // 多读 1 字节以判断是否被截断。
    const bytes = await this.ctx.fs.readBytes(target, undefined, limit + 1)
    const truncated = bytes.length > limit
    const slice = truncated ? bytes.subarray(0, limit) : bytes
    const base64 = Buffer.from(slice).toString('base64')
    return { path: args.path, base64, mime: mimeForPath(args.path), truncated }
  }

  @Remote('saveFile')
  async saveFile(agent: Agent, args: EditorSaveArgs): Promise<EditorSaveResult> {
    const session = agent.session
    const cwd = session.header.cwd
    const target = args.path.startsWith('/')
      ? await this.ctx.fs.resolve(args.path)
      : await this.ctx.fs.resolve(args.path, cwd ? { cwd } : {})
    const policy = this.ctx.sandboxPolicy.resolve({ session })
    await this.ctx.fs.writeText(target, args.content, undefined, undefined, policy)
    return { path: args.path, ok: true }
  }

  @Remote('listDir')
  async listDir(agent: Agent, args: EditorListArgs): Promise<EditorListResult> {
    const cwd = agent.session.header.cwd
    const rel = args.path.replace(/^\/+/, '').replace(/\/+$/, '')
    const target = await this.ctx.fs.resolve(rel || '.', cwd ? { cwd } : {})
    const raw = await this.ctx.fs.listDir(target)
    const entries: EditorDirEntry[] = []
    for (const e of raw) {
      if (e.type === 'other') continue
      if (e.type === 'directory' && IGNORE_DIRS.has(e.name)) continue
      entries.push({ name: e.name, type: e.type, relPath: rel ? `${rel}/${e.name}` : e.name })
    }
    entries.sort((a, b) =>
      a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'directory' ? -1 : 1,
    )
    return { dir: rel, entries }
  }

  @Remote('searchFiles')
  async searchFiles(agent: Agent, args: EditorSearchArgs): Promise<EditorSearchResult> {
    const cwd = agent.session.header.cwd
    const limit = args.limit && args.limit > 0 ? args.limit : DEFAULT_SEARCH_LIMIT
    const q = args.query.toLowerCase()
    const files: string[] = []
    let truncated = false

    const walk = async (rel: string): Promise<void> => {
      if (files.length >= limit) {
        truncated = true
        return
      }
      const target = await this.ctx.fs.resolve(rel || '.', cwd ? { cwd } : {})
      let raw
      try {
        raw = await this.ctx.fs.listDir(target)
      } catch {
        return
      }
      for (const e of raw) {
        if (files.length >= limit) {
          truncated = true
          return
        }
        const childRel = rel ? `${rel}/${e.name}` : e.name
        if (e.type === 'directory') {
          if (IGNORE_DIRS.has(e.name)) continue
          await walk(childRel)
        } else if (e.type === 'file' && e.name.toLowerCase().includes(q)) {
          files.push(childRel)
        }
      }
    }

    await walk('')
    return { files, truncated }
  }
}

export default FilesService
