# Changelog

## 0.2.0 (2026-08-18)

Feature release.

- **Unified preview** for binary / rich files (images `png/jpg/gif/bmp/webp/tiff`,
  `pdf`, `csv`, video `mp4/webm/…`): opens in a dedicated Preview mode. Fully local
  — reads bytes through the session sandbox into a blob URL, nothing is uploaded.
  PDF uses the browser's native viewer (`<iframe>`); the pdf.js worker is inlined at
  build time so it works offline.
- **Inline images in Markdown Read mode**: relative image paths (e.g.
  `images/x/y.png`, resolved against the Markdown file's directory) now render inline
  via the host `readBytes` remote → blob URL, with loading / failure placeholders.
  (The base Markdown renderer only supports absolute HTTP(S) images.)
- **Collapsible TOC** with per-node expand/collapse and a `1 | 2 | 3 | a` level bar
  (expand to level 1/2/3, or `a` for all). TOC clicks jump instantly (no smooth scroll).
- **External-change detection**: when an open file is modified outside the tab (e.g.
  by the conversation), the toolbar shows a "file changed" hint with one-click Reload;
  conflict wording when there are unsaved local edits.
- New host remote `readBytes` (base64 + MIME) backing preview and inline images.

## 0.1.0 (2026-08-18)

First public release.

- Conversation **Files** tab with multi-document chips (session-scoped).
- Markdown **Read** mode (rendered + collapsible TOC) and **Edit** mode (Monaco);
  non-Markdown files open directly in Edit mode.
- Toolbar with mode switch, save (Ctrl/Cmd+S), and dirty indicator.
- **Open file** dialog: workspace directory tree (lazy) + filename search.
- Read/write/list/search go through the session workspace sandbox.
- Theme-adaptive (light/dark via DSH tokens) and i18n (zh / en).
