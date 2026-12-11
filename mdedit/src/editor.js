import { EditorState, Plugin, TextSelection } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { history, undo, redo } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import { baseKeymap, setBlockType, toggleMark, wrapIn } from "prosemirror-commands";
import { liftListItem, sinkListItem, splitListItem, wrapInList } from "prosemirror-schema-list";
import { Fragment, Schema } from "prosemirror-model";
import MarkdownIt from "markdown-it";
import {
  MarkdownParser,
  MarkdownSerializer,
  defaultMarkdownParser,
  defaultMarkdownSerializer,
  schema as baseSchema,
} from "prosemirror-markdown";
import { addRowAfter, isInTable, tableEditing, tableNodes } from "prosemirror-tables";
import { inputRules, textblockTypeInputRule, wrappingInputRule } from "prosemirror-inputrules";

const tableSpecs = tableNodes({
  tableGroup: "block",
  cellContent: "inline*",
  cellAttributes: {},
});
const baseImage = baseSchema.spec.nodes.get("image");
const imageSpec = {
  ...baseImage,
  attrs: {
    ...(baseImage.attrs || {}),
    width: { default: "" },
  },
};
const schema = new Schema({
  nodes: baseSchema.spec.nodes.update("image", imageSpec).append(tableSpecs),
  marks: baseSchema.spec.marks,
});

const markdownIt = new MarkdownIt("default", { html: false, linkify: false, breaks: false });
const parser = new MarkdownParser(schema, markdownIt, {
  ...defaultMarkdownParser.tokens,
  table: { block: "table" },
  thead: { ignore: true },
  tbody: { ignore: true },
  tr: { block: "table_row" },
  th: { block: "table_header" },
  td: { block: "table_cell" },
});

const serializeCell = (state, cell) => {
  const oldDelim = state.delim;
  state.delim = "";
  const start = state.out.length;
  state.renderInline(cell);
  const text = state.out.slice(start);
  state.out = state.out.slice(0, start);
  state.delim = oldDelim;
  return text.replace(/\|/g, "\\|").replace(/\n+/g, " ").trim();
};

