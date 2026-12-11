# MD Studio Cloud Sharing — Markdown Source + Browser Reader

Status: **implemented (v1)**  
Date: 2026-12-11  
Supersedes: the 2026-12-08 “rendered HTML artifact” design  
Related: [`SHARING.md`](SHARING.md) (mode comparison), [`../server/README.md`](../server/README.md) (deployment and API)

---

## 1. Decision

A share is **the note’s Markdown**, stored in cloud object storage, opened through a **browser reader page on our domain** that renders it with the app’s own reading system.

```text
MD Studio desktop          share service                 Aliyun OSS
  note.md content   ──►   create + store + link   ──►   <id>/note.md
                                                        <id>/meta.json
                                  │
                                  ▼
                    https://<share-domain>/s/<id>
                                  │
                                  ▼
                    browser reader (same CSS/renderers)
```

What the user shares is the file they already have. What the recipient opens is a real web page, not a file download.

### Why not upload a rendered HTML artifact

The previous design exported a self-contained `index.html` (styles, code highlighting and diagrams baked in) and uploaded that. The only real advantage was **embedded local images**. That advantage is deferred anyway: v1 does not upload vault images. Everything else favours storing Markdown:

| | Upload HTML | Upload Markdown (chosen) |
|---|---|---|
| Fidelity to the desktop | A second renderer to maintain; drifts over time | Same CSS, same `marked`, Prism, Mermaid, Viz and markmap |
| Source available | Optional private copy | The stored object *is* the source |
| Renderer improvements | Old links keep old rendering | Old links improve with the reader |
| Upload size | HTML + inlined assets | The `.md` itself (a few KB) |
| Debugging | Inspect generated HTML | Inspect the note |
| Images | Inlined — the one win | Not uploaded in v1 |
| Complexity | Export pipeline + asset inliner | One object per share |

The image gap is visible and honest: the reader replaces local image references with **“Image not included in this share”**, preserving the alt text. Remote `https:` images still load.

### Consequences

- The browser page needs a renderer. It is implemented as a small vanilla JS reader that reuses `app/ui/styles.css` and the same vendored libraries as the desktop app.
- A share is an **immutable snapshot**. Editing the local note later does not change the link; share again to publish a new version.
- Rendering happens **in the visitor’s browser**, not on the server. No headless Chrome, no render queue.

---

## 2. Product shape

### 2.1 Desktop flow

```text
Note toolbar “Share”  /  note context menu “Share to cloud…”
        │
        ▼
Share dialog
  · link expires: 1 hour · 24 hours · 7 days
  · [ ] allow downloading the original .md
  · Create link
        │
        ▼
POST /api/shares  { markdown, title, expiresIn, download }
        │
        ▼
LINK READY
  https://share.example.com/s/8f3c…
  [ Copy ] [ Open page ] [ Stop sharing ]
        │
        ▼
Recent links (copy / open / revoke) kept locally
```

The desktop stores `{id, title, url, createdAt, expiresAt, deleteToken}` in `localStorage` under `mdstudio.shares`. There is no account and no server-side share list; the delete token is the ownership proof.

### 2.2 Browser page

- Read-only article, no app install.
- Title / date / reading time / tags from frontmatter, body from the note.
- Same reading column, fonts, quote, table and code styling as the desktop.
- Diagram cards (Mermaid, DOT, markmap) with a fullscreen zoom/pan viewer.
- Light/dark theme, following the system on first visit and remembered afterwards.
- External links open in a new tab; wiki links are shown as inert text.
- Footer: “Shared from MD Studio”, expiry date, optional **Download .md**.
- Open Graph title/description for chat previews; `noindex, nofollow`.

### 2.3 Mind maps

````markdown
```markmap
# Central topic
## Branch one
- Point A
- Point B
## Branch two
- Point C
```
````

- `markmap` fences render in the desktop Rendered view, in Mdedit block previews, and on the share page.
- The renderer is `markmap-lib` + `markmap-view` (with d3), lazily loaded only when a note contains a markmap block.
- Headings define the hierarchy, nested lists become children, and inline code/emphasis survive. Links and images inside a map are reduced to their text so a map can never navigate or load a remote asset.
- The map is laid out at the reading-column width, serialised to an SVG with a tight `viewBox`, and displayed with the same muted teal/amber palette as the app. The fullscreen viewer provides zoom and pan; the inline map stays static so page scrolling never fights the diagram.
- A classic `#` / `##` / `-` structure is enough; no frontmatter or special plugin is required.

