import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
import { existsSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { transform } from 'lightningcss'
import type { UserConfig } from 'tsdown'
import { clientBundle } from '../../build/tsdown.client.ts'

const ID = '@dzwalker/dsh-client-ui-files'

const require = createRequire(import.meta.url)

// monaco 与 react-doc-viewer 都引入大量 plain .css（非 .module.css）；共享预设只处理
// .module.css，plain .css 会撞 tsdown 内置 css-guard。这里把这些 .css 解析成虚拟非 .css
// 模块，load 时注入 <style>。（命名沿用 monaco，实际覆盖所有 plain .css。）
const MONACO_CSS_PREFIX = '\0monaco-css:'
const MONACO_CSS_SUFFIX = '.mjs'

const monacoCssPlugin = {
  name: 'dsh-monaco-css-inline',
  resolveId(source: string, importer: string | undefined): string | null {
    if (!source.endsWith('.css') || source.endsWith('.module.css')) return null
    if (importer === undefined) return null
    let abs: string
    if (source.startsWith('.') || source.startsWith('/')) {
      // 相对 / 绝对路径：相对 importer 解析（monaco 的 .css 走这里）。
      abs = new URL(source, `file://${importer}`).pathname
    } else {
      // 裸包说明符（如 @cyntler/react-doc-viewer/dist/index.css）：走 node 解析。
      try {
        abs = require.resolve(source, { paths: [importer, process.cwd()] })
      } catch {
        return null
      }
    }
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

// react-doc-viewer 的 PDF 渲染器把 pdf.js worker 硬编码成 unpkg CDN：
//   w0.workerSrc = new URL(`https://unpkg.com/pdfjs-dist@${m1}/build/pdf.worker.min.mjs`).toString()
// 这会在离线环境失效、且把渲染依赖发到公网。构建期把该表达式替换为一个惰性的
// blob object URL（内容取自本地安装的、与库内 pdf.js API 版本一致的官方 worker），
// 从而完全离线、自洽（代价：client.js 增大约 1.3MB）。
const PDF_WORKER_VERSION = '4.3.136'
const UNPKG_RE =
  /new URL\(\s*`https:\/\/unpkg\.com\/pdfjs-dist@\$\{[^}]*\}\/build\/pdf\.worker\.min\.mjs`\s*\)\.toString\(\)/g

/**
 * 定位与 react-doc-viewer 内置 pdf.js API 版本一致的官方 worker 文件。
 * 优先在 pnpm 虚拟store 里找精确版本目录，回退到常规解析。
 */
function resolvePdfWorkerPath(): string {
  const rel = `pdfjs-dist/build/pdf.worker.min.mjs`
  // pnpm 精确版本目录（本仓库把该版本装为 devDependency）。
  const pnpmDir = join(process.cwd(), 'node_modules', '.pnpm')
  if (existsSync(pnpmDir)) {
    const hit = readdirSync(pnpmDir).find((n) => n === `pdfjs-dist@${PDF_WORKER_VERSION}`)
    if (hit) {
      const candidate = join(pnpmDir, hit, 'node_modules', rel)
      if (existsSync(candidate)) return candidate
    }
  }
  // 回退：常规解析（版本可能不同，仅作兜底）。
  return require.resolve(rel, { paths: [process.cwd(), dirname(new URL(import.meta.url).pathname)] })
}

const pdfWorkerInlinePlugin = {
  name: 'dsh-pdf-worker-inline',
  async transform(code: string, id: string): Promise<string | null> {
    if (!id.includes('react-doc-viewer')) return null
    if (!UNPKG_RE.test(code)) return null
    UNPKG_RE.lastIndex = 0
    const workerPath = resolvePdfWorkerPath()
    const workerSrc = await readFile(workerPath, 'utf8')
    const preamble = [
      `var __DSH_PDF_WORKER_SRC__ = ${JSON.stringify(workerSrc)};`,
      'var __dshPdfWorkerBlobUrl;',
      'function __dshPdfWorkerUrl(){',
      '  if (!__dshPdfWorkerBlobUrl) {',
      '    __dshPdfWorkerBlobUrl = URL.createObjectURL(new Blob([__DSH_PDF_WORKER_SRC__], { type: "text/javascript" }));',
      '  }',
      '  return __dshPdfWorkerBlobUrl;',
      '}',
      '',
    ].join('\n')
    const replaced = code.replace(UNPKG_RE, '__dshPdfWorkerUrl()')
    return preamble + replaced
  },
}

const base = clientBundle(ID, ['lib/types/index.js', 'lib/types/invariant.js'])

// 包一层：注入 css / pdf-worker 插件 + 强制 inlineDynamicImports（monaco 语言贡献与
// react-doc-viewer 渲染器都用动态 import，默认会被 code-split 成多 chunk，
// 但我们只服务单个 client.js，必须全部内联）。
export default (inline: { env?: Record<string, unknown> }): UserConfig[] => {
  const configs = base(inline)
  for (const cfg of configs) {
    if (Array.isArray(cfg.plugins)) {
      cfg.plugins = [monacoCssPlugin, pdfWorkerInlinePlugin, ...cfg.plugins]
      cfg.outputOptions = { ...(cfg.outputOptions as object), inlineDynamicImports: true }
    }
  }
  return configs
}
