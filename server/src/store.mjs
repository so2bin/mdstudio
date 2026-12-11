import fs from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { isShareId } from "./ids.mjs";
import { createOssClient } from "./oss.mjs";

const writeAtomic = async (file, data) => {
  const dir = path.dirname(file);
  await fs.mkdir(dir, { recursive: true });
  const tmp = `${file}.${randomBytes(6).toString("hex")}.tmp`;
  await fs.writeFile(tmp, data);
  await fs.rename(tmp, file);
};

const readJson = async (file) => {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch (err) {
    if (err.code === "ENOENT" || err instanceof SyntaxError) return null;
    throw err;
  }
};

function assertId(id) {
  if (!isShareId(id)) {
    const err = new Error("Invalid share id");
    err.status = 400;
    throw err;
  }
}

export function createLocalStore(config) {
  const root = path.join(config.dataDir, "shares");
  const shareDir = (id) => path.join(root, id);
  const metaPath = (id) => path.join(shareDir(id), "meta.json");
  const notePath = (id) => path.join(shareDir(id), "note.md");

  return {
    driver: "local",
    async put({ meta, markdown }) {
      assertId(meta.id);
      await fs.mkdir(shareDir(meta.id), { recursive: true });
      await writeAtomic(notePath(meta.id), markdown);
      await writeAtomic(metaPath(meta.id), JSON.stringify(meta, null, 2));
    },
    async getMeta(id) {
      assertId(id);
      return readJson(metaPath(id));
    },
    async getMarkdown(id) {
      assertId(id);
      try {
        return await fs.readFile(notePath(id), "utf8");
      } catch (err) {
        if (err.code === "ENOENT") return null;
        throw err;
      }
    },
    async remove(id) {
      assertId(id);
      await fs.rm(shareDir(id), { recursive: true, force: true });
    },
    async health() {
      await fs.mkdir(root, { recursive: true });
      return { ok: true, driver: "local", detail: root };
    },
    /** Delete expired shares; returns the number removed. */
    async sweep(now = Date.now()) {
      let removed = 0;
      let entries = [];
      try {
        entries = await fs.readdir(root, { withFileTypes: true });
      } catch {
        return 0;
      }
      for (const entry of entries) {
        if (!entry.isDirectory() || !isShareId(entry.name)) continue;
        const meta = await readJson(metaPath(entry.name));
        if (meta && Number(meta.expiresAt) > now) continue;
        await fs.rm(shareDir(entry.name), { recursive: true, force: true });
        removed += 1;
      }
      return removed;
    },
  };
}

export function createOssStore(config) {
  const client = createOssClient(config.oss);
  const metaKey = (id) => client.objectKey(`${id}/meta.json`);
  const noteKey = (id) => client.objectKey(`${id}/note.md`);

  return {
    driver: "oss",
    async put({ meta, markdown }) {
      assertId(meta.id);
      // The note goes first: metadata without content would render an empty page.
      await client.putObject(noteKey(meta.id), markdown, "text/markdown; charset=utf-8");
      try {
        await client.putObject(metaKey(meta.id), JSON.stringify(meta), "application/json; charset=utf-8");
      } catch (err) {
        await client.deleteObject(noteKey(meta.id)).catch(() => {});
        throw err;
      }
    },
    async getMeta(id) {
      assertId(id);
      const object = await client.getObject(metaKey(id));
      if (!object) return null;
      try {
        return JSON.parse(object.body.toString("utf8"));
      } catch {
        return null;
      }
    },
    async getMarkdown(id) {
      assertId(id);
      const object = await client.getObject(noteKey(id));
      return object ? object.body.toString("utf8") : null;
    },
    async remove(id) {
      assertId(id);
      await Promise.all([client.deleteObject(noteKey(id)), client.deleteObject(metaKey(id))]);
    },
    async health() {
      const probe = await client.probe();
      return { ...probe, driver: "oss" };
    },
  };
}

export function createStore(config) {
  return config.driver === "oss" ? createOssStore(config) : createLocalStore(config);
}
