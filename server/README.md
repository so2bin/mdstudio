# MD Studio Share Service

A small, dependency-free Node service that turns a Markdown note into a private, read-only web page.

The desktop app uploads the **Markdown source**; the service stores it in **Aliyun OSS** (or a local folder during development) and serves a browser reader that uses the same typography, code highlighter and diagram renderers as the app.

```text
MD Studio (Tauri)                 share service                    Aliyun OSS
┌──────────────────┐   POST /api/shares   ┌──────────────────┐   PUT   ┌────────────────┐
│ Markdown source  │ ───────────────────► │ create + validate │ ──────► │ <prefix>/<id>/ │
│ title, expiry    │ ◄─────────────────── │ random id + token │         │   note.md      │
└──────────────────┘   { url, deleteKey } └────────┬─────────┘         │   meta.json    │
                                                    │ GET /s/<id>        └────────────────┘
                                                    ▼
                                          browser reader (same CSS,
                                          marked, Prism, Mermaid,
                                          Graphviz, markmap)
```

Why raw Markdown instead of a pre-rendered HTML artifact:

- one stored object, no asset pipeline;
- the page is rendered by the same renderer as the desktop, so reading fidelity is not a second implementation;
- renderer improvements (new diagram type, typography fix) apply to old links;
- the stored file stays portable: it is still just `.md`.

The trade-off: images that live inside the local vault are **not uploaded**. The reader turns those image references into an explicit “Image not included in this share” placeholder. Remote `https:` images keep working.

---

## 1. Quick start (local storage)

Requires Node.js 20+.

```powershell
cd mdstudio/server
$env:SHARE_STORAGE = "local"
$env:PORT = "8790"
$env:SHARE_BASE_URL = "http://127.0.0.1:8790"
node src/server.mjs
```

Check it:

```powershell
curl http://127.0.0.1:8790/api/health
# {"ok":true,"service":"mdstudio-share","version":"1.0.0","storage":"local",...}
```

Upload a note from the command line:

```powershell
node scripts/create-share.mjs ..\..\some-note.md --expires=7d --download
# http://127.0.0.1:8790/s/xxxxxxxxxxxxxxxxxxxxxx
```

Then open that URL. In MD Studio, paste `http://127.0.0.1:8790` into **Settings → Cloud sharing** and use the toolbar share button.

Local data lives in `server/data/shares/<id>/` as `note.md` + `meta.json`. Delete `server/data` to start clean.

---

## 2. Use Aliyun OSS

Create a **private** bucket (public read must stay off; the service is the only reader), then give the service a RAM user with object permissions on that bucket only.

Minimum RAM policy:

```json
{
  "Version": "1",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["oss:PutObject", "oss:GetObject", "oss:DeleteObject"],
      "Resource": ["acs:oss:*:*:YOUR-BUCKET/mdstudio/shares/*"]
    }
  ]
}
```

Configuration:

```powershell
$env:SHARE_STORAGE = "oss"
$env:SHARE_BASE_URL = "https://share.example.com"
$env:PORT = "8790"

$env:OSS_REGION = "oss-cn-hangzhou"
$env:OSS_BUCKET = "your-bucket"
$env:OSS_PREFIX = "mdstudio/shares"
$env:OSS_ACCESS_KEY_ID = "LTAI..."
$env:OSS_ACCESS_KEY_SECRET = "..."
# optional when using a custom endpoint instead of a region:
# $env:OSS_ENDPOINT = "oss-cn-hangzhou.aliyuncs.com"

node src/server.mjs
node scripts/oss-check.mjs   # PUT → GET → DELETE a probe object
```

The client signs OSS requests with the V1 HMAC-SHA1 scheme, so no SDK is required. Object keys are `<prefix>/<id>/note.md` and `<prefix>/<id>/meta.json`, where `<id>` is a random 128-bit URL-safe string.

If `SHARE_STORAGE` is unset, the service uses OSS when all `OSS_*` values are present and falls back to local storage otherwise. A partially configured OSS setup fails fast with the missing variable names.

### Suggested bucket hygiene

- Keep the bucket private; do not attach a public CDN domain to it.
- Add a lifecycle rule that deletes objects under the prefix after 30 days as a backstop for abandoned shares.
- Enable versioning only if you want deleted shares to be recoverable; the service performs hard deletes.
- Restrict the RAM user to the prefix shown above, not the whole bucket.

---

## 3. Environment variables

