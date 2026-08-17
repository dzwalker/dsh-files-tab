export interface EditorReadArgs {
  path: string
}

export interface EditorSaveArgs {
  path: string
  content: string
}

export interface EditorFile {
  path: string
  content: string
}

export interface EditorSaveResult {
  path: string
  ok: boolean
}

/** 列目录入参：path 为相对会话 cwd 的目录（空串=工作区根）。 */
export interface EditorListArgs {
  path: string
}

/** 目录项（相对工作区根的 relPath，供前端展开/打开）。 */
export interface EditorDirEntry {
  name: string
  type: 'file' | 'directory'
  relPath: string
}

export interface EditorListResult {
  /** 相对工作区根的目录（空串=根）。 */
  dir: string
  entries: EditorDirEntry[]
}

/** 递归搜索文件名（不含目录路径）。 */
export interface EditorSearchArgs {
  query: string
  limit?: number
}

export interface EditorSearchResult {
  files: string[]
  /** 命中是否被 limit 截断。 */
  truncated: boolean
}
