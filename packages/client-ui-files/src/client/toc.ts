/**
 * Markdown 标题抽取 + TOC 树构建。
 *
 * 逻辑移植自 knowledge-base-reader-ds 的 `preview/tocBuilder.ts`，但去掉
 * markdown-it 依赖：直接按行扫描 `#{1,6}` 标题，并跳过围栏代码块。
 */

export interface TocHeading {
  level: number
  text: string
}

export interface TocItem {
  level: number
  text: string
  children: TocItem[]
}

/** 从 markdown 源码抽取标题（跳过 ``` / ~~~ 围栏代码块）。 */
export function extractHeadings(markdown: string): TocHeading[] {
  const headings: TocHeading[] = []
  let inFence = false
  let fenceChar = ''

  for (const line of markdown.split('\n')) {
    const fenceMatch = /^ {0,3}(`{3,}|~{3,})/.exec(line)
    if (fenceMatch) {
      const marker = fenceMatch[1]!
      const ch = marker[0]!
      if (!inFence) {
        inFence = true
        fenceChar = ch
      } else if (fenceChar === ch) {
        inFence = false
        fenceChar = ''
      }
      continue
    }
    if (inFence) continue

    const m = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line)
    if (m) {
      const level = m[1]!.length
      // 去掉标题里的行内 markdown 标记（` * _ ~），保留可读文本。
      const text = m[2]!.replace(/[`*_~]/g, '').trim()
      if (text) headings.push({ level, text })
    }
  }
  return headings
}

/** 扁平标题 → 树（栈算法，与参考实现一致）。 */
export function buildTocTree(headings: TocHeading[]): TocItem[] {
  const root: TocItem[] = []
  const stack: TocItem[] = []

  for (const heading of headings) {
    const item: TocItem = { level: heading.level, text: heading.text, children: [] }
    while (stack.length > 0 && stack[stack.length - 1]!.level >= heading.level) {
      stack.pop()
    }
    if (stack.length === 0) root.push(item)
    else stack[stack.length - 1]!.children.push(item)
    stack.push(item)
  }
  return root
}

/** 树的最大嵌套深度（root 项算第 1 层；空树为 0）。 */
export function tocMaxDepth(items: TocItem[], depth = 1): number {
  let max = 0
  for (const item of items) {
    max = Math.max(max, depth)
    if (item.children.length > 0) {
      max = Math.max(max, tocMaxDepth(item.children, depth + 1))
    }
  }
  return max
}
