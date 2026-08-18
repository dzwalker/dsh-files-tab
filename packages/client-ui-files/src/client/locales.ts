/** `files` namespace dictionaries（tab 标签 + 工具条/弹窗文案，中英）。 */

export const NS = 'files'

export type FilesKey =
  | 'tab'
  | 'mode.read'
  | 'mode.edit'
  | 'save'
  | 'saving'
  | 'saved'
  | 'dirty'
  | 'stale.hint'
  | 'stale.conflict'
  | 'stale.reload'
  | 'stale.reloaded'
  | 'stale.badge'
  | 'savedAt'
  | 'saveFailed'
  | 'readFailed'
  | 'openFile'
  | 'openMore'
  | 'emptyTitle'
  | 'emptyHint'
  | 'pickPrompt'
  | 'toc'
  | 'tocCollapse'
  | 'tocExpand'
  | 'tocNodeCollapse'
  | 'tocNodeExpand'
  | 'tocLevelGroup'
  | 'tocLevelTo'
  | 'tocLevelAll'
  | 'imageLoading'
  | 'imageFailed'
  | 'preview.loading'
  | 'preview.truncated'
  | 'dialog.aria'
  | 'dialog.placeholder'
  | 'dialog.searching'
  | 'dialog.noMatch'
  | 'dialog.loading'
  | 'dialog.truncated'
  | 'dialog.none'
  | 'dialog.cancel'
  | 'dialog.open'
  | 'dialog.browseTitle'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'files': FilesKey
  }
}

export const zh: Record<FilesKey, string> = {
  tab: '文件',
  'mode.read': '阅读',
  'mode.edit': '编辑',
  save: '保存',
  saving: '保存中 …',
  saved: '已保存',
  dirty: '有未保存改动',
  'stale.hint': '文件已更新',
  'stale.conflict': '文件已更新，本地有未保存改动',
  'stale.reload': '重新载入',
  'stale.reloaded': '已载入最新内容',
  'stale.badge': '文件有更新',
  savedAt: '已保存 {path}',
  saveFailed: '保存失败: {msg}',
  readFailed: '读取失败：{msg}',
  openFile: '打开文件',
  openMore: '＋ 打开…',
  emptyTitle: '还没有打开的文件',
  emptyHint: '在对话里点击文件路径 / 产物文件名，或点下方按钮浏览工作区打开（md 默认阅读，可切换到编辑；Ctrl/Cmd+S 保存）。',
  pickPrompt: '打开一个文件以开始',
  toc: '目录',
  tocCollapse: '收起目录',
  tocExpand: '展开目录',
  tocNodeCollapse: '折叠',
  tocNodeExpand: '展开',
  tocLevelGroup: '目录层级',
  tocLevelTo: '展开到第 {n} 级',
  tocLevelAll: '全部展开',
  imageLoading: '图片加载中…',
  imageFailed: '图片加载失败：{alt}',
  'preview.loading': '正在加载预览…',
  'preview.truncated': '文件较大，仅预览前一部分内容',
  'dialog.aria': '打开文件',
  'dialog.placeholder': '输入路径直接打开，或输入文件名搜索…',
  'dialog.searching': '搜索中…',
  'dialog.noMatch': '无匹配文件',
  'dialog.loading': '加载中…',
  'dialog.truncated': '结果过多，仅显示前 500 条，请细化搜索',
  'dialog.none': '未选择',
  'dialog.cancel': '取消',
  'dialog.open': '打开',
  'dialog.browseTitle': '浏览工作区打开文件',
}

export const en: Record<FilesKey, string> = {
  tab: 'Files',
  'mode.read': 'Read',
  'mode.edit': 'Edit',
  save: 'Save',
  saving: 'Saving …',
  saved: 'Saved',
  dirty: 'Unsaved changes',
  'stale.hint': 'File changed on disk',
  'stale.conflict': 'File changed on disk; you have unsaved edits',
  'stale.reload': 'Reload',
  'stale.reloaded': 'Loaded latest content',
  'stale.badge': 'Updated on disk',
  savedAt: 'Saved {path}',
  saveFailed: 'Save failed: {msg}',
  readFailed: 'Read failed: {msg}',
  openFile: 'Open file',
  openMore: '＋ Open…',
  emptyTitle: 'No files open yet',
  emptyHint: 'Click a file path / artifact name in the conversation, or use the button below to browse the workspace. (Markdown opens in Read mode; switch to Edit. Ctrl/Cmd+S to save.)',
  pickPrompt: 'Open a file to start',
  toc: 'Outline',
  tocCollapse: 'Collapse outline',
  tocExpand: 'Expand outline',
  tocNodeCollapse: 'Collapse',
  tocNodeExpand: 'Expand',
  tocLevelGroup: 'Outline levels',
  tocLevelTo: 'Expand to level {n}',
  tocLevelAll: 'Expand all',
  imageLoading: 'Loading image…',
  imageFailed: 'Image failed to load: {alt}',
  'preview.loading': 'Loading preview…',
  'preview.truncated': 'Large file; previewing the first part only',
  'dialog.aria': 'Open file',
  'dialog.placeholder': 'Type a path to open, or a filename to search…',
  'dialog.searching': 'Searching…',
  'dialog.noMatch': 'No matching files',
  'dialog.loading': 'Loading…',
  'dialog.truncated': 'Too many results; showing the first 500. Refine your search.',
  'dialog.none': 'Nothing selected',
  'dialog.cancel': 'Cancel',
  'dialog.open': 'Open',
  'dialog.browseTitle': 'Browse workspace to open a file',
}