| Variable | Default | Meaning |
|---|---|---|
| `PORT` / `SHARE_PORT` | `8790` | Listen port |
| `HOST` / `SHARE_HOST` | `127.0.0.1` | Listen address; use `0.0.0.0` behind a reverse proxy |
| `SHARE_BASE_URL` | `http://localhost:<port>` | Public origin used in generated links |
| `SHARE_STORAGE` | auto | `oss` or `local` |
| `SHARE_DATA_DIR` | `server/data` | Local storage root |
| `SHARE_UI_DIR` | `app/ui` | Where `styles.css`, `assets/` and `vendor/` come from |
| `SHARE_MAX_BYTES` | `1000000` | Maximum Markdown size per share |
| `SHARE_UPLOAD_TOKEN` | empty | When set, uploads require `Authorization: Bearer <token>` |
| `SHARE_RATE_LIMIT` | `40` | Share creations per IP per hour |
| `SHARE_DEFAULT_TTL` | `86400` | Default link lifetime in seconds |
| `SHARE_TRUST_PROXY` | `0` | Set to `1` to read the client IP from `X-Forwarded-For` |
| `SHARE_CLEANUP_INTERVAL` | `3600000` | Expired-share sweep interval (ms) |
| `SHARE_QUIET` | `0` | Set to `1` to silence request logs |
| `OSS_REGION` / `OSS_ENDPOINT` | empty | Bucket region or explicit endpoint |
| `OSS_BUCKET` | empty | Bucket name |
| `OSS_PREFIX` | `mdstudio/shares` | Object-key prefix |
| `OSS_ACCESS_KEY_ID` / `OSS_ACCESS_KEY_SECRET` | empty | RAM user credentials |

Link lifetimes accepted by the API are **1 hour, 24 hours and 7 days** (`3600`, `86400`, `604800`). Anything else falls back to `SHARE_DEFAULT_TTL`, and the server caps lifetime at 30 days.

---

## 4. HTTP API

All responses under `/api/` send permissive CORS headers so the Tauri WebView can upload directly. The page itself is same-origin only.

### `POST /api/shares`

```http
POST /api/shares
Content-Type: application/json
Authorization: Bearer <token>   # only when SHARE_UPLOAD_TOKEN is set

{
  "markdown": "---\ntitle: ...\n---\n# ...",
  "title": "Fallback title",
  "expiresIn": 604800,
  "download": true
}
```

`201 Created`

```json
{
  "id": "xxxxxxxxxxxxxxxxxxxxxx",
  "url": "https://share.example.com/s/xxxxxxxxxxxxxxxxxxxxxx",
  "createdAt": 1796965647528,
  "expiresAt": 1797570447528,
  "deleteToken": "..."
}
```

`deleteToken` is returned **once**. The desktop stores it locally and sends it as `X-Share-Token` to revoke. The server only keeps its SHA-256 hash.

Errors: `400` empty/invalid body, `401` bad upload token, `413` too large, `415` wrong content type, `429` rate limited.

### `GET /api/shares/:id`

Returns the document for the reader:

```json
{
  "id": "...",
  "title": "...",
  "markdown": "...",
  "createdAt": 1796965647528,
  "expiresAt": 1797570447528,
  "download": true
}
```

`404` unknown/revoked, `410` expired (the object is removed on access).

### `GET /api/shares/:id/raw`

`text/markdown` download, only when the share was created with `download: true`; `403` otherwise.

### `DELETE /api/shares/:id`

Requires `X-Share-Token: <deleteToken>`. Deletes `note.md` and `meta.json`; the public URL immediately returns `404`.

### `GET /s/:id`

The HTML reader. `404`/`410` for unknown or expired links. `Cache-Control: no-store` so revocation is immediate.

### `GET /api/health`

```json
{ "ok": true, "service": "mdstudio-share", "version": "1.0.0", "storage": "oss", "detail": "..." }
```

Used by **Settings → Cloud sharing → Test connection**.

---

## 5. What the reader renders

| Markdown | Reader behaviour |
|---|---|
| Frontmatter | `title`, `tags`, `date` only; never shown as raw text |
| Headings, lists, tables, quotes | GFM via `marked` + DOMPurify |
| Code fences | Prism highlighting, language label, copy button |
| `mermaid` | Rendered client-side with the app theme (light/dark) |
| `dot` / `graphviz` / `gv` | Rendered with Viz.js |
| `markmap` | Mind map via markmap-lib + markmap-view, fullscreen zoom/pan |
| `{width=50%}` images | Width preserved; remote images lazy-loaded |
| Local images | Replaced with an “Image not included” placeholder |
| Wiki links `[[note]]` | Shown as inert links (they only resolve inside MD Studio) |
| External links | Open in a new tab |

Libraries are lazy-loaded: `marked` + DOMPurify + Prism on every page, Mermaid/Viz/markmap only when the note uses them. Vendor files come from `app/ui/vendor`, so the reader and the desktop app stay on the same versions.

Theme: the page follows `prefers-color-scheme` on first visit; the sun/moon button stores a preference in `localStorage`.

---

## 6. Security model

