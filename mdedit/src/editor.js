import { EditorState } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { history, undo, redo } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import { baseKeymap, toggleMark } from "prosemirror-commands";
import {
  defaultMarkdownParser,
  defaultMarkdownSerializer,
  schema,
} from "prosemirror-markdown";

let view = null;
let changeHandler = null;
let resolveImage = null;

const createState = (doc) =>
  EditorState.create({
    doc,
    plugins: [
      history(),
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

export const mount = (el, markdown, options = {}) => {
  destroy();
  changeHandler = options.onChange || null;
  resolveImage = options.resolveImage || null;
  const doc = defaultMarkdownParser.parse(markdown || "");
  const state = createState(doc);
  view = new EditorView(el, {
    state,
    attributes: { class: "mdedit-prosemirror", spellcheck: "true" },
    nodeViews: { image: imageView },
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
      if (tr.docChanged && changeHandler) {
        changeHandler(defaultMarkdownSerializer.serialize(next.doc));
      }
    },
  });
  view.dom.classList.add("mdedit-prosemirror");
  return view;
};

export const getMarkdown = () =>
  view ? defaultMarkdownSerializer.serialize(view.state.doc) : "";

export const setMarkdown = (markdown) => {
  if (!view) return;
  const state = createState(defaultMarkdownParser.parse(markdown || ""));
  view.updateState(state);
};

export const focus = () => {
  if (view) view.focus();
};

export const destroy = () => {
  if (view) {
    view.destroy();
    view = null;
  }
  changeHandler = null;
  resolveImage = null;
};

export const check = (markdown) => {
  const body = String(markdown || "").replace(/\r\n/g, "\n");
  const prose = body
    .replace(/^```[^\n]*\n[\s\S]*?^```[^\n]*$/gm, "")
    .replace(/^~~~[^\n]*\n[\s\S]*?^~~~[^\n]*$/gm, "");
  const reasons = [];
  const lines = prose.split("\n");
  for (let i = 0; i < lines.length - 1; i++) {
    if (/^\s*\|?.+\|.+\|?\s*$/.test(lines[i]) && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1])) {
      reasons.push("tables");
      break;
    }
  }
  const inline = prose.replace(/`[^`\n]+`/g, "");
  if (/^\s*[-*+]\s+\[[ xX]\]\s+/m.test(inline)) reasons.push("task lists");
  if (/~~[^~\n]+~~/.test(inline)) reasons.push("strikethrough");
  if (/\[\^[^\]]+\]/.test(inline)) reasons.push("footnotes");
  if (/^<[a-zA-Z][^>]*>/m.test(inline)) reasons.push("raw HTML");
  return { ok: reasons.length === 0, reasons };
};
