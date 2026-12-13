# MD Studio

A calm, local-first Markdown reading and writing workspace for the desktop.

MD Studio opens an ordinary folder of `.md` files instead of an account. The desktop workspace is a three-column reading room: a library rail on the left, a centered editorial canvas in the middle, and an outline / backlinks inspector on the right. The first launch creates a sample vault in `Documents/MD Studio/Personal`.

![MD Studio desktop workspace](docs/screenshots/desktop.png)

![Mdedit in-place editing](docs/screenshots/mdedit.png)

## What is in this build

- **Local vault** — open any folder of Markdown files, or start with the bundled sample vault.
- **Four views** — rendered reading view, CodeMirror source editor, side-by-side split, and **Mdedit** in-place editing.
- **Adjustable reading width** — the default reading column is 880 px. Drag the vertical grip at the right edge of the rendered article to set the body width from 540 px to 1120 px. The width is remembered between launches; double-click the grip to reset to 880 px.
- **Folder workspace** — create folders, select a folder as the target for new notes, drag notes between folders or use the right-click **Move to folder…** action. Notes default to newest-edited first and can be reordered by dragging. Right-click a folder for new note/subfolder, rename, and empty-folder delete; right-click a note to delete it. Switch vaults from the **Personal** menu instead of being forced into an OS folder dialog.
- **Full-text search** — searches note bodies as well as titles and tags; empty searches show a clear reset action.
- **Themes** — Paper, Sepia, and Night palettes, remembered between launches; the custom title bar, quote surfaces, and Mermaid/Graphviz/markmap cards adapt to Night.
- **Resizable library** — drag the inner edge of the left library rail to set its width; the width and collapse state are remembered. The permanent right rail has been removed.
- **Settings** — bottom-left entry for the local vault location, reading font (Editorial / Humanist / System), body size (15–24 px), independent H1/H2/H3 sizes, and app info (version, build time, release date, GitHub link). **Open folder** launches the vault in Explorer.
- **Diagram viewer** — open Mermaid, Graphviz and markmap diagrams fullscreen, then zoom, reset, and drag to pan.
- **Quick emoji** — the smile button in the top bar inserts common status and heading emoji at the caret in Source, Split, or Mdedit.
- **Mdedit** — click prose, headings, lists, quotes, code, tables, or images directly in the reading column. Frontmatter and fence languages are preserved; tables are supported, while task lists, strikethrough, raw HTML, and footnotes stay in Source for safety. Code blocks get a highlighted preview and Mermaid/DOT/markmap blocks render inline with an edit toggle; `/` opens a block menu; pasted images go to `assets/`; `<br>` inside table cells renders as a real line break. Double-click a block or table cell for a frosted Markdown source popover near the pointer; double-click an image or a Mermaid/DOT/markmap block for a fullscreen zoom/pan viewer. Images also have a drag handle and store width as `{width=50%}`.
- **External links** — `http(s)` links in Rendered, Split, and Mdedit open in the system browser instead of navigating inside the app window.
- **Scrolling** — both the source editor and rendered view are independently scrollable, including long documents; the reading-width handle stays fixed at the viewport edge.
- **Floating page panel** — a page-level **Outline** button opens a floating panel with clickable headings plus the old backlinks and diagram-source details, so the right rail no longer takes reading space.
- **Syntax-highlighted code** — fenced `javascript`, `typescript`, `rust`, `python`, `bash`, `toml`, `yaml`, `json`, `sql`, `go`, `java`, `c/cpp`, `diff`, and more are highlighted with Prism. Every block has a language label and a copy button.
- **Mermaid, Graphviz and markmap** — ````mermaid`, ````dot` and ````markmap` fenced blocks render inline, with a diagram-source panel in the inspector and a fullscreen zoom/pan viewer. Mind maps use the `#` heading / nested list structure from markmap, support click-to-collapse nodes, use the vivid markmap palette, and render `> quoted reference` lines as muted italic subtext beneath the current node label.
- **Open local files** — drag a `.md` file into the window or use **Add “Open with MD Studio”** in Settings to add the app to the Windows Open-with/right-click menu. Command-line `"MD Studio.exe" note.md` opens a temporary copy outside the vault.
- **Cloud sharing (Markdown source)** — the toolbar **Share** button uploads the note’s Markdown to your share server, stores it in Aliyun OSS (or a local folder) and returns a private link such as `https://share.example.com/s/8f3c…`. The browser reader uses the same typography, Prism code blocks, Mermaid, Graphviz and markmap as the desktop. Links expire after 1 hour / 24 hours / 7 days, can be revoked, and optionally expose the original `.md` for download. Local images are not uploaded and appear as explicit placeholders. Setup: [`server/README.md`](server/README.md); design: [`docs/SHARING-CLOUD.md`](docs/SHARING-CLOUD.md).
- **Wiki links and backlinks** — `[[note-name]]` links open another note; the inspector lists incoming links.
- **Outline** — heading navigation generated from the document.
- **Autosave and local history** — edits are written back to plain `.md` files after a short debounce; `Ctrl/Cmd+S` saves immediately. Every note keeps its last 10 pre-save snapshots under the hidden vault `.mdstudio/backups/` folder, available from the note right-click menu → **Version history…**.
- **Readable by design** — bundled Newsreader editorial type, Source Sans 3 UI labels, JetBrains Mono source, and Microsoft YaHei for Chinese text, with teal and amber accents.