- **Private bucket.** Pages are served by this process, not directly from OSS.
- **Sanitised content.** User Markdown is sanitised with DOMPurify; `<script>`, event handlers, `javascript:` URLs and `<style>` are removed.
- **Strict CSP.** `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self'; frame-ancestors 'none'`.
- **No indexing.** `X-Robots-Tag`/meta `noindex, nofollow`.
- **Random ids.** 128-bit URL-safe identifiers, unrelated to file names.
- **Revocation.** A per-share delete token; only its hash is stored server-side.
- **Expiry.** Checked on every read; expired objects are deleted.
- **Rate limit.** In-memory per-IP limit for uploads.
- **Upload token.** Optional shared secret for the desktop app.
- **Path safety.** Static file serving resolves inside the configured roots and rejects traversal.

Not included in v1: user accounts, password-protected links, per-user quotas, abuse reporting, and multi-note bundles.

Notes are **immutable snapshots**: sharing again creates a new link. Editing the local note does not change an existing share.

---

## 7. Deploying behind a domain

Put the service behind HTTPS (nginx, Caddy or a cloud load balancer) and set `SHARE_BASE_URL` to the public origin.

nginx example:

```nginx
server {
  listen 443 ssl http2;
  server_name share.example.com;

  client_max_body_size 2m;

  location / {
    proxy_pass http://127.0.0.1:8790;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

Then start the service with:

```text
HOST=0.0.0.0
SHARE_TRUST_PROXY=1
SHARE_BASE_URL=https://share.example.com
```

A systemd unit is enough; the process is stateless apart from OSS and the optional local data directory.

```ini
[Unit]
Description=MD Studio share service
After=network.target

[Service]
WorkingDirectory=/opt/mdstudio/server
EnvironmentFile=/etc/mdstudio-share.env
ExecStart=/usr/bin/node src/server.mjs
Restart=always
User=mdstudio

[Install]
WantedBy=multi-user.target
```

**Mainland China:** a custom domain served from the mainland needs ICP filing. Aliyun OSS + CDN is usually faster than Cloudflare in China; if the domain is not filed, host the page outside the mainland or use an Aliyun HK region.

The desktop app only needs `SHARE_BASE_URL` reachable over HTTPS; it never holds OSS credentials.

---

## 8. Limits and costs

Suggested starting limits (all configurable or easy to change):

- Markdown per share: **1 MB** (a 100k-word note is far below this)
- Share creations: **40 per IP per hour**
- Lifetime: 1 h / 24 h / 7 d, hard cap 30 days
- No account; the delete token is the only ownership proof

Cost is dominated by object storage and egress. A 20 KB note is effectively free at any realistic personal volume; the OSS bill is driven by request count and outbound traffic, not capacity.

---

## 9. Tests

```powershell
cd mdstudio/server
npm test
```

The suite covers frontmatter/title/excerpt extraction, the OSS V1 signature, the full create → read → page → revoke lifecycle, expiry (`410`), download gating, upload validation, rate limits, the optional upload token, CORS preflight, static assets, and path traversal.

If your environment forbids child processes (some sandboxes), run the same files in one process:

```powershell
npm run test:inline
```

`node scripts/create-share.mjs` and `node scripts/oss-check.mjs` are manual smoke tools.

---

## 10. Troubleshooting

| Symptom | Check |
|---|---|
| Desktop says “Could not reach …” | Service running? `SHARE_BASE_URL` reachable from the app? HTTPS certificate valid? |
| `401 upload token` | `SHARE_UPLOAD_TOKEN` and Settings → Cloud sharing token must match |
| `403` on download | Share was created with the download checkbox off |
| Page renders, diagrams missing | Check `SHARE_UI_DIR` points at `app/ui`; the reader loads `/vendor/*` |
| OSS `403 SignatureDoesNotMatch` | System clock skew, wrong secret, or a bucket in a different region |
| Link stopped working early | Expiry is enforced server-side; create a new share |

---

## 11. Layout

```text
server/
  src/
    server.mjs      HTTP routing, validation, static files, CSP
    config.mjs      environment parsing and defaults
    store.mjs       local-filesystem and OSS storage adapters
    oss.mjs         dependency-free Aliyun OSS V1 client
    markdown.mjs    title / excerpt / tag extraction
    pages.mjs       server-rendered HTML shells
    ids.mjs         ids, delete tokens, hashing
  public/
    share.js        browser reader (markdown, diagrams, theme, viewer)
    share.css       reader layout on top of app/ui/styles.css
    theme-boot.js   no-flash theme selection
  scripts/          create-share.mjs, oss-check.mjs
  test/             node:test suites and fixtures
  data/             local shares (gitignored)
```

The service has **no npm dependencies**; `package.json` exists for scripts and engine metadata.
