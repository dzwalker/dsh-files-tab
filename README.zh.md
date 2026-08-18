# dsh-files-tab

一个 [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness) 插件：在会话视图里加一个**「文件」tab**，让你不离开对话就能打开、阅读、编辑工作区文件。

> English docs: [README.md](./README.md).

## 功能

- 会话视图里的**「文件」tab**，多文档 **chip**（打开 / 切换 / 关闭，脏标记）。状态**按会话隔离**。
- **打开方式**，按文件类型自动选择：
  - **阅读** —— Markdown 渲染 + 可收起的**目录（TOC）**。目录支持**逐节点折叠/展开**与 `1 | 2 | 3 | a` **层级按钮**（展开到第 1/2/3 级，或 `a` 全部展开）；点击**直接跳转**（无滚动动画）。相对路径的**内联图片**（相对 Markdown 文件所在目录解析）从沙箱读出渲染。
  - **编辑** —— [Monaco](https://microsoft.github.io/monaco-editor/) 语法高亮；代码/其它文本文件的默认（且唯一）模式。Markdown 可在阅读/编辑间切换。
  - **预览** —— 二进制/富文件（图片、`pdf`、`csv`、视频）的统一预览。全程本地：字节经会话沙箱读出为 blob URL，不上传任何云端。PDF 用浏览器原生查看器，pdf.js worker 构建期内联以支持离线。
- **外部改动检测**：已打开文件在磁盘上被改动（如被对话修改）时，工具条提示并提供一键**重新载入**（有未保存改动时给出冲突文案）；后台有更新的文档在 chip 上标记。
- **工具条**：模式切换（分段控件）、保存（`Ctrl/Cmd+S`）、脏标记。
- **打开文件弹窗**：以**目录树**（懒加载）浏览工作区，或输入**文件名搜索**；也可直接输入路径打开。
- **沙箱感知**：读 / 写 / 列目录 / 搜索 / 读字节都按调用**会话的工作区 cwd** 解析，并遵循其沙箱策略。
- **主题自适应**（明 / 暗，走 DSH design token）+ **国际化**（English / 简体中文，跟随 DSH 语言设置）。

## 包结构

| 包 | 半 | 说明 |
| --- | --- | --- |
| `@dzwalker/dsh-host-files` | Host | `files` 服务：`readFile` / `readBytes` / `saveFile` / `listDir` / `searchFiles` Remote。 |
| `@dzwalker/dsh-client-ui-files` | Client | 浏览器端「文件」tab UI。 |

## 环境要求

- DeepSeek Harness `^0.1.0-rc.5`。
- DSH **web** profile（tab 注册在 `conversation.view`）。

## 安装

把两个包装进你的 DSH profile，再加入装配。

```sh
# 在你的 DSH profile 目录下
pnpm add @dzwalker/dsh-host-files @dzwalker/dsh-client-ui-files
```

在 profile 的 `cordis.patch.yml` 里加入（或 `dsh web --patch examples/cordis.yml`）：

```yaml
- insert:
    - id: files-host
      name: '@dzwalker/dsh-host-files'
    - id: files
      name: '@dzwalker/dsh-client-ui-files'
```

重启 web 服务，「文件」tab 会出现在 对话 / 轨迹 旁边。

## 使用

- 打开「文件」tab → 点 **打开文件**（或 **＋ 打开…** chip）浏览/搜索工作区。
- Markdown 默认阅读模式；用工具条切到编辑。
- 编辑后 **保存**（`Ctrl/Cmd+S`），未保存时 chip 上有圆点。

## 已知限制

- Monaco **不启用语言 worker**：有编辑 + 语法高亮，但没有 IntelliSense / 校验。这样单文件 bundle 才能自包含。
- client bundle 较大（~5 MB，内联了 Monaco）；只加载一次并被缓存。
- 保存走**会话**沙箱策略；写允许范围外的路径会被 DSH 拒绝。
- **「在对话里点击路径打开文件」本次未包含**：它需要 DSH 会话视图提供一个尚未合并到上游的扩展点。见 [路线图](#路线图)。

## 路线图

- 在对话里点击文件路径 / 产物文件名，在「文件」tab 打开（依赖 `@deepseek-ai/dsh-client-ui-conversation` 上游提供 `openFile` 扩展点）。

## 从源码构建

> **npm 上发布的包已经带好了预构建的 `lib/` 产物**（含生成的 Typert Remote 契约，以及内联了
> Monaco 的 `client.js`）。使用者**无需构建**——直接 `pnpm add` 两个包即可（见[安装](#安装)）。

从源码构建有一个前提。Host 半用 `@deepseek-ai/dsh-typert-generator` 生成 Typert Remote
契约（`typert.host.js` / `typert.remote-client.js`），而该生成器目前只有**在 DSH monorepo
工作区内**运行时才能识别 `@deepseek-ai/dsh-typert-protocol` 的标记（那里它是源码包）。脱离
monorepo 时生成器会静默产出空的 Remote 产物，所以在本仓库单独跑 `pnpm run build` 还无法产出
完整、自洽的 Host bundle。

在 DSH 提供独立的 out-of-tree 插件 SDK 之前，发布产物的做法是：把这两个包作为 workspace 包
加进一个 DSH monorepo 检出，跑 monorepo 的 `build:lib:host` / `build:lib:client`，再把生成的
`lib/` 从本仓库发布。**本仓库是源码与发布主场**，monorepo 只是构建宿主。

本仓库的构建脚本按包分别跑 `tsdown`（`build:host` / `build:client`），结构是对的；
脱离 monorepo 时唯一缺的就是生成的 Host Typert 契约。

单独**类型检查**在 Host Typert 契约存在后可用——因为 Client 半 import
`@dzwalker/dsh-host-files/remote`（即 `lib/typert.remote-client.d.ts`）。所以要么：

```sh
pnpm install
pnpm run build:host   # 产出 lib/index.js（Typert 契约只有在 monorepo 内才会生成）
pnpm run typecheck    # 只要 lib/typert.remote-client.d.ts 在位就通过
```

要么先把预构建的 Host `lib/`（比如从某个 release 拷来）放到位，再 `pnpm run typecheck`。

## 许可

MIT © dzwalker