---

## 3. Architecture

### 3.1 Components

| Component | Role |
|---|---|
| Desktop share dialog (`app/ui/app.js`) | Collects options, uploads Markdown, stores local records, revokes |
| Share service (`server/`) | Create/read/revoke API, validation, storage adapter, static reader |
| Aliyun OSS | Durable storage for `note.md` + `meta.json` |
| Browser reader (`server/public/share.js`) | Fetches the note, renders it, lazy-loads diagram engines |

The service has no npm dependencies. OSS requests are signed directly with the V1 HMAC-SHA1 scheme; a local-filesystem adapter is used for development.

### 3.2 Storage layout

```text
mdstudio/shares/<share-id>/
  note.md       # the uploaded Markdown, private
  meta.json     # title, excerpt, createdAt, expiresAt, size, sha256, download, deleteHash
```

`<share-id>` is 128 random bits encoded with base64url (22 characters). It is never derived from the file path or title.

Local development uses the same layout under `server/data/shares/`.

### 3.3 Read path

```text
GET /s/<id>
  → service checks id, metadata and expiry
  → server-rendered shell (title, OG tags, CSP, CSS/JS links)
  → reader fetches GET /api/shares/<id>
  → marked + DOMPurify render the body
  → code highlighted with Prism
  → diagram engines loaded only when needed
```

The Markdown is delivered as JSON, never executed. The page is `no-store`, so revocation and expiry take effect immediately.

---

## 4. API and data

