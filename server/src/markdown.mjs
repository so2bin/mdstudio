const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

export function splitFrontmatter(text) {
  const source = String(text || "");
  const match = FRONTMATTER.exec(source);
  if (!match) return { data: {}, body: source };
  const data = {};
  for (const line of match[1].split(/\r?\n/)) {
    const entry = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line);
    if (!entry) continue;
    data[entry[1].toLowerCase()] = entry[2].trim().replace(/^["']|["']$/g, "");
  }
  return { data, body: source.slice(match[0].length) };
}

export function stripInlineMarkdown(text) {
  return String(text || "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/[*_~]{1,3}/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseTags(value) {
  if (!value) return [];
  return String(value)
    .replace(/^\[|\]$/g, "")
    .split(/[,，]/)
    .map((tag) => stripInlineMarkdown(tag).replace(/^#/, "").trim())
    .filter(Boolean)
    .slice(0, 8);
}

const firstHeading = (body) => /^#[ \t]+(.+)$/m.exec(body)?.[1] || "";

const firstParagraph = (body) => {
  const lines = body.split(/\r?\n/);
  let inFence = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("```") || trimmed.startsWith("~~~")) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    if (!trimmed) continue;
    if (/^(#{1,6}\s|>|\||-{3,}|\*{3,}|<)/.test(trimmed)) continue;
    if (/^([-*+]|\d+[.)])\s/.test(trimmed)) continue;
    const text = stripInlineMarkdown(trimmed);
    if (text) return text;
  }
  return "";
};

export function countWords(body) {
  const text = stripInlineMarkdown(String(body || "").replace(/```[\s\S]*?```/g, " "));
  return text ? text.split(/\s+/).filter(Boolean).length : 0;
}

/**
 * Human-facing metadata for the share page and Open Graph tags. Only fields
 * the author already wrote are used; vault paths never leave the desktop.
 */
export function deriveDocumentMeta(markdown, fallbackTitle = "") {
  const { data, body } = splitFrontmatter(markdown);
  const title =
    stripInlineMarkdown(data.title || "") ||
    stripInlineMarkdown(firstHeading(body)) ||
    stripInlineMarkdown(fallbackTitle) ||
    "Shared note";
  const excerpt = firstParagraph(body).slice(0, 220);
  const words = countWords(body);
  return {
    title: title.slice(0, 160),
    excerpt,
    tags: parseTags(data.tags),
    date: String(data.date || "").slice(0, 40),
    words,
    readingMinutes: Math.max(1, Math.ceil(words / 240)),
  };
}
