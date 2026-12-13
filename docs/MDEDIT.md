# Mdedit: in-place editing in the rendered view

Status: **MVP shipped in v0.4.13**. The editor is a bundled ProseMirror view that parses and serializes Markdown; Markdown remains the only persisted format.

## What ships now

- A fourth view mode, **Mdedit**, next to Source / Rendered / Split.
- Click a paragraph, heading, list item, quote, code block, or image in the reading column and edit in place.
- Bold, italic, inline code, undo/redo, and standard Markdown block editing shortcuts.
- Frontmatter is stripped before editing and prepended byte-for-byte on save.
- Fenced code language is preserved, including `mermaid` and `dot` fences. Code blocks get a highlighted preview with Edit/Copy controls; Mermaid, DOT and markmap blocks render a live preview with an Open fullscreen button.
- GFM tables parse and serialize back to Markdown pipe tables; slash-menu insertion creates a 3×3 table. In a cell, Enter adds a row and Ctrl/Cmd+Enter inserts a soft line break. Literal `<br>`/`<br/>` inside a cell is converted to a ProseMirror hard break and serialized back as `<br>`. Tables nested in lists and blockquotes keep the surrounding prefix/indentation on every row and do not inject blockquote markers into cells. Cell text before a `<br/>` is no longer duplicated when the cell is reparsed.
- A slash menu inserts headings, lists, quotes, code blocks, tables, and dividers.
- Pasted/dropped image files are written to the vault `assets/` folder and inserted as Markdown images. Images have a drag-resize handle and store width as `{width=50%}`; double-clicking an image opens the fullscreen zoom/pan viewer instead of the source popover.
- Double-clicking a block or table cell opens an editable Markdown Source popover; Apply replaces only that block/cell.
- Images resolve through the existing Rust `read_asset` command, so they work from a local vault.
- The existing autosave (`save_note`), dirty/save-status UI, word count, outline, reading width, themes, and reading-font settings all continue to work.
- Unsupported constructs are blocked with a clear message instead of risking data loss:
  - task lists
  - strikethrough
  - footnotes
  - raw HTML blocks

For those notes, Source remains the safe editor.

## Why ProseMirror

The previous research compared four approaches:

1. **contenteditable per block + Turndown** — fast to demo, but fragile around lists, tables, code fences, IME, and source ranges. Rejected for production.
2. **ProseMirror + Markdown schema** — robust editing model and undo/selection, but needs a bundler and a Markdown parser/serializer.
3. **Milkdown** (ProseMirror + remark) — Markdown-native, good long-term fit, but a larger integration and custom node views.
4. **CodeMirror live preview** — lower risk, but not true rendered editing.

The MVP uses the middle path: **ProseMirror with `prosemirror-markdown`**. It is much smaller than a full Milkdown integration, preserves the existing CodeMirror source mode, and keeps the Markdown file canonical.

## Data flow

```
.md file
  |
  +-- read_note
  |
  +-- split YAML frontmatter (kept as an opaque prefix)
  |
  +-- defaultMarkdownParser.parse(body)
  |
  +-- ProseMirror EditorState / EditorView
  |
  +-- defaultMarkdownSerializer.serialize(doc)
  |
  +-- frontmatter + body
  |
  +-- debounced save_note
```

The editor is not a second source of truth. Each transaction serializes back to Markdown and updates the same `state.content` used by Source/Split/Rendered.

## Switching modes

- Entering Mdedit: save pending edits, strip frontmatter, check for unsupported constructs, parse the body, mount the editor.
- Leaving Mdedit: serialize the document (only if it changed), update CodeMirror, then render the target mode.
- Opening another note while Mdedit is active: save, destroy the old editor, mount the new note.
- A failed save keeps the note dirty and blocks note switching, reusing the existing `ensureSaved` guard.

## Current limitations

- Task lists, strikethrough, footnotes, and raw HTML are guarded, not supported.
- Table alignment markers are normalized away by the Markdown serializer.
- Mermaid, DOT and markmap blocks render as node views; their fullscreen viewer is available from the block header.
- Code blocks are editable via an Edit toggle; the read-only preview is syntax-highlighted with Prism.
- Wiki links remain plain text while editing; Rendered still resolves them.
- The slash menu covers block creation; there is no block drag handle or selection toolbar yet.
- Image paste/drop has basic flow; progress and drag-over feedback are future polish.

## Next phases

1. **Task lists, strikethrough, and footnotes** in the GFM schema.
2. **Table cell alignment and richer table editing** (row/column commands, alignment preservation).
3. **Image paste/drop polish**: progress, type validation, and drag-over feedback.
4. **Milkdown evaluation** if collaboration, block handles, or richer Markdown extensions become necessary.

## Verification checklist

- Open a note with frontmatter, Chinese text, lists, quotes, code fences, and an image.
- Edit several blocks, switch to Source, confirm frontmatter and fenced language are intact.
- Confirm the file on disk is still ordinary Markdown readable by an external editor.
- Test unsupported note -> Mdedit shows the guard message and stays in Source.
- Test save failure -> content remains in the editor and note switching is blocked.
- Test Chinese IME composition and undo/redo.


## Source-on-click evaluation

A single click in Mdedit is first a caret-placement gesture. Replacing the rendered block with raw Markdown on every click would conflict with that primary action: it would break reading flow, cause accidental syntax edits, disturb table cell selection, and fight with the slash menu and link clicks. The current build therefore implements source editing on **double-click**, not single-click.

The implemented interaction is a **source peek**, not a full mode switch:

- `Alt+Click` (or double-click) on a block or table cell opens a small Markdown source popover.
- The popover is editable and applies back to that block/cell with an explicit Apply action.
- Single-click continues to place the caret and edit rendered text.
- A `</>` action can later be added to the block chrome for discoverability.

This preserves the WYSIWYG contract while giving precise source editing exactly where it is needed.
