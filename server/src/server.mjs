import http from "node:http";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { loadConfig } from "./config.mjs";
import { createStore } from "./store.mjs";
import { hashToken, isShareId, newDeleteToken, newShareId, sha256, tokenMatches } from "./ids.mjs";
import { deriveDocumentMeta } from "./markdown.mjs";
import { renderErrorPage, renderLanding, renderSharePage } from "./pages.mjs";

const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  "font-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const MIME = {
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".ico": "image/x-icon",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

const PRISM_FILES = [
  "prism.js",
  "prism-markup.min.js",
  "prism-css.min.js",
  "prism-clike.min.js",
  "prism-javascript.min.js",
  "prism-typescript.min.js",
  "prism-jsx.min.js",
  "prism-tsx.min.js",
  "prism-json.min.js",
  "prism-bash.min.js",
  "prism-powershell.min.js",
  "prism-rust.min.js",
  "prism-python.min.js",
  "prism-toml.min.js",
  "prism-yaml.min.js",
  "prism-markdown.min.js",
  "prism-sql.min.js",
  "prism-go.min.js",
  "prism-java.min.js",
  "prism-c.min.js",
  "prism-cpp.min.js",
  "prism-diff.min.js",
  "prism-docker.min.js",
  "prism-makefile.min.js",
  "prism-ini.min.js",
];

const requestBaseUrl = (req, config) =>
  config.baseUrl ||
  `${String(req.headers["x-forwarded-proto"] || "https").split(",")[0].trim()}://${
    String(req.headers["x-forwarded-host"] || req.headers.host || "localhost").split(",")[0].trim()
  }`;

const now = () => Date.now();

const readBody = (req, limit) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    req.on("data", (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > limit) {
        settled = true;
        reject(new HttpError(413, `The note is larger than the ${limit} byte limit`));
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks));
    });
    req.on("error", (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });

const readJson = async (req, limit) => {
  const type = String(req.headers["content-type"] || "");
  if (!/^application\/json\b/i.test(type)) {
    throw new HttpError(415, "Expected an application/json request body");
  }
  const raw = await readBody(req, limit);
  try {
    const value = JSON.parse(raw.toString("utf8") || "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("not an object");
    }
    return value;
  } catch {
    throw new HttpError(400, "The request body is not valid JSON");
  }
};

const clientIp = (req, config) => {
  if (config.trustProxy) {
    const forwarded = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
    if (forwarded) return forwarded;
  }
  return req.socket.remoteAddress || "unknown";
};

const contentTypeFor = (file) => MIME[path.extname(file).toLowerCase()] || "application/octet-stream";

const safeFile = (root, relative) => {
  const resolved = path.resolve(root, "." + path.sep + relative.replace(/^[\\/]+/, ""));
  if (resolved !== root && !resolved.startsWith(root + path.sep)) return null;
  return resolved;
};

const contentDisposition = (title) => {
  const safe = String(title || "note").replace(/[^\w.\- ]+/g, "").trim().slice(0, 60) || "note";
  const encoded = encodeURIComponent(`${title || "note"}.md`);
  return `attachment; filename="${safe}.md"; filename*=UTF-8''${encoded}`;
};