const serializer = new MarkdownSerializer({
  ...defaultMarkdownSerializer.nodes,
  image(state, node) {
    const width = node.attrs.width && /^\d{1,3}%$/.test(node.attrs.width) ? `{width=${node.attrs.width}}` : "";
    state.append("![" + state.esc(node.attrs.alt || "") + "](" + node.attrs.src.replace(/[\(\)]/g, "\\$&") +
      (node.attrs.title ? ' "' + node.attrs.title.replace(/"/g, '\\"') + '"' : "") + ")" + width);
  },
  hard_break(state, node, parent, index) {
    if (parent.type.name === "table_cell" || parent.type.name === "table_header") {
      state.append("<br/>");
      return;
    }
    for (let i = index + 1; i < parent.childCount; i++) {
      if (parent.child(i).type !== node.type) {
        state.write("\\\n");
        return;
      }
    }
    state.write("  \n");
  },
  table(state, node) {
    const rows = [];
    node.forEach((row) => {
      const cells = [];
      row.forEach((cell) => cells.push(serializeCell(state, cell)));
      rows.push(cells);
    });
    if (!rows.length) return;
    state.ensureNewLine();
    state.write("");
    if (state.out && !state.out.endsWith("\n\n")) state.out += "\n";
    const prefix = state.delim || "";
    const writeLine = (line) => {
      state.out += prefix + line + "\n";
      state.startOfLine = true;
    };
    const width = Math.max(...rows.map((row) => row.length));
    const padded = rows.map((row) => {
      while (row.length < width) row.push("");
      return row;
    });
    writeLine(`| ${padded[0].join(" | ")} |`);
    writeLine(`| ${padded[0].map(() => "---").join(" | ")} |`);
    for (let i = 1; i < padded.length; i++) writeLine(`| ${padded[i].join(" | ")} |`);
    state.closed = node;
  },
}, defaultMarkdownSerializer.marks);

const serializeCellSource = (cell) => {
  const table = schema.nodes.table.create(null, [schema.nodes.table_row.create(null, [cell])]);
  const markdown = serializer.serialize(schema.nodes.doc.create(null, [table]));
  const line = markdown.split("\n").find((part) => part.trim().startsWith("|")) || "";
  return line.trim().replace(/^\|\s?/, "").replace(/\s?\|$/, "").trim();
};

let view = null;
let changeHandler = null;
let resolveImage = null;
let editorOptions = {};
let slashController = null;
let sourcePeekController = null;

const markdownBlockFallback = new Plugin({
  appendTransaction(transactions, _oldState, newState) {
    if (!transactions.some((tr) => tr.docChanged)) return null;
    const matches = [];
    newState.doc.descendants((node, pos, parent) => {
      if (node.type.name !== "paragraph" || !node.isTextblock) return;
      if (parent && parent.type.name === "list_item") return;
      const rule = [
        { re: /^(#{1,6})[\s\u3000]+/, kind: "heading" },
        { re: /^([-+*])[\s\u3000]+/, kind: "bullet" },
        { re: /^(\d+)\.[\s\u3000]+/, kind: "ordered" },
        { re: /^>[\s\u3000]+/, kind: "quote" },
      ].find((item) => item.re.test(node.textContent));
      if (!rule) return;
      const match = rule.re.exec(node.textContent);
      if (!match || node.content.size <= match[0].length) return;
      matches.push({ pos, node, prefix: match[0].length, kind: rule.kind, match });
    });
    if (!matches.length) return null;
    const tr = newState.tr;
    for (const item of matches.reverse()) {
      const content = item.node.content.cut(item.prefix);
      const paragraph = schema.nodes.paragraph.create(null, content);
      let replacement;
      if (item.kind === "heading") {
        replacement = schema.nodes.heading.create({ level: item.match[1].length }, content);
      } else if (item.kind === "bullet") {
        replacement = schema.nodes.bullet_list.create(null, schema.nodes.list_item.create(null, paragraph));
      } else if (item.kind === "ordered") {
        replacement = schema.nodes.ordered_list.create(
          { order: Number(item.match[1]) || 1 },
          schema.nodes.list_item.create(null, paragraph),
        );
      } else {
        replacement = schema.nodes.blockquote.create(null, paragraph);
      }
      tr.replaceWith(item.pos, item.pos + item.node.nodeSize, replacement);
    }
    return tr;
  },
});

const createState = (doc) =>
  EditorState.create({
    doc,
    plugins: [
      history(),
      tableEditing(),
      markdownBlockFallback,
      inputRules({
        rules: [
          wrappingInputRule(/^\s*([-+*])\s$/, schema.nodes.bullet_list),
          wrappingInputRule(/^(\d+)\.\s$/, schema.nodes.ordered_list, (match) => ({ order: Number(match[1]) || 1 })),
          wrappingInputRule(/^>\s$/, schema.nodes.blockquote),
          textblockTypeInputRule(/^(#{1,6})[\s\u3000]$/, schema.nodes.heading, (match) => ({ level: match[1].length })),
          textblockTypeInputRule(/^```[\s\u3000]$/, schema.nodes.code_block, () => ({ params: "" })),
        ],
      }),
      keymap({
        "Enter": splitListItem(schema.nodes.list_item),
        "Tab": sinkListItem(schema.nodes.list_item),
        "Shift-Tab": liftListItem(schema.nodes.list_item),
        "Mod-z": undo,
        "Shift-Mod-z": redo,
        "Mod-y": redo,
        "Mod-b": toggleMark(schema.marks.strong),
        "Mod-i": toggleMark(schema.marks.em),
        "Mod-`": toggleMark(schema.marks.code),
      }),
      keymap(baseKeymap),
    ],
  });

const imageView = (node, view, getPos) => {
  const wrap = document.createElement("span");
  wrap.className = "mdedit-image-wrap";
  const img = document.createElement("img");
  img.className = "mdedit-image";
  img.alt = node.attrs.alt || "";
  img.title = node.attrs.title || "";
  img.draggable = false;
  const handle = document.createElement("button");
  handle.type = "button";
  handle.className = "mdedit-image-handle";
  handle.title = "Drag to resize image width";
  handle.setAttribute("aria-label", "Resize image width");
  handle.textContent = "↔";
  wrap.append(img, handle);
  let current = node.attrs.src;
  let width = node.attrs.width || "";
  const applyWidth = (value) => {
    width = /^\d{1,3}%$/.test(value || "") ? value : "";
    wrap.style.width = width;
    img.style.width = width ? "100%" : "";
    handle.dataset.width = width || "100%";
  };
  applyWidth(width);
  const load = async (src) => {
    if (!src) return;
    if (resolveImage) {
      try {
        const data = await resolveImage(src);
        if (data) {
          img.src = data;
          return;
        }
      } catch {
        // Fall back to the raw source below.
      }
    }
    img.src = src;
  };
  load(current);

  const startResize = (event) => {
    event.preventDefault();
    event.stopPropagation();
    const editorRect = view.dom.getBoundingClientRect();
    const onMove = (moveEvent) => {
      const percent = Math.max(20, Math.min(100, Math.round(((moveEvent.clientX - editorRect.left) / editorRect.width) * 100)));
      wrap.style.width = `${percent}%`;
      img.style.width = "100%";
      handle.dataset.width = `${percent}%`;
      handle.textContent = `${percent}%`;
    };
    const onEnd = (endEvent) => {
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", onEnd);
      handle.removeEventListener("pointercancel", onEnd);
      wrap.classList.remove("resizing");
      const percent = Math.max(20, Math.min(100, Math.round(((endEvent.clientX - editorRect.left) / editorRect.width) * 100)));
      const pos = typeof getPos === "function" ? getPos() : null;
      if (typeof pos === "number") {
        view.dispatch(view.state.tr.setNodeMarkup(pos, null, { ...view.state.doc.nodeAt(pos).attrs, width: `${percent}%` }));
      }
      handle.textContent = "↔";
      applyWidth(`${percent}%`);
    };
    wrap.classList.add("resizing");
    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", onEnd);
    handle.addEventListener("pointercancel", onEnd);
    handle.setPointerCapture(event.pointerId);
  };
  handle.addEventListener("pointerdown", startResize);

  return {
    dom: wrap,
    update(updated) {
      if (updated.type.name !== "image") return false;
      img.alt = updated.attrs.alt || "";
      img.title = updated.attrs.title || "";
      applyWidth(updated.attrs.width || "");
      if (updated.attrs.src !== current) {
        current = updated.attrs.src;
        load(current);
      }
      return true;
    },
    stopEvent(event) {
      return event.target === handle;
    },
    ignoreMutation() {
      return true;
    },
  };
};

const escapeHtml = (value) =>
  String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

const codeBlockView = (node, view, getPos) => {
  let current = node;
  let editing = false;
  let renderToken = 0;
  const dom = document.createElement("div");
  dom.className = "mdedit-code-block";
  const head = document.createElement("div");
  head.className = "mdedit-code-head";
  const label = document.createElement("span");
  label.className = "mdedit-code-label";
  const actions = document.createElement("span");
  actions.className = "mdedit-code-actions";
  const editBtn = document.createElement("button");
  editBtn.type = "button";
  editBtn.textContent = "Edit";
  const copyBtn = document.createElement("button");
  copyBtn.type = "button";
  copyBtn.textContent = "Copy";
  const fullBtn = document.createElement("button");
  fullBtn.type = "button";
  fullBtn.textContent = "Open";
  fullBtn.hidden = true;
  actions.append(editBtn, copyBtn, fullBtn);
  head.append(label, actions);

  const preview = document.createElement("div");
  preview.className = "mdedit-code-preview";
  const sourceWrap = document.createElement("pre");
  sourceWrap.className = "mdedit-code-source-wrap";
  const code = document.createElement("code");
  code.className = "mdedit-code-source";
  sourceWrap.append(code);
  sourceWrap.hidden = true;
  dom.append(head, preview, sourceWrap);

  const language = () => {
    const params = String(current.attrs.params || "").trim().split(/\s+/)[0];
    return params || "";
  };
  const isDiagram = () => /^(mermaid|dot|graphviz|gv|markmap)$/i.test(language());

  const renderPreview = () => {
    const lang = language();
    label.textContent = lang ? lang.toUpperCase() : "CODE";
    fullBtn.hidden = !isDiagram();
    preview.innerHTML = `<div class="mdedit-code-loading">Rendering…</div>`;
    const source = current.textContent;
    if (isDiagram() && editorOptions.renderDiagram) {
      const token = ++renderToken;
      editorOptions.renderDiagram(source, lang)
        .then((result) => {
          if (token !== renderToken) return;
          if (result && result.nodeType) preview.replaceChildren(result);
          else preview.innerHTML = result || "";
        })
        .catch((err) => {
          if (token !== renderToken) return;
          preview.innerHTML = `<div class="mdedit-code-error">${escapeHtml(err.message || err)}</div>`;
        });
      return;
    }
    const html = editorOptions.highlightCode
      ? editorOptions.highlightCode(source, lang)
      : escapeHtml(source);
    preview.innerHTML = `<pre class="mdedit-code-pre"><code>${html}</code></pre>`;
  };

  const setEditing = (next) => {
    editing = next;
    editBtn.textContent = editing ? "Preview" : "Edit";
    preview.hidden = editing;
    sourceWrap.hidden = !editing;
    if (editing) {
      const pos = typeof getPos === "function" ? getPos() : null;
      if (typeof pos === "number") {
        try {
          view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(pos + 1))));
        } catch {
          // Selection is best-effort; focus still moves into the code block.
        }
      }
      view.focus();
    } else {
      renderPreview();
      view.focus();
    }
  };

  editBtn.addEventListener("click", () => setEditing(!editing));
  copyBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(current.textContent);
      copyBtn.textContent = "Copied";
      setTimeout(() => { copyBtn.textContent = "Copy"; }, 1200);
    } catch {
      copyBtn.textContent = "Copy failed";
      setTimeout(() => { copyBtn.textContent = "Copy"; }, 1200);
    }
  });
  fullBtn.addEventListener("click", () => {
    const svg = preview.querySelector("svg");
    if (svg && editorOptions.openDiagram) editorOptions.openDiagram(svg, `${language() || "diagram"} diagram`);
  });
  preview.addEventListener("dblclick", (event) => {
    if (!isDiagram()) return;
    if (language().toLowerCase() === "markmap") {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const svg = preview.querySelector("svg");
    if (!svg || !editorOptions.openDiagram) return;
    event.preventDefault();
    event.stopPropagation();
    editorOptions.openDiagram(svg, `${language() || "diagram"} diagram`);
  });

  renderPreview();
  return {
    dom,
    contentDOM: code,
    stopEvent(event) {
      return !!event.target.closest("button");
    },
    ignoreMutation(mutation) {
      if (mutation.type === "selection") return false;
      return !code.contains(mutation.target);
    },
    update(updated) {
      if (updated.type.name !== "code_block") return false;
      current = updated;
      if (!editing) renderPreview();
      return true;
    },
  };
};

const insertImageFiles = (viewInstance, files, pos) => {
  if (!editorOptions.onImageFile) return false;
  const file = [...files].find((item) => item.type && item.type.startsWith("image/"));
  if (!file) return false;
  const at = Math.max(1, Math.min(viewInstance.state.doc.content.size, pos));
  editorOptions.onImageFile(file).then((src) => {
    if (!src) return;
    const node = schema.nodes.image.create({ src, alt: "", title: "" });
    viewInstance.dispatch(viewInstance.state.tr.insert(at, node));
    viewInstance.focus();
  }).catch(() => {});
  return true;
};

const createSourcePeek = (editorView) => {
  const panel = document.createElement("div");
  panel.className = "mdedit-source-pop";
  panel.hidden = true;
  panel.innerHTML = `
    <div class="mdedit-source-head">
      <span>MARKDOWN SOURCE</span>
      <button type="button" class="mdedit-source-close" aria-label="Close source editor">×</button>
    </div>
    <textarea class="mdedit-source-input" spellcheck="false" aria-label="Markdown source"></textarea>
    <div class="mdedit-source-foot">
      <span>Double-click text or a table cell</span>
      <button type="button" class="mdedit-source-apply">Apply</button>
    </div>`;
  document.body.appendChild(panel);
  const input = panel.querySelector(".mdedit-source-input");
  const apply = panel.querySelector(".mdedit-source-apply");
  const close = panel.querySelector(".mdedit-source-close");
  let target = null;
  const hide = () => {
    panel.hidden = true;
    target = null;
  };
  const fitInput = () => {
    input.style.height = "auto";
    const max = Math.min(360, Math.max(180, window.innerHeight * 0.42));
    input.style.height = `${Math.min(max, Math.max(140, input.scrollHeight + 2))}px`;
  };
  input.addEventListener("input", fitInput);
  const openAt = (pos, clientX, clientY) => {
    const doc = editorView.state.doc;
    let depth = doc.resolve(Math.max(0, Math.min(doc.content.size, pos))).depth;
    let $pos = doc.resolve(Math.max(0, Math.min(doc.content.size, pos)));
    while (depth > 0 && !$pos.node(depth).isTextblock) depth--;
    const node = depth > 0 ? $pos.node(depth) : null;
    if (!node || !node.isTextblock) return false;
    const start = $pos.before(depth);
    const isCell = node.type.name === "table_cell" || node.type.name === "table_header";
    const source = isCell
      ? serializeCellSource(node)
      : serializer.serialize(schema.nodes.doc.create(null, [node])).trimEnd();
    target = { node, start, isCell };
    input.value = source;
    panel.style.visibility = "hidden";
    panel.hidden = false;
    requestAnimationFrame(() => {
      fitInput();
      const rect = panel.getBoundingClientRect();
      const margin = 12;
      let left = Number.isFinite(clientX) ? clientX + 16 : window.innerWidth - rect.width - 24;
      let top = Number.isFinite(clientY) ? clientY + 18 : window.innerHeight - rect.height - 24;
      if (left + rect.width > window.innerWidth - margin) {
        left = (Number.isFinite(clientX) ? clientX : window.innerWidth - 32) - rect.width - 16;
      }
      if (top + rect.height > window.innerHeight - margin) {
        top = (Number.isFinite(clientY) ? clientY : window.innerHeight - 32) - rect.height - 18;
      }
      panel.style.left = `${Math.round(Math.max(margin, left))}px`;
      panel.style.top = `${Math.round(Math.max(margin, top))}px`;
      panel.style.visibility = "";
      input.focus();
      input.setSelectionRange(0, 0);
    });
    return true;
  };
  const applySource = () => {
    if (!target) return;
    const parsed = prepareMarkdown(input.value);
    const replacement = parsed.firstChild;
    if (replacement) {
      const tr = target.isCell
        ? editorView.state.tr.replaceWith(target.start + 1, target.start + 1 + target.node.content.size, replacement.content)
        : editorView.state.tr.replaceWith(target.start, target.start + target.node.nodeSize, replacement);
      editorView.dispatch(tr);
    }
    hide();
    editorView.focus();
  };
  const onDocPointer = (event) => {
    if (panel.hidden) return;
    if (!panel.contains(event.target)) hide();
  };
  const onKey = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      hide();
      editorView.focus();
    }
  };
  document.addEventListener("pointerdown", onDocPointer);
  document.addEventListener("keydown", onKey);
  apply.addEventListener("click", applySource);
  close.addEventListener("click", hide);
  return {
    openAt,
    destroy() {
      document.removeEventListener("pointerdown", onDocPointer);
      document.removeEventListener("keydown", onKey);
      panel.remove();
    },
  };
};

const createSlashController = (editorView) => {
  const menu = document.createElement("div");
  menu.className = "mdedit-slash-menu";
  menu.hidden = true;
  menu.setAttribute("role", "listbox");
  menu.setAttribute("aria-label", "Insert block");
  document.body.appendChild(menu);
  const items = [
    { label: "Heading 1", hint: "H1", run: setBlockType(schema.nodes.heading, { level: 1 }) },
    { label: "Heading 2", hint: "H2", run: setBlockType(schema.nodes.heading, { level: 2 }) },
    { label: "Heading 3", hint: "H3", run: setBlockType(schema.nodes.heading, { level: 3 }) },
    { label: "Bullet list", hint: "List", run: wrapInList(schema.nodes.bullet_list) },
    { label: "Numbered list", hint: "1.", run: wrapInList(schema.nodes.ordered_list) },
    { label: "Quote", hint: ">", run: wrapIn(schema.nodes.blockquote) },
    { label: "Code block", hint: "Code", run: setBlockType(schema.nodes.code_block, { params: "" }) },
    { label: "Table", hint: "3×3", run: (state, dispatch) => {
      const header = () => schema.nodes.table_header.createAndFill();
      const cell = () => schema.nodes.table_cell.createAndFill();
      const row = (cells) => schema.nodes.table_row.create(null, cells);
      const table = schema.nodes.table.create(null, [
        row([header(), header(), header()]),
        row([cell(), cell(), cell()]),
        row([cell(), cell(), cell()]),
      ]);
      if (dispatch) dispatch(state.tr.replaceSelectionWith(table));
      return true;
    } },
    { label: "Divider", hint: "---", run: (state, dispatch) => {
      if (dispatch) dispatch(state.tr.replaceSelectionWith(schema.nodes.horizontal_rule.create()));
      return true;
    } },
  ];
  const state = { open: false, start: 0, query: "", index: 0, filtered: items };
  const close = () => {
    state.open = false;
    menu.hidden = true;
  };
  const renderMenu = () => {
    if (!state.open) return;
    state.filtered = items.filter((item) => item.label.toLowerCase().includes(state.query.toLowerCase()));
    if (!state.filtered.length) {
      close();
      return;
    }
    state.index = Math.max(0, Math.min(state.index, state.filtered.length - 1));
    menu.innerHTML = `<div class="mdedit-slash-title">INSERT BLOCK</div>${state.filtered.map((item, index) => `
      <button class="mdedit-slash-item ${index === state.index ? "active" : ""}" data-slash-index="${index}" type="button">
        <span>${item.label}</span><kbd>${item.hint}</kbd>
      </button>`).join("")}`;
    menu.hidden = false;
    try {
      const coords = editorView.coordsAtPos(state.start + 1);
      const width = menu.getBoundingClientRect().width || 220;
      menu.style.left = `${Math.max(8, Math.min(coords.left, window.innerWidth - width - 12))}px`;
      menu.style.top = `${Math.max(8, Math.min(coords.bottom + 6, window.innerHeight - 280))}px`;
    } catch {
      close();
    }
  };
  const run = (item) => {
    const from = state.start;
    const to = editorView.state.selection.from;
    if (to <= from) {
      close();
      return;
    }
    editorView.dispatch(editorView.state.tr.delete(from, to));
    item.run(editorView.state, editorView.dispatch, editorView);
    editorView.focus();
    close();
  };
  const onDocumentPointer = (event) => {
    if (!state.open) return;
    if (!menu.contains(event.target) && !editorView.dom.contains(event.target)) close();
  };
  document.addEventListener("pointerdown", onDocumentPointer);
  menu.addEventListener("mousedown", (event) => event.preventDefault());
  menu.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-slash-index]");
    if (!btn) return;
    const item = state.filtered[Number(btn.dataset.slashIndex)];
    if (item) run(item);
  });

  return {
    update() {
      const { state: currentState } = editorView;
      const { from, empty } = currentState.selection;
      if (!empty) {
        close();
        return;
      }
      if (state.open) {
        if (from <= state.start) {
          close();
          return;
        }
        const $from = currentState.doc.resolve(from);
        const text = $from.parent.textBetween(0, $from.parentOffset, "\n");
        const query = text.slice(state.start + 1 - $from.start());
        if (!query.startsWith(state.query) && query.length < state.query.length) {
          close();
          return;
        }
        state.query = query;
        renderMenu();
        return;
      }
      const $from = currentState.doc.resolve(from);
      if ($from.parent.type.name !== "paragraph" || $from.parentOffset < 1) return;
      const before = $from.parent.textBetween(0, $from.parentOffset, "\n");
      if (!/(^|\s)\/$/.test(before)) return;
      state.open = true;
      state.start = from - 1;
      state.query = "";
      state.index = 0;
      renderMenu();
    },
    keydown(event) {
      if (!state.open) return false;
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return true;
      }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const delta = event.key === "ArrowDown" ? 1 : -1;
        state.index = (state.index + delta + state.filtered.length) % state.filtered.length;
        renderMenu();
        return true;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        const item = state.filtered[state.index];
        if (item) run(item);
        return true;
      }
      return false;
    },
    destroy() {
      document.removeEventListener("pointerdown", onDocumentPointer);
      menu.remove();
    },
  };
};

