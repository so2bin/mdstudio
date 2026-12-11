import { test } from "node:test";
import assert from "node:assert/strict";
import { deriveDocumentMeta, splitFrontmatter, parseTags } from "../src/markdown.mjs";

test("splits YAML frontmatter", () => {
  const { data, body } = splitFrontmatter("---\ntitle: Hello\ntags: a, b\ndate: Dec 1, 2026\n---\n\n# Body\n");
  assert.equal(data.title, "Hello");
  assert.equal(data.date, "Dec 1, 2026");
  assert.equal(body.trim(), "# Body");
  assert.deepEqual(parseTags(data.tags), ["a", "b"]);
});

test("accepts bracket tags and Chinese commas", () => {
  assert.deepEqual(parseTags("[分享, 图表，markdown]"), ["分享", "图表", "markdown"]);
  assert.deepEqual(parseTags("#one"), ["one"]);
});

test("derives title, tags, date and excerpt from a note", () => {
  const markdown = [
    "---",
    "title: 分享测试",
    "tags: 分享, markdown",
    "date: Dec 11, 2026",
    "---",
    "# 分享测试",
    "",
    "第一段正文，包含 **强调** 与 `代码`。",
    "",
    "```js",
    "const hidden = true;",
    "```",
  ].join("\n");
  const meta = deriveDocumentMeta(markdown);
  assert.equal(meta.title, "分享测试");
  assert.deepEqual(meta.tags, ["分享", "markdown"]);
  assert.equal(meta.date, "Dec 11, 2026");
  assert.equal(meta.excerpt, "第一段正文，包含 强调 与 代码。");
  assert.ok(meta.readingMinutes >= 1);
});

test("falls back to the first H1, then the supplied title", () => {
  assert.equal(deriveDocumentMeta("# From heading\n\ntext").title, "From heading");
  assert.equal(deriveDocumentMeta("no heading", "fallback.md").title, "fallback.md");
});

test("skips fences, headings and lists when building the excerpt", () => {
  const markdown = "# Title\n\n```mermaid\nflowchart LR\n```\n\n- item\n- item\n\nReal paragraph.\n";
  const meta = deriveDocumentMeta(markdown);
  assert.equal(meta.title, "Title");
  assert.equal(meta.excerpt, "Real paragraph.");
});

test("truncates very long titles", () => {
  const meta = deriveDocumentMeta(`# ${"x".repeat(400)}`);
  assert.equal(meta.title.length, 160);
});