The full request/response contract is in [`../server/README.md`](../server/README.md). Summary:

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/shares` | Create a share from `{markdown, title, expiresIn, download}` |
| `GET` | `/api/shares/:id` | Markdown + metadata for the reader |
| `GET` | `/api/shares/:id/raw` | Download the `.md` when enabled |
| `DELETE` | `/api/shares/:id` | Revoke with `X-Share-Token` |
| `GET` | `/s/:id` | Browser page |
| `GET` | `/api/health` | Service/storage status for Settings → Test connection |

Metadata stored per share:

```json
{
  "format": "mdstudio.share/1",
  "id": "8f3c…",
  "title": "Field notes: the quiet web",
  "excerpt": "A personal folder of plain-text notes…",
  "tags": ["essays", "small-web"],
  "date": "Dec 6, 2026",
  "createdAt": 1796965647528,
  "expiresAt": 1797570447528,
  "size": 1834,
  "sha256": "…",
  "download": true,
  "renderer": "mdstudio-share/1",
  "deleteHash": "…"
}
```

Never stored: vault path, OS username, private frontmatter keys, or the raw delete token.

### Server rendering vs browser rendering

The **shell** is rendered by the service (title, description, OG tags, CSP, asset URLs). The **article** is rendered by the reader in the browser. That split keeps the service small and makes every share automatically benefit from the desktop renderer version.

If a future deployment needs crawlable article HTML (search, link previews with full text), a server-side renderer can be added without changing the storage format. It is deliberately out of scope for v1.

---

## 5. Rendering parity

The reader intentionally mirrors the desktop:

| Concern | Shared source |
|---|---|
| Typography, spacing, colors | `app/ui/styles.css` (served as `/styles.css`) |
| Markdown parsing | vendored `marked` |
| Sanitisation | vendored DOMPurify + stricter tag rules |
| Code highlighting | vendored Prism bundle from the same language files |
| Mermaid / Graphviz | same vendored builds, same theme variables |
| markmap | same libraries, same palette and options |
| Theme palettes | Paper / Night variables from `styles.css` |

What is *not* shared: the app shell (library rail, editor, settings). The share page is intentionally just the reading surface.

Divergences that are acceptable and documented:

- Local images are placeholders.
- Wiki links cannot navigate.
- Mermaid/DOT diagrams are static in the article and zoomable in the viewer.
- The share page follows the reader’s system theme rather than the author’s theme, with a manual toggle.

---

## 6. Security and privacy

Defaults:

- No automatic upload. Explicit **Create link** only.
- Page is read-only, `noindex`, framed denied, CSP-locked.
- Stored Markdown is never publicly served by OSS; the bucket stays private.
- Raw `.md` download is opt-in per share.
- Random 128-bit ids; optional upload token; per-IP rate limit.
- Delete token required to revoke; only its hash is stored.
- Expiry enforced on every read; expired objects are deleted.

Threats and mitigations:

| Threat | Mitigation |
|---|---|
| Malicious HTML/JS inside a note | DOMPurify (no scripts, handlers, `javascript:` URLs, `<style>`), strict CSP |
| Link guessed/enumerated | 128-bit random id, rate limiting |
| Link forwarded publicly | Expiry, revoke, delete token |
| Bucket enumeration | Private bucket, no public domain |
| Credentials leaked to clients | OSS keys live only in the service; desktop never sees them |
| Path traversal | Static server resolves inside known roots |
| Search indexing | `noindex`, `nofollow`, `X-Robots-Tag` |
| Expired page cached | `Cache-Control: no-store` on page and API |

Passwords are not implemented. If added later, client-side AES-GCM with the key in the URL fragment is the preferred route; a server password gate leaks existence timing and needs session handling.

---

## 7. Limits, quotas, cost

Starting limits:

- 1 MB Markdown per share
- 40 shares per IP per hour
- 1 h / 24 h / 7 d lifetimes, 30-day hard cap
- No account; no cross-device share list

Cost is OSS storage plus egress. Notes are measured in kilobytes, so the dominant cost at personal scale is request count. Abuse control (rate limit, optional upload token) matters more than capacity.

For mainland China, Aliyun OSS plus a filed domain is the practical deployment; Cloudflare R2 is cheaper globally but slower or unreliable without a China network.

---

## 8. What is implemented

- Desktop: toolbar share button, note context-menu entry, share dialog (expiry, download toggle), result view with copy/open/revoke, recent-links list, Settings → Cloud sharing with **Test connection**.
- Service: create/read/revoke, Markdown validation, local and OSS storage, expiry sweep, rate limit, optional upload token, CORS for the Tauri WebView, strict CSP, static asset serving from the app bundle.
- Reader: Markdown + GFM, Prism code blocks, Mermaid, DOT, **markmap**, image placeholders, wiki-link handling, light/dark theme, fullscreen diagram viewer, download link, Open Graph tags.
- Tests: `npm test` in `server/` (18 tests).

Not implemented: vault images, passwords, accounts, multi-note bundles, web editing, analytics.

---

## 9. Roadmap

### Next (high value)

1. **Images** — upload referenced vault images next to `note.md` and rewrite URLs; report missing images before upload.
2. **Update a share** — keep the id, replace `note.md`, bump `renderer`/`updatedAt`; UI “Update link”.
3. **Share list on the server** — signed-in (or token-scoped) list for managing links across devices.

### Later

4. Password protection (client-side encryption).
5. Custom domain per workspace; branded covers.
6. Server-side prerender for SEO/social previews.
7. Cleanup lifecycle automation in OSS for abandoned drafts.

---

## 10. Acceptance criteria

- A note with Chinese text, headings, lists, quotes, a table, code, Mermaid, DOT and a markmap block uploads in one action.
- The link opens on phone Safari/Chrome/WeChat browser and looks like the desktop reading view.
- The mind map renders as a real tree, not as a code block.
- Local images show a clear placeholder instead of a broken icon; no request to a missing relative path.
- The page makes no third-party requests except explicitly referenced `https:` images.
- Expired links return `410`; revoked links return `404` immediately.
- The raw `.md` is downloadable only when the author enabled it.
- Malicious HTML in a note cannot execute.
- The desktop can copy, open and revoke a link, and remembers recent links across restarts.
- `npm test` passes; `node scripts/oss-check.mjs` succeeds against a real bucket.

---

## 11. Open decisions

1. **Default expiry** — currently 24 h in the dialog.
2. **Managed vs self-hosted service** — the repo ships a self-hostable service; a hosted `share.mdstudio.app` would need abuse handling and filing.
3. **Image upload** — next milestone; needs a size budget and a privacy decision (vault images may contain private material).
4. **Accounts** — anonymous + delete token is enough for v1; accounts unlock cross-device management.
5. **Renderer version pinning per share** — currently every share uses the latest reader; pin only if a renderer regression must not affect old links.
