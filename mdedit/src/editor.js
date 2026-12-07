import { EditorState, TextSelection } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { history, undo, redo } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import { baseKeymap, setBlockType, toggleMark, wrapIn } from "prosemirror-commands";
import { wrapInList } from "prosemirror-schema-list";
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

const tableSpecs = tableNodes({
  tableGroup: "block",
  cellContent: "inline*",
  cellAttributes: {},
});
const schema = new Schema({
  nodes: baseSchema.spec.nodes.append(tableSpecs),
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
  const start = state.out.length;
  state.renderInline(cell);
  const text = state.out.slice(start);
  state.out = state.out.slice(0, start);
  return text.replace(/\|/g, "\\|").replace(/\n+/g, " ").trim();
};

const serializer = new MarkdownSerializer({
  ...defaultMarkdownSerializer.nodes,
  image(state, node) {
    state.append("![" + state.esc(node.attrs.alt || "") + "](" + node.attrs.src.replace(/[\(\)]/g, "\\$&") +
      (node.attrs.title ? ' "' + node.attrs.title.replace(/"/g, '\\"') + '"' : "") + ")");
  },
  hard_break(state, node, parent, index) {
    if (parent.type.name === "table_cell" || parent.type.name === "table_header") {
      state.append("<br>");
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
    const width = Math.max(...rows.map((row) => row.length));
    const padded = rows.map((row) => {
      while (row.length < width) row.push("");
      return row;
    });
    state.write(`| ${padded[0].join(" | ")} |\n`);
    state.write(`| ${padded[0].map(() => "---").join(" | ")} |\n`);
    for (let i = 1; i < padded.length; i++) {
      state.write(`| ${padded[i].join(" | ")} |\n`);
    }
    state.closeBlock(node);
  },
}, defaultMarkdownSerializer.marks);

let view = null;
let changeHandler = null;
let resolveImage = null;
let editorOptions = {};
let slashController = null;

const createState = (doc) =>
  EditorState.create({
    doc,
    plugins: [
      history(),
      tableEditing(),
      keymap({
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

const imageView = (node) => {
  const img = document.createElement("img");
  img.className = "mdedit-image";
  img.alt = node.attrs.alt || "";
  img.title = node.attrs.title || "";
  let current = node.attrs.src;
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
  return {
    dom: img,
    update(updated) {
      if (updated.type.name !== "image") return false;
      img.alt = updated.attrs.alt || "";
      img.title = updated.attrs.title || "";
      if (updated.attrs.src !== current) {
        current = updated.attrs.src;
        load(current);
      }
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
  const isDiagram = () => /^(mermaid|dot|graphviz|gv)$/i.test(language());

  const renderPreview = () => {
    const lang = language();
    label.textContent = lang ? lang.toUpperCase() : "CODE";
    fullBtn.hidden = !isDiagram();
    preview.innerHTML = `<div class="mdedit-code-loading">Rendering…</div>`;
    const source = current.textContent;
    if (isDiagram() && editorOptions.renderDiagram) {
      const token = ++renderToken;
      editorOptions.renderDiagram(source, lang)
        .then((svg) => {
          if (token !== renderToken) return;
          preview.innerHTML = svg || "";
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
      if (last < text.length) parts.push(schema.text(text.slice(last), child.marks));
      if (!childChanged) parts.push(child);
    });
    return changed ? node.copy(Fragment.fromArray(parts)) : node;
  }
  if (node.isLeaf) return node;
  const children = [];
  node.forEach((child) => children.push(expandBreaks(child)));
  return node.copy(Fragment.fromArray(children));
};

export const mount = (el, markdown, options = {}) => {
  destroy();
  changeHandler = options.onChange || null;
  resolveImage = options.resolveImage || null;
  editorOptions = options;
  const doc = expandBreaks(parser.parse(markdown || ""));
  const state = createState(doc);
  let slash = null;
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
        if (event.target.closest("a")) event.preventDefault();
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
  view.dom.classList.add("mdedit-prosemirror");
  return view;
};

export const getMarkdown = () =>
  view ? serializer.serialize(view.state.doc) : "";

export const setMarkdown = (markdown) => {
  if (!view) return;
  const state = createState(expandBreaks(parser.parse(markdown || "")));
  view.updateState(state);
};

export const focus = () => {
  if (view) view.focus();
};

export const destroy = () => {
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
