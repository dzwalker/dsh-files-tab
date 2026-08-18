/**
 * 预览模式视图：统一预览二进制/富文件（图片 png/jpg/gif/bmp/webp/tiff、pdf、csv、
 * 视频 mp4/webm…）。全程本地：输入是 store 已建好的 blob object URL（会话沙箱读出
 * 的字节 → Blob），不联网、不把文件发到任何云端（Office 在线预览一律不启用）。
 *
 * 分流策略：
 * - PDF → 浏览器**原生** PDF 查看器（<iframe src=blob:>）。
 *   为什么不走 @cyntler/react-doc-viewer 的 PDF 渲染器：它给每页算尺寸是
 *   `width/height = (rendererRect ?? 100) - 100`，而 rendererRect 只在
 *   #proxy-renderer 挂载那一刻用 callback ref 量一次、之后不再重测。多层嵌套
 *   flex 布局下挂载瞬间容器尺寸未稳定 → PDF 异步加载完用陈旧/偏小 rect 排版，
 *   页面塌成近 0 高（顶栏 sticky 仍在）——即"显示一下就没了"。原生 iframe 无此
 *   问题，且离线（blob: 本地）、连 pdf.js worker 都不需要。
 * - 图片 / CSV / 视频 / 文本 / html → @cyntler/react-doc-viewer（这些渲染器不依赖
 *   那个单次测量，行为稳定）。
 *
 * 主题：DocViewer 主题映射到 DSH token；scoped CSS 修高度链 + 贴底色。
 */

import { useMemo, type CSSProperties } from 'react'
import DocViewer, { DocViewerRenderers } from '@cyntler/react-doc-viewer'
import '@cyntler/react-doc-viewer/dist/index.css'
import type { FilesKey } from './locales.ts'

/**
 * 修 react-doc-viewer 的高度链 + 底色贴 DSH 主题（作用域限定 .dsh-preview）。
 * PDF 不再走库渲染器，故不含 pdf 相关选择器。
 */
const SCOPED_CSS = `
.dsh-preview, .dsh-preview #react-doc-viewer {
  height: 100%;
  min-height: 0;
  background: var(--dsw-alias-bg-layer-1) !important;
}
.dsh-preview #proxy-renderer {
  flex: 1 1 auto;
  min-height: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: auto;
}
.dsh-preview #image-renderer {
  flex: 1 1 auto;
  min-height: 0;
  background-color: var(--dsw-alias-bg-layer-1) !important;
}
.dsh-preview #image-img,
.dsh-preview #tiff-img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}
.dsh-preview #txt-renderer,
.dsh-preview #video-renderer,
.dsh-preview #html-renderer {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
}
`

export interface PreviewViewProps {
  /** 由 store 创建的 blob object URL。 */
  uri: string
  /** 文件名（用于渲染器识别类型 + 顶栏显示）。 */
  fileName: string
  /** host 依扩展名推断的 MIME（帮助渲染器选择）。 */
  mime?: string | undefined
  /** 内容被大小上限截断的提示。 */
  truncated?: boolean | undefined
  t: (key: FilesKey, params?: Record<string, unknown>) => string
}

function isLightTheme(): boolean {
  if (typeof document === 'undefined') return false
  return document.documentElement.style.colorScheme === 'light'
}

/** 由文件名推断扩展名（小写）。 */
function extOf(fileName: string): string {
  return fileName.split('.').pop()?.toLowerCase() ?? ''
}

export function PreviewView({ uri, fileName, truncated, t }: PreviewViewProps) {
  const light = isLightTheme()
  const ext = extOf(fileName)
  const isPdf = ext === 'pdf'

  // documents 引用需稳定，避免 DocViewer 反复重载。
  const documents = useMemo(
    () => [{ uri, fileName, fileType: ext }],
    [uri, fileName, ext],
  )

  // 把 DSH 设计 token 映射到 DocViewer 主题（用 CSS 变量，跟随明暗切换）。
  const theme = useMemo(
    () => ({
      primary: 'var(--dsw-alias-bg-layer-1)',
      secondary: 'var(--dsw-alias-bg-module-platform)',
      tertiary: 'var(--dsw-alias-label-tertiary)',
      textPrimary: 'var(--dsw-alias-label-primary)',
      textSecondary: 'var(--dsw-alias-label-secondary)',
      textTertiary: 'var(--dsw-alias-label-tertiary)',
      disableThemeScrollbar: false,
    }),
    // light 变化时重建，确保滚动条等派生样式刷新。
    [light],
  )

  return (
    <div style={styles.root}>
      {truncated && <div style={styles.truncated}>{t('preview.truncated')}</div>}
      {isPdf ? (
        // 浏览器原生 PDF 查看器：离线、无测量 bug、无需 pdf.js worker。
        <iframe title={fileName} src={uri} style={styles.pdfFrame} />
      ) : (
        <>
          <style>{SCOPED_CSS}</style>
          <div className="dsh-preview" style={styles.viewer}>
            <DocViewer
              documents={documents}
              pluginRenderers={DocViewerRenderers}
              theme={theme}
              config={{
                header: { disableHeader: true },
                csvDelimiter: ',',
              }}
              style={{ height: '100%', width: '100%' }}
            />
          </div>
        </>
      )}
    </div>
  )
}

const styles: Record<string, CSSProperties> = {
  root: { position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', minHeight: 0 },
  truncated: {
    flex: 'none',
    padding: '6px 12px',
    fontSize: 12,
    color: 'var(--dsw-alias-state-warn-primary)',
    background: 'color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, transparent)',
    borderBottom: '1px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 30%, transparent)',
  },
  viewer: { flex: 1, minHeight: 0, position: 'relative', overflow: 'hidden' },
  pdfFrame: {
    flex: 1,
    minHeight: 0,
    width: '100%',
    border: 'none',
    background: 'var(--dsw-alias-bg-layer-1)',
  },
}