const expandBreaks = (node) => {
  if (node.isTextblock) {
    if (node.type.spec.code) return node;
    const parts = [];
    let changed = false;
    node.forEach((child) => {
      if (!child.isText) {
        parts.push(child);
        return;
      }
      const text = child.text || "";
      const re = /<br\s*\/?>/gi;
      let last = 0;
      let match;
      let childChanged = false;
      while ((match = re.exec(text))) {
        changed = true;
        childChanged = true;
        if (match.index > last) {
          parts.push(schema.text(text.slice(last, match.index), child.marks));
        }
        parts.push(schema.nodes.hard_break.create(null, null, child.marks));
        last = match.index + match[0].length;
      }
      if (childChanged && last < text.length) parts.push(schema.text(text.slice(last), child.marks));
      if (!childChanged) parts.push(child);
    });
    return changed ? node.copy(Fragment.fromArray(parts)) : node;
  }
  if (node.isLeaf) return node;
  const children = [];
  node.forEach((child) => children.push(expandBreaks(child)));
  return node.copy(Fragment.fromArray(children));
};

const prepareMarkdown = (markdown) => {
  const widths = [];
  const clean = String(markdown || "").replace(/!\[[^\]]*\]\([^)]+\)(?:\{width=(\d{1,3})%\})?/g, (whole, percent) => {
    widths.push(percent ? `${Math.max(10, Math.min(100, Number(percent)))}%` : "");
    return whole.replace(/\{width=\d{1,3}%\}$/, "");
  });
  let doc = expandBreaks(parser.parse(clean));
  if (widths.some(Boolean)) {
    let imageIndex = 0;
    const assign = (node) => {
      if (node.type.name === "image") {
        const width = widths[imageIndex++] || "";
        return node.type.create({ ...node.attrs, width }, node.content, node.marks);
      }
      if (node.isLeaf) return node;
      const children = [];
      node.forEach((child) => children.push(assign(child)));
      return node.copy(Fragment.fromArray(children));
    };
    doc = assign(doc);
  }
  return doc;
};

