import { readFile } from 'node:fs/promises'
import { transform } from 'lightningcss'
import type { UserConfig } from 'tsdown'
import { clientBundle } from '../../build/tsdown.client.ts'

const ID = '@dzwalker/dsh-client-ui-files'

// monaco 引入大量 plain .css（非 .module.css）；共享预设只处理 .module.css，plain .css
// 会撞 tsdown 内置 css-guard。这里把 monaco 的 .css 解析成虚拟非 .css 模块，load 时注入 <style>。
const MONACO_CSS_PREFIX = '\0monaco-css:'
const MONACO_CSS_SUFFIX = '.mjs'

const monacoCssPlugin = {
  name: 'dsh-monaco-css-inline',
  resolveId(source: string, importer: string | undefined): string | null {
    if (!source.endsWith('.css') || source.endsWith('.module.css')) return null
    if (importer === undefined) return null
    const abs = new URL(source, `file://${importer}`).pathname
    return MONACO_CSS_PREFIX + abs + MONACO_CSS_SUFFIX
  },
  async load(this: { addWatchFile(id: string): void }, virtualId: string): Promise<string | null> {
    if (!virtualId.startsWith(MONACO_CSS_PREFIX)) return null
    const fileId = virtualId.slice(MONACO_CSS_PREFIX.length, -MONACO_CSS_SUFFIX.length)
    this.addWatchFile(fileId)
    const source = await readFile(fileId)
    const { code } = transform({ filename: fileId, code: source, minify: true })
    const css = code.toString()
    return [
      `const css = ${JSON.stringify(css)};`,
      "if (typeof document !== 'undefined') {",
      "  const tag = document.createElement('style');",
      `  tag.dataset.plugin = ${JSON.stringify(ID)};`,
      '  tag.textContent = css;',
      '  document.head.appendChild(tag);',
      '}',
      'export default {};',
    ].join('\n')
  },
}

const base = clientBundle(ID, ['lib/types/index.js', 'lib/types/invariant.js'])

// 包一层：注入 monaco-css 插件 + 强制 inlineDynamicImports（monaco 语言贡献是动态 import，
// 默认会被 code-split 成多 chunk，但我们只服务单个 client.js，必须全部内联）。
export default (inline: { env?: Record<string, unknown> }): UserConfig[] => {
  const configs = base(inline)
  for (const cfg of configs) {
    if (Array.isArray(cfg.plugins)) {
      cfg.plugins = [monacoCssPlugin, ...cfg.plugins]
      cfg.outputOptions = { ...(cfg.outputOptions as object), inlineDynamicImports: true }
    }
  }
  return configs
}
