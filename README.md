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
- **Themes** — Paper, Sepia, and Night palettes, remembered between launches; the custom title bar, quote surfaces, and Mermaid/Graphviz cards adapt to Night.
- **Resizable library** — drag the inner edge of the left library rail to set its width; the width and collapse state are remembered. The permanent right rail has been removed.
- **Settings** — bottom-left entry for the local vault location, reading font (Editorial / Humanist / System), body size (15–24 px), independent H1/H2/H3 sizes, and app info (version, build time, release date, GitHub link). **Open folder** launches the vault in Explorer.
- **Diagram viewer** — open Mermaid and Graphviz diagrams fullscreen, then zoom, reset, and drag to pan.
- **Quick emoji** — the smile button in the top bar inserts common status and heading emoji at the caret in Source, Split, or Mdedit.
- **Mdedit** — click prose, headings, lists, quotes, code, tables, or images directly in the reading column. Frontmatter and fence languages are preserved; tables are supported, while task lists, strikethrough, raw HTML, and footnotes stay in Source for safety. Code blocks get a highlighted preview and Mermaid/DOT blocks render inline with an edit toggle; `/` opens a block menu; pasted images go to `assets/`; `<br>` inside table cells renders as a real line break. Double-click a block or table cell for a frosted Markdown source popover near the pointer; double-click an image or a Mermaid/DOT block for a fullscreen zoom/pan viewer. Images also have a drag handle and store width as `{width=50%}`.
- **External links** — `http(s)` links in Rendered, Split, and Mdedit open in the system browser instead of navigating inside the app window.
- **Scrolling** — both the source editor and rendered view are independently scrollable, including long documents; the reading-width handle stays fixed at the viewport edge.
- **Floating page panel** — a page-level **Outline** button opens a floating panel with clickable headings plus the old backlinks and diagram-source details, so the right rail no longer takes reading space.
- **Syntax-highlighted code** — fenced `javascript`, `typescript`, `rust`, `python`, `bash`, `toml`, `yaml`, `json`, `sql`, `go`, `java`, `c/cpp`, `diff`, and more are highlighted with Prism. Every block has a language label and a copy button.
- **Mermaid and Graphviz** — ````mermaid` and ````dot` fenced blocks render inline, with a diagram-source panel in the inspector and a fullscreen zoom/pan viewer.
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

## Download

Windows x64 portable build: [MD Studio v0.3.3](https://github.com/so2bin/mdstudio/releases/tag/v0.3.3). The zip includes `MD Studio.exe` and `WebView2Loader.dll`; unzip and run the executable.

## Status

This is the **PC desktop implementation** of the Stitch design draft. The design and architecture notes live in [`docs/DESIGN.md`](docs/DESIGN.md) and [`design/stitch/`](design/stitch/).

Implemented: local folder vault, source/rendered/split editor, independent scrolling, folder creation/rename/delete, note drag-and-drop, note/folder context menus, vault switcher, Paper/Sepia/Night themes, Mermaid, Graphviz, fullscreen diagram viewer, collapsible panels, settings, outline, backlinks, wiki links, adjustable reading width, autosave, sample vault.

**Mdedit** is an MVP ProseMirror editor; its data flow, limitations, and next phases are documented in [`docs/MDEDIT.md`](docs/MDEDIT.md). Rich GFM blocks and rendered diagram node views are planned next.

Not enabled in this build: S3 / OSS remote sync, encrypted revision manifests, mobile clients, and collaborative editing. The UI currently reports **Local vault** rather than pretending a remote sync is active. The planned storage and sync design is documented in [`docs/DESIGN.md`](docs/DESIGN.md).

**Sharing is design-only in this build.** The chosen file-level cloud sharing design is in [`docs/SHARING-CLOUD.md`](docs/SHARING-CLOUD.md); the broader portable HTML / Wi-Fi-QR / cloud comparison is in [`docs/SHARING.md`](docs/SHARING.md).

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
docs/
  DESIGN.md        # architecture, storage and sync design
  HARMONYOS.md     # mobile research notes (Android is the v1 mobile target)
design/stitch/     # exported Stitch screens and design system
```

## Design

The visual system comes from a Stitch draft: warm paper `#F7F3EA`, ink `#1E1C19`, teal `#2F6F62`, amber `#C98B3A`; Cormorant for reading, Lato for UI, Red Hat Mono for source. See [`design/stitch/README.md`](design/stitch/README.md) and [`design/stitch/stitch_md_studio_markdown_editor/md_studio_design_system.md`](design/stitch/stitch_md_studio_markdown_editor/md_studio_design_system.md).

## 中文说明

MD Studio 是一个本地优先的 Markdown 阅读与写作桌面应用。它直接打开磁盘上的 `.md` 文件夹，不上传、不绑定账号；支持源码编辑、渲染阅读、左右分栏、代码块语法高亮，以及 Mermaid / Graphviz 图表。

渲染阅读时，正文右侧有一条竖向拖拽把手：拖动即可调整主体宽度（540–1120 px，默认 880 px），松开后自动记住，双击恢复 880 px。中文改用微软雅黑，英文正文/标题使用本地内置的 Newsreader，界面使用 Source Sans 3，代码使用 JetBrains Mono。这一版还加入了 Paper / Sepia / Night 主题切换、文件夹新建、笔记拖拽移动、右键删除、Vault 切换菜单，并修复了长文档在源码与渲染视图中的滚动问题。

当前版本聚焦 PC 桌面端，S3 / OSS 同步、移动端和协作编辑尚未启用。设计文档在 [`docs/DESIGN.md`](docs/DESIGN.md)。

## Credits

Sample photograph by Nick Morrison on Unsplash. See [`CREDITS.md`](CREDITS.md) for the full list, including vendored frontend libraries.

## License

MIT. See [`LICENSE`](LICENSE).