![Source and rendered split view](docs/screenshots/split.png)

![Night theme](docs/screenshots/night.png)

![Floating page outline](docs/screenshots/outline.png)

![Fullscreen diagram viewer](docs/screenshots/diagram-viewer.png)

![Workspace settings](docs/screenshots/settings.png)

![Folder actions menu](docs/screenshots/folder-menu.png)

![Syntax-highlighted code block](docs/screenshots/code.png)

![Chinese Microsoft YaHei and English Newsreader](docs/screenshots/fonts.png)

![Cloud share page rendered in the browser](docs/screenshots/share-page.png)

![Share dialog with a ready link](docs/screenshots/share-dialog.png)

![Markmap mind map inside Mdedit](docs/screenshots/markmap.png)

## Download

Windows x64 portable build: [MD Studio v0.4.12](https://github.com/so2bin/mdstudio/releases/tag/v0.4.12). The zip includes `MD Studio.exe` and `WebView2Loader.dll`; unzip and run the executable.

**Android preview APK:** [MD-Studio-Android-Preview-0.4.7-release.apk](https://github.com/so2bin/mdstudio/releases/download/v0.4.7/MD-Studio-Android-Preview-0.4.7-release.apk). This is a phone experience build of the web UI with the sample vault; native Android file access is not wired yet. Browser preview: https://so2bin.github.io/mdstudio/. See [`android-preview/README.md`](android-preview/README.md).

Cloud sharing deployment: see [`docs/DEPLOY-ALIYUN-FC.md`](docs/DEPLOY-ALIYUN-FC.md) (Aliyun FC + private OSS + GitHub Pages reader, no ECS/domain).

## Status

This is the **PC desktop implementation** of the Stitch design draft. The design and architecture notes live in [`docs/DESIGN.md`](docs/DESIGN.md) and [`design/stitch/`](design/stitch/).

Implemented: local folder vault, source/rendered/split editor, independent scrolling, folder creation/rename/delete, note drag-and-drop, note/folder context menus, vault switcher, Paper/Sepia/Night themes, Mermaid, Graphviz, markmap mind maps, fullscreen diagram viewer, cloud sharing with expiry/revoke, collapsible panels, settings, outline, backlinks, wiki links, adjustable reading width, autosave, sample vault.

**Mdedit** is an MVP ProseMirror editor; its data flow, limitations, and next phases are documented in [`docs/MDEDIT.md`](docs/MDEDIT.md). Rich GFM blocks and rendered diagram node views are planned next.

Remote **vault sync** is not enabled in this build: the UI reports **Local vault** rather than pretending a remote sync is active. The planned storage and sync design is documented in [`docs/DESIGN.md`](docs/DESIGN.md).

**Cloud sharing is implemented** as a separate service in [`server/`](server/): the desktop uploads the Markdown source, the service stores it in Aliyun OSS (or a local folder) and serves a read-only browser page on your domain. Design and limitations: [`docs/SHARING-CLOUD.md`](docs/SHARING-CLOUD.md). To use it, start the service and paste its URL into **Settings → Cloud sharing**.

## Run from source

Requirements:

- Windows 10/11 with the WebView2 runtime (or the equivalent WebKitGTK on Linux / WKWebView on macOS)
- Rust 1.90+ and Cargo
- A C toolchain for the Tauri build target

```powershell
cd app/src-tauri
cargo build --release
```

The executable is at `app/src-tauri/target/release/mdstudio.exe`.

For a Windows GNU build, copy `WebView2Loader.dll` next to the executable:

```powershell
Copy-Item target/release/WebView2Loader.dll target/release/
```

For a normal development run:

```powershell
cargo run
```

Set `MDSTUDIO_VAULT` to open a specific folder at startup:

```powershell
$env:MDSTUDIO_VAULT = "C:\Users\you\Notes\Personal"
cargo run
```

The frontend is plain HTML/CSS/JS and is served directly by Tauri from `app/ui/`. To preview it in a browser, serve that folder with any static server; a mock vault is built into `app/ui/app.js`.

## Run the share service

The sharing backend is a dependency-free Node.js service in [`server/`](server/):

```powershell
cd server
$env:SHARE_STORAGE = "local"        # or "oss"
$env:PORT = "8790"
$env:SHARE_BASE_URL = "http://127.0.0.1:8790"
node src/server.mjs
```

Then set the same URL in **Settings → Cloud sharing** and use the toolbar **Share** button. For Aliyun OSS, domain and deployment details, see [`server/README.md`](server/README.md).

## Mdedit bundle

The Mdedit editor is a ProseMirror bundle committed at `app/ui/vendor/mdedit.js`. Rebuild it after changing `mdedit/src/editor.js`:

```powershell
cd mdedit
npm install
npm run build
```

## Repository layout

```text
app/
  ui/              # static frontend: HTML, CSS, JS, vendored libraries
  src-tauri/       # Tauri 2 Rust shell and vault commands
server/            # Node share service: OSS/local storage + browser reader
docs/
  DESIGN.md        # architecture, storage and sync design
  SHARING-CLOUD.md # cloud sharing: Markdown upload + browser reader
  HARMONYOS.md     # mobile research notes (Android is the v1 mobile target)
design/stitch/     # exported Stitch screens and design system
```

## Design

The visual system comes from a Stitch draft: warm paper `#F7F3EA`, ink `#1E1C19`, teal `#2F6F62`, amber `#C98B3A`; Cormorant for reading, Lato for UI, Red Hat Mono for source. See [`design/stitch/README.md`](design/stitch/README.md) and [`design/stitch/stitch_md_studio_markdown_editor/md_studio_design_system.md`](design/stitch/stitch_md_studio_markdown_editor/md_studio_design_system.md).

## 中文说明

MD Studio 是一个本地优先的 Markdown 阅读与写作桌面应用。它直接打开磁盘上的 `.md` 文件夹，不绑定账号；支持源码编辑、渲染阅读、左右分栏、代码块语法高亮，以及 Mermaid / Graphviz / markmap 图表。markmap 用 `#` 标题和嵌套列表描述脑图，例如：

````markdown
```markmap
# 中心主题
## 分支一
- 要点 A
- 要点 B
```
````

渲染阅读时，正文右侧有一条竖向拖拽把手：拖动即可调整主体宽度（540–1120 px，默认 880 px），松开后自动记住，双击恢复 880 px。中文改用微软雅黑，英文正文/标题使用本地内置的 Newsreader，界面使用 Source Sans 3，代码使用 JetBrains Mono。这一版还加入了 Paper / Sepia / Night 主题切换、文件夹新建、笔记拖拽移动、右键删除、Vault 切换菜单，并修复了长文档在源码与渲染视图中的滚动问题。

**云端分享**已经实现：工具栏的分享按钮会把当前笔记的 Markdown 原文上传到自建分享服务，存入阿里云 OSS（开发时可存本地目录），并生成 `https://你的域名/s/<id>` 形式的只读链接。浏览器页面复用应用同一套排版、代码高亮、Mermaid / Graphviz / markmap 渲染；链接可选 1 小时 / 24 小时 / 7 天过期，可随时撤销，也可选择允许下载原始 `.md`。本地图片暂不上传，页面会显示明确的“未包含图片”占位。服务端配置和 OSS 部署见 [`server/README.md`](server/README.md)，设计说明见 [`docs/SHARING-CLOUD.md`](docs/SHARING-CLOUD.md)。

远程 Vault 同步、移动端和协作编辑尚未启用。设计文档在 [`docs/DESIGN.md`](docs/DESIGN.md)。

## Credits

Sample photograph by Nick Morrison on Unsplash. See [`CREDITS.md`](CREDITS.md) for the full list, including vendored frontend libraries.

## License

MIT. See [`LICENSE`](LICENSE).