export function createApp(config, store = createStore(config)) {
  let prismBundle = Buffer.alloc(0);
  try {
    prismBundle = Buffer.concat(
      PRISM_FILES.map((file) => fs.readFileSync(path.join(config.uiDir, "vendor", "prism", file))),
    );
  } catch (err) {
    console.warn(`[share] prism bundle unavailable: ${err.message}`);
  }
  const prismTag = crypto.createHash("sha1").update(prismBundle).digest("hex").slice(0, 12);

  const assetTag = (() => {
    const hash = crypto.createHash("sha1").update(config.version);
    for (const file of [
      path.join(config.publicDir, "share.js"),
      path.join(config.publicDir, "share.css"),
      path.join(config.publicDir, "theme-boot.js"),
      path.join(config.uiDir, "styles.css"),
    ]) {
      try {
        hash.update(fs.readFileSync(file));
      } catch {
        /* a missing optional file should not stop the service */
      }
    }
    return hash.digest("hex").slice(0, 10);
  })();

  const uiReady = ["styles.css", "vendor/marked.min.js", "vendor/purify.min.js"].every((file) =>
    fs.existsSync(path.join(config.uiDir, file)),
  );
  if (!uiReady) {
    console.warn(`[share] reader assets are missing under ${config.uiDir} (set SHARE_UI_DIR)`);
  }

  const rateBuckets = new Map();
  const rateLimit = (ip) => {
    const cutoff = now() - 3600_000;
    const recent = (rateBuckets.get(ip) || []).filter((time) => time > cutoff);
    if (recent.length >= config.rateLimitPerHour) {
      throw new HttpError(429, "Too many share links from this address in the last hour");
    }
    recent.push(now());
    rateBuckets.set(ip, recent);
    if (rateBuckets.size > 4000) {
      for (const [key, times] of rateBuckets) {
        if (!times.some((time) => time > cutoff)) rateBuckets.delete(key);
      }
    }
  };

  const requireUploadToken = (req) => {
    if (!config.uploadToken) return;
    const header = String(req.headers.authorization || "");
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!tokenMatches(token, hashToken(config.uploadToken))) {
      throw new HttpError(401, "A valid upload token is required");
    }
  };

  const liveMeta = async (id) => {
    if (!isShareId(id)) throw new HttpError(404, "This share link does not exist");
    const meta = await store.getMeta(id);
    if (!meta) throw new HttpError(404, "This share link does not exist or has been revoked");
    if (Number(meta.expiresAt) <= now()) {
      store.remove(id).catch(() => {});
      throw new HttpError(410, "This share link has expired");
    }
    return meta;
  };

  const serveStatic = async (req, res, root, relative, cacheControl = "public, max-age=300") => {
    const file = safeFile(root, relative);
    if (!file) throw new HttpError(404, "Not found");
    let stat;
    try {
      stat = await fsp.stat(file);
    } catch {
      throw new HttpError(404, "Not found");
    }
    if (!stat.isFile()) throw new HttpError(404, "Not found");
    res.writeHead(200, {
      "Content-Type": contentTypeFor(file),
      "Content-Length": stat.size,
      "Cache-Control": cacheControl,
    });
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    await new Promise((resolve, reject) => {
      const stream = fs.createReadStream(file);
      stream.on("error", reject);
      stream.on("end", resolve);
      stream.pipe(res);
    });
  };

  const sendHtml = (res, status, html) => {
    res.writeHead(status, {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": "inline",
      "Cache-Control": "no-store",
      "Content-Security-Policy": CSP,
    });
    res.end(html);
  };

  const sendJson = (res, status, value) => {
    const body = JSON.stringify(value);
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Length": Buffer.byteLength(body),
      "Cache-Control": "no-store",
    });
    res.end(body);
  };

  const handler = async (req, res) => {
    const started = Date.now();
    res.on("finish", () => {
      const ms = Date.now() - started;
      if (!config.quiet && !/^\/(vendor|assets)\//.test(req.url || "")) {
        console.log(`${req.method} ${req.url} ${res.statusCode} ${ms}ms`);
      }
    });

    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");

    let pathname = "/";
    try {
      const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
      try {
        pathname = decodeURIComponent(url.pathname);
      } catch {
        throw new HttpError(400, "Malformed URL");
      }
      if (pathname.length > 1 && pathname.endsWith("/")) pathname = pathname.slice(0, -1);

      if (pathname.startsWith("/api/")) {
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Share-Token");
        res.setHeader("Access-Control-Max-Age", "600");
        if (req.method === "OPTIONS") {
          res.writeHead(204);
          res.end();
          return;
        }
      }

      if (pathname === "/api/health" && req.method === "GET") {
        const health = await store.health();
        sendJson(res, 200, {
          ok: Boolean(health.ok),
          service: "mdstudio-share",
          version: config.version,
          storage: health.driver,
          ui: uiReady,
          detail: health.detail,
        });
        return;
      }

      if (pathname === "/api/shares") {
        if (req.method !== "POST") {
          res.setHeader("Allow", "POST, OPTIONS");
          throw new HttpError(405, "Method not allowed");
        }
        requireUploadToken(req);
        rateLimit(clientIp(req, config));
        const body = await readJson(req, config.maxMarkdownBytes * 2 + 64 * 1024);
        const markdown = typeof body.markdown === "string" ? body.markdown : "";
        if (!markdown.trim()) throw new HttpError(400, "The note is empty");
        const size = Buffer.byteLength(markdown, "utf8");
        if (size > config.maxMarkdownBytes) {
          throw new HttpError(413, `The note is larger than the ${config.maxMarkdownBytes} byte limit`);
        }
        const requestedTtl = Number(body.expiresIn);
        const ttl = config.allowedTtls.includes(requestedTtl) ? requestedTtl : config.defaultTtl;
        const createdAt = now();
        const id = newShareId();
        const deleteToken = newDeleteToken();
        const doc = deriveDocumentMeta(markdown, typeof body.title === "string" ? body.title : "");
        const meta = {
          format: "mdstudio.share/1",
          id,
          title: doc.title,
          excerpt: doc.excerpt,
          tags: doc.tags,
          date: doc.date,
          createdAt,
          expiresAt: createdAt + Math.min(ttl, config.maxTtl) * 1000,
          size,
          sha256: sha256(markdown),
          download: body.download === true,
          renderer: config.rendererVersion,
          deleteHash: hashToken(deleteToken),
        };
        await store.put({ meta, markdown });
        if (!config.quiet) console.log(`[share] created ${id} (${size} bytes, ${meta.download ? "download on" : "download off"})`);
        sendJson(res, 201, {
          id,
          url: config.readerUrl ? `${config.readerUrl}?id=${encodeURIComponent(id)}` : `${requestBaseUrl(req, config)}/s/${id}`,
          createdAt: meta.createdAt,
          expiresAt: meta.expiresAt,
          deleteToken,
        });
        return;
      }

      const apiMatch = /^\/api\/shares\/([A-Za-z0-9_-]{16,64})(\/raw)?$/.exec(pathname);
      if (apiMatch) {
        const id = apiMatch[1];
        const meta = await liveMeta(id);
        if (req.method === "DELETE" && !apiMatch[2]) {
          const token = String(req.headers["x-share-token"] || "");
          if (!tokenMatches(token, meta.deleteHash)) {
            throw new HttpError(403, "A valid delete token is required");
          }
          await store.remove(id);
          res.writeHead(204, { "Cache-Control": "no-store" });
          res.end();
          return;
        }
        if (req.method === "GET" && apiMatch[2]) {
          if (!meta.download) throw new HttpError(403, "The author did not publish the Markdown source");
          const markdown = await store.getMarkdown(id);
          if (markdown == null) throw new HttpError(404, "The Markdown source is missing");
          res.writeHead(200, {
            "Content-Type": "text/markdown; charset=utf-8",
            "Content-Disposition": contentDisposition(meta.title),
            "Cache-Control": "no-store",
          });
          res.end(markdown);
          return;
        }
        if (req.method === "GET" && !apiMatch[2]) {
          const markdown = await store.getMarkdown(id);
          if (markdown == null) throw new HttpError(404, "The Markdown source is missing");
          sendJson(res, 200, {
            id,
            title: meta.title,
            markdown,
            createdAt: meta.createdAt,
            expiresAt: meta.expiresAt,
            download: Boolean(meta.download),
          });
          return;
        }
        res.setHeader("Allow", "GET, DELETE, OPTIONS");
        throw new HttpError(405, "Method not allowed");
      }

      const pageMatch = /^\/s\/([A-Za-z0-9_-]{16,64})$/.exec(pathname);
      if (pageMatch) {
        if (req.method !== "GET" && req.method !== "HEAD") {
          res.setHeader("Allow", "GET, HEAD");
          throw new HttpError(405, "Method not allowed");
        }
        const meta = await liveMeta(pageMatch[1]);
        sendHtml(res, 200, renderSharePage({ meta, config, assetTag }));
        return;
      }

      if (pathname === "/" ) {
        sendHtml(res, 200, renderLanding({ config, assetTag }));
        return;
      }

      if (pathname === "/share.css" || pathname === "/share.js" || pathname === "/theme-boot.js") {
        if (req.method !== "GET" && req.method !== "HEAD") {
          res.setHeader("Allow", "GET, HEAD");
          throw new HttpError(405, "Method not allowed");
        }
        await serveStatic(req, res, config.publicDir, pathname.slice(1), "public, max-age=31536000, immutable");
        return;
      }

      if (pathname === "/prism-bundle.js") {
        if (req.method !== "GET" && req.method !== "HEAD") {
          res.setHeader("Allow", "GET, HEAD");
          throw new HttpError(405, "Method not allowed");
        }
        res.writeHead(200, {
          "Content-Type": "text/javascript; charset=utf-8",
          "Content-Length": prismBundle.length,
          "Cache-Control": "public, max-age=86400",
          ETag: `"${prismTag}"`,
        });
        res.end(req.method === "HEAD" ? undefined : prismBundle);
        return;
      }

      if (pathname === "/styles.css") {
        await serveStatic(req, res, config.uiDir, "styles.css", "public, max-age=31536000, immutable");
        return;
      }
      if (pathname === "/favicon.svg") {
        await serveStatic(req, res, config.uiDir, "favicon.svg", "public, max-age=86400");
        return;
      }
      if (pathname.startsWith("/assets/")) {
        await serveStatic(req, res, path.join(config.uiDir, "assets"), pathname.slice("/assets/".length), "public, max-age=31536000, immutable");
        return;
      }
      if (pathname.startsWith("/vendor/")) {
        await serveStatic(req, res, path.join(config.uiDir, "vendor"), pathname.slice("/vendor/".length), "public, max-age=31536000, immutable");
        return;
      }

      throw new HttpError(404, "Not found");
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      if (status >= 500) console.error(`[share] ${req.method} ${pathname}:`, err);
      if (pathname.startsWith("/api/")) {
        sendJson(res, status, { error: status >= 500 ? "Share service error" : err.message });
        return;
      }
      const messages = {
        404: ["Link not found", "This share link does not exist or has been revoked."],
        410: ["Link expired", "This share link has expired. Ask the author for a new one."],
        405: ["Method not allowed", "This address only answers browser page requests."],
      };
      const [title, message] = messages[status] || ["Something went wrong", "The share service could not render this page."];
      sendHtml(res, status, renderErrorPage({ status, title, message, config, assetTag }));
    }
  };

  const sweep = async () => {
    if (typeof store.sweep !== "function") return;
    try {
      const removed = await store.sweep(now());
      if (removed) console.log(`[share] cleaned up ${removed} expired share(s)`);
    } catch (err) {
      console.warn(`[share] cleanup failed: ${err.message}`);
    }
  };

  return { handler, store, sweep, prismTag, uiReady };
}

const isMain = process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    console.error(`[share] ${err.message}`);
    process.exit(1);
  }
  const store = createStore(config);
  const { handler, sweep, uiReady } = createApp(config, store);
  const server = http.createServer(handler);
  server.listen(config.port, config.host, async () => {
    console.log(`[share] MD Studio share service ${config.version}`);
    console.log(`[share] listening on http://${config.host}:${config.port} (public ${config.baseUrl || "auto"})`);
    console.log(`[share] storage: ${config.driver}${config.driver === "oss" ? ` (${config.oss.bucket}/${config.oss.prefix})` : ` (${config.dataDir})`}`);
    if (config.uploadToken) console.log("[share] upload token required");
    const health = await store.health().catch((err) => ({ ok: false, detail: err.message }));
    console.log(`[share] storage health: ${health.ok ? "ok" : "FAILED"} — ${health.detail || ""}`);
    console.log(`[share] reader assets: ${uiReady ? "ok" : "MISSING"} — ${config.uiDir}`);
  });
  const cleanupTimer = setInterval(sweep, config.cleanupIntervalMs);
  cleanupTimer.unref();
  sweep();
  const shutdown = () => {
    console.log("[share] shutting down");
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