export const mount = (el, markdown, options = {}) => {
  destroy();
  changeHandler = options.onChange || null;
  resolveImage = options.resolveImage || null;
  editorOptions = options;
  const doc = prepareMarkdown(markdown);
  const state = createState(doc);
  let slash = null;
  let sourcePeek = null;
  view = new EditorView(el, {
    state,
    attributes: { class: "mdedit-prosemirror", spellcheck: "true" },
    nodeViews: { image: imageView, code_block: codeBlockView },
    handlePaste(_, event) {
      const files = event.clipboardData && event.clipboardData.files;
      if (files && insertImageFiles(view, files, view.state.selection.from)) {
        event.preventDefault();
        return true;
      }
      return false;
    },
    handleDrop(_, event) {
      const files = event.dataTransfer && event.dataTransfer.files;
      if (!files || !files.length) return false;
      const coords = { left: event.clientX, top: event.clientY };
      const found = view.posAtCoords(coords);
      if (insertImageFiles(view, files, found ? found.pos : view.state.selection.from)) {
        event.preventDefault();
        return true;
      }
      return false;
    },
    handleKeyDown(editor, event) {
      if (slash && slash.keydown(event)) return true;
      if (event.key === "Enter" && isInTable(editor.state)) {
        if (event.ctrlKey || event.metaKey) {
          event.preventDefault();
          editor.dispatch(editor.state.tr.replaceSelectionWith(schema.nodes.hard_break.create()));
          return true;
        }
        if (!event.shiftKey) {
          event.preventDefault();
          return addRowAfter(editor.state, editor.dispatch, editor);
        }
      }
      return false;
    },
    handleDOMEvents: {
      click(_, event) {
        const anchor = event.target.closest("a");
        if (anchor) {
          event.preventDefault();
          if (/^https?:\/\//i.test(anchor.href) && editorOptions.openLink) {
            editorOptions.openLink(anchor.href);
          }
          return true;
        }
        return false;
      },
      dblclick(editor, event) {
        if (event.target.closest("button")) return false;
        const image = event.target.closest(".mdedit-image-wrap img");
        if (image && editorOptions.openImage) {
          event.preventDefault();
          editorOptions.openImage(image.currentSrc || image.src, image.alt || "");
          return true;
        }
        const coords = editor.posAtCoords({ left: event.clientX, top: event.clientY });
        if (!coords) return false;
        if (sourcePeek && sourcePeek.openAt(coords.pos, event.clientX, event.clientY)) {
          event.preventDefault();
          return true;
        }
        return false;
      },
    },
    dispatchTransaction(tr) {
      if (!view) return;
      const next = view.state.apply(tr);
      view.updateState(next);
      if (slash) slash.update();
      if (tr.docChanged && changeHandler) {
        changeHandler(serializer.serialize(next.doc));
      }
    },
  });
  slash = createSlashController(view);
  slashController = slash;
  sourcePeek = createSourcePeek(view);
  sourcePeekController = sourcePeek;
  view.dom.classList.add("mdedit-prosemirror");
  return view;
};

