import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import { loadConfig } from "../src/config.mjs";
import { createStore } from "../src/store.mjs";
import { createApp } from "../src/server.mjs";

const FIXTURE = await fs.readFile(new URL("./fixtures/rich-note.md", import.meta.url), "utf8");

async function start(env = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "mdstudio-share-"));
  const config = loadConfig({
    SHARE_STORAGE: "local",
    SHARE_DATA_DIR: dir,
    PORT: "0",
    SHARE_QUIET: "1",
    ...env,
  });
  const store = createStore(config);
  const { handler } = createApp(config, store);
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  config.baseUrl = base;
  return {
    base,
    dir,
    config,
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      await fs.rm(dir, { recursive: true, force: true });
    },
  };
}

const postShare = (base, body, headers = {}) =>
  fetch(`${base}/api/shares`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });

test("creates a share, serves a read-only page and revokes it", async () => {
  const app = await start();
  try {
    const created = await postShare(app.base, { markdown: FIXTURE, expiresIn: 3600, download: false }).then((r) => r.json());
    assert.match(created.id, /^[A-Za-z0-9_-]{16,64}$/);
    assert.equal(created.url, `${app.base}/s/${created.id}`);
    assert.ok(created.deleteToken.length >= 20);
    assert.ok(created.expiresAt > Date.now());

    const meta = await fetch(`${app.base}/api/shares/${created.id}`).then((r) => r.json());
    assert.equal(meta.title, "分享测试：一篇带图表的笔记");
    assert.equal(meta.markdown, FIXTURE);
    assert.equal(meta.download, false);
    assert.equal(meta.deleteHash, undefined);
    assert.equal(meta.deleteToken, undefined);

    const page = await fetch(`${app.base}/s/${created.id}`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-security-policy"), /default-src 'none'/);
    assert.equal(page.headers.get("x-frame-options"), "DENY");
    assert.equal(page.headers.get("referrer-policy"), "no-referrer");
    const html = await page.text();
    assert.ok(html.includes(`data-share-id="${created.id}"`));
    assert.ok(html.includes("og:title"));
    assert.ok(html.includes("分享测试"));

    assert.equal((await fetch(`${app.base}/api/shares/${created.id}/raw`)).status, 403);

    const badToken = await fetch(`${app.base}/api/shares/${created.id}`, {
      method: "DELETE",
      headers: { "X-Share-Token": "wrong" },
    });
    assert.equal(badToken.status, 403);

    const revoked = await fetch(`${app.base}/api/shares/${created.id}`, {
      method: "DELETE",
      headers: { "X-Share-Token": created.deleteToken },
    });
    assert.equal(revoked.status, 204);
    assert.equal((await fetch(`${app.base}/api/shares/${created.id}`)).status, 404);
    assert.equal((await fetch(`${app.base}/s/${created.id}`)).status, 404);
  } finally {
    await app.close();
  }
});

test("publishes the Markdown download only when requested", async () => {
  const app = await start();
  try {
    const created = await postShare(app.base, { markdown: "# Hello\n\nBody.", download: true }).then((r) => r.json());
    const response = await fetch(`${app.base}/api/shares/${created.id}/raw`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /text\/markdown/);
    assert.match(response.headers.get("content-disposition"), /attachment/);
    assert.equal(await response.text(), "# Hello\n\nBody.");
  } finally {
    await app.close();
  }
});

test("validates the upload body", async () => {
  const app = await start({ SHARE_MAX_BYTES: "200" });
  try {
    assert.equal((await postShare(app.base, { markdown: "   " })).status, 400);
    assert.equal((await postShare(app.base, { markdown: "x".repeat(400) })).status, 413);

    const wrongType = await fetch(`${app.base}/api/shares`, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: "hello",
    });
    assert.equal(wrongType.status, 415);

    const badJson = await fetch(`${app.base}/api/shares`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{not json",
    });
    assert.equal(badJson.status, 400);

    assert.equal((await fetch(`${app.base}/api/shares`)).status, 405);
  } finally {
    await app.close();
  }
});

test("expired shares return 410 and are removed", async () => {
  const app = await start();
  try {
    const created = await postShare(app.base, { markdown: "# Soon gone", expiresIn: 3600 }).then((r) => r.json());
    const file = path.join(app.dir, "shares", created.id, "meta.json");
    const meta = JSON.parse(await fs.readFile(file, "utf8"));
    meta.expiresAt = Date.now() - 1000;
    await fs.writeFile(file, JSON.stringify(meta));

    assert.equal((await fetch(`${app.base}/api/shares/${created.id}`)).status, 410);
    assert.equal((await fetch(`${app.base}/s/${created.id}`)).status, 410);
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal((await fetch(`${app.base}/s/${created.id}`)).status, 404);
  } finally {
    await app.close();
  }
});

test("rate limits uploads per address", async () => {
  const app = await start({ SHARE_RATE_LIMIT: "2" });
  try {
    assert.equal((await postShare(app.base, { markdown: "# one" })).status, 201);
    assert.equal((await postShare(app.base, { markdown: "# two" })).status, 201);
    assert.equal((await postShare(app.base, { markdown: "# three" })).status, 429);
  } finally {
    await app.close();
  }
});

test("requires the configured upload token", async () => {
  const app = await start({ SHARE_UPLOAD_TOKEN: "s3cret" });
  try {
    assert.equal((await postShare(app.base, { markdown: "# nope" })).status, 401);
    assert.equal(
      (await postShare(app.base, { markdown: "# nope" }, { Authorization: "Bearer wrong" })).status,
      401,
    );
    assert.equal(
      (await postShare(app.base, { markdown: "# yes" }, { Authorization: "Bearer s3cret" })).status,
      201,
    );
  } finally {
    await app.close();
  }
});

test("answers CORS preflight for the desktop app", async () => {
  const app = await start();
  try {
    const response = await fetch(`${app.base}/api/shares`, {
      method: "OPTIONS",
      headers: {
        Origin: "http://tauri.localhost",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type",
      },
    });
    assert.equal(response.status, 204);
    assert.equal(response.headers.get("access-control-allow-origin"), "*");
    assert.match(response.headers.get("access-control-allow-methods"), /DELETE/);
    assert.match(response.headers.get("access-control-allow-headers"), /X-Share-Token/i);
  } finally {
    await app.close();
  }
});

test("static assets are served but traversal is rejected", async () => {
  const app = await start();
  try {
    const asset = await fetch(`${app.base}/vendor/marked.min.js`);
    assert.equal(asset.status, 200);
    assert.match(asset.headers.get("content-type"), /javascript/);
    assert.match(asset.headers.get("cache-control"), /immutable/);

    const traversal = await fetch(`${app.base}/vendor/..%2f..%2fpackage.json`);
    assert.equal(traversal.status, 404);
  } finally {
    await app.close();
  }
});
