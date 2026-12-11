#!/usr/bin/env node
/**
 * Upload one Markdown file to a running MD Studio share service.
 *
 *   node scripts/create-share.mjs note.md --expires=7d --download
 *
 * Environment:
 *   SHARE_ENDPOINT      default http://127.0.0.1:8790
 *   SHARE_UPLOAD_TOKEN  optional bearer token when the service requires one
 */
import fs from "node:fs/promises";
import path from "node:path";

const args = process.argv.slice(2);
const file = args.find((arg) => !arg.startsWith("--"));
const flag = (name) => args.includes(`--${name}`);
const option = (name, fallback = "") => {
  const prefix = `--${name}=`;
  const match = args.find((arg) => arg.startsWith(prefix));
  return match ? match.slice(prefix.length) : fallback;
};

if (!file) {
  console.error("usage: node scripts/create-share.mjs <note.md> [--expires=1h|24h|7d] [--download]");
  process.exit(1);
}

const expiry = { "1h": 3600, "24h": 86400, "7d": 604800 }[option("expires", "7d")];
if (!expiry) {
  console.error("--expires must be 1h, 24h or 7d");
  process.exit(1);
}

const endpoint = String(process.env.SHARE_ENDPOINT || "http://127.0.0.1:8790").replace(/\/+$/, "");
const markdown = await fs.readFile(path.resolve(file), "utf8");
const headers = { "Content-Type": "application/json" };
if (process.env.SHARE_UPLOAD_TOKEN) {
  headers.Authorization = `Bearer ${process.env.SHARE_UPLOAD_TOKEN}`;
}

const response = await fetch(`${endpoint}/api/shares`, {
  method: "POST",
  headers,
  body: JSON.stringify({
    markdown,
    title: path.basename(file, path.extname(file)),
    expiresIn: expiry,
    download: flag("download"),
  }),
});

const text = await response.text();
if (!response.ok) {
  console.error(`upload failed (${response.status}): ${text}`);
  process.exit(1);
}
const result = JSON.parse(text);
console.log(result.url);
console.error(`id:     ${result.id}`);
console.error(`delete: ${result.deleteToken}`);
console.error(`expires ${new Date(result.expiresAt).toLocaleString()}`);