export const getMarkdown = () =>
  view ? serializer.serialize(view.state.doc) : "";

export const setMarkdown = (markdown) => {
  if (!view) return;
  const state = createState(prepareMarkdown(markdown));
  view.updateState(state);
};

export const focus = () => {
  if (view) view.focus();
};

export const insertText = (text) => {
  if (!view) return;
  const { from, to } = view.state.selection;
  view.dispatch(view.state.tr.insertText(text, from, to).scrollIntoView());
  view.focus();
};

export const destroy = () => {
  if (sourcePeekController) {
    sourcePeekController.destroy();
    sourcePeekController = null;
  }
  document.querySelectorAll(".mdedit-source-pop").forEach((node) => node.remove());
  if (slashController) {
    slashController.destroy();
    slashController = null;
  }
  if (view) {
    view.destroy();
    view = null;
  }
  document.querySelectorAll(".mdedit-slash-menu").forEach((node) => node.remove());
  changeHandler = null;
  resolveImage = null;
};

export const check = (markdown) => {
  const body = String(markdown || "").replace(/\r\n/g, "\n");
  const prose = body
    .replace(/^```[^\n]*\n[\s\S]*?^```[^\n]*$/gm, "")
    .replace(/^~~~[^\n]*\n[\s\S]*?^~~~[^\n]*$/gm, "");
  const reasons = [];
  const inline = prose.replace(/`[^`\n]+`/g, "");
  if (/^\s*[-*+]\s+\[[ xX]\]\s+/m.test(inline)) reasons.push("task lists");
  if (/~~[^~\n]+~~/.test(inline)) reasons.push("strikethrough");
  if (/\[\^[^\]]+\]/.test(inline)) reasons.push("footnotes");
  if (/^<[a-zA-Z][^>]*>/m.test(inline)) reasons.push("raw HTML");
  return { ok: reasons.length === 0, reasons };
};
