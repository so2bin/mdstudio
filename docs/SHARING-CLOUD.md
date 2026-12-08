# MD Studio Cloud Sharing — File-Level Design

Status: **chosen direction / design only**  
Date: 2026-12-08  
Related: [`SHARING.md`](SHARING.md) — broader sharing modes and alternatives

---

## 1. Direction

Adopt **file-level cloud sharing**:

> One note = one independent share. Upload that note’s content to cloud object storage, get a short link, and open it in a mobile browser without MD Studio.

This is **not** vault synchronization, folder sync, or a multi-file knowledge-base publisher. It is an explicit, per-file sharing action with its own lifecycle:

- upload
- link
- expiry
- revoke
- optional download of the original `.md`

Each share is immutable by default. Editing the local note later does not silently change the link; the user can share again or explicitly update the existing share.

---

## 2. The key decision: what exactly gets uploaded?

“Upload the Markdown file” can mean two different products:

### Option A — upload the rendered artifact (recommended)

The desktop app converts the Markdown to a self-contained, mobile-friendly HTML page, then uploads:

- `index.html` — public, read-only share page
- `source.md` — optional, private downloadable source copy
- `manifest.json` — metadata, hash, expiry

The phone opens `index.html` from CDN/object storage. No server-side Markdown renderer is needed.

### Option B — upload raw `.md`, render on read

The desktop app uploads:

- `.md`
- images/assets
- metadata

A share service renders the page on request (or on upload) using a server-side Markdown pipeline.

### Comparison

| | A. Rendered artifact | B. Raw Markdown + render service |
|---|---|---|
| Phone page quality | Full control, identical to app | Depends on server renderer |
| Mermaid/DOT | Pre-rendered at export; no headless browser on server | Needs server-side browser/Graphviz |
| Backend complexity | Low: storage + metadata | High: render workers, cache, fonts |
| Immutable snapshot | Natural | Needs versioning |
| Source `.md` availability | Can include private copy | Always available |
| Server cost/security | Static object + CDN | Render farm + attack surface |
| Recommended MVP | **Yes** | Later, if dynamic re-render is required |

### Recommendation

**Upload the rendered `index.html` as the public artifact, and optionally keep the original `.md` as a private object.**  
This still satisfies “file-level upload”: the note is the unit of sharing, and the original file can be downloaded from the share page if enabled.

If the product later needs server-side rendering, theme changes without re-upload, or a web editor, the stored `source.md` makes that migration possible.

---

## 3. Product shape

### 3.1 User flow

```text
Local note (.md + assets)
        │
        ▼
Share dialog
  · expiry: 1h / 24h / 7d
  · include source .md download? (optional)
  · password? (later)
        │
        ▼
Share Engine renders a single HTML artifact
        │
        ▼
Metadata API creates share + presigned PUT
        │
        ▼
Direct upload to object storage
        │
        ▼
Finalize; copy link / show QR
        │
        ▼
Phone browser → CDN/Worker → index.html
```

### 3.2 Desktop UI

Entry points:

- note toolbar **Share**
- note context menu **Share to cloud…**
- **Share file…** for an arbitrary `.md` outside the vault

Dialog:

```text
SHARE TO CLOUD
Field notes: the quiet web

Link expires
[ 1 hour ] [ 24 hours ] [ 7 days ]

[x] Allow downloading the original .md
[ ] Password protection (later)

Uploading  ███████░░░  68%
```

After upload:

```text
LINK READY
https://share.mdstudio.app/s/8f3c…

[ Copy link ] [ Show QR ] [ Open page ]

Expires: Dec 15, 2026 · 22:00
[ Stop sharing ]
```

### 3.3 Mobile page

- Read-only article, no app install.
- Title, date, tags, TOC.
- Responsive 17–18px typography.
- Horizontal scrolling for tables/code.
- Images and diagrams embedded.
- External links open in a new tab.
- Optional footer:
  - “Download original .md”
  - “Shared from MD Studio”
- Open Graph metadata so chat apps show a useful preview card.
- `noindex,nofollow`.
- No login for public links.

---

## 4. Architecture

### 4.1 Managed service (recommended default)

```text
┌──────────────────────┐
│ MD Studio desktop    │
│ Tauri + WebView      │
│                      │
│  Share renderer      │
│  native uploader     │
└───────┬──────────────┘
        │ 1. create share
        ▼
┌──────────────────────┐
│ Share control plane  │
│ Worker / small API   │
│                      │
│  auth / quotas       │
│  share metadata      │
│  presigned upload    │
│  expiry / revoke     │
└───────┬──────────────┘
        │ 2. presigned PUT
        ▼
┌──────────────────────┐
│ Object storage       │
│ S3 / R2 / OSS        │
│                      │
│  index.html          │
│  source.md (private) │
│  manifest.json       │
└───────┬──────────────┘
        │ 3. serve page
        ▼
┌──────────────────────┐
│ CDN / Worker /       │
│ custom domain        │
└───────┬──────────────┘
        │
        ▼
   phone browser
```

Why a control plane even for “just a file”:

- issue scoped presigned upload URLs without shipping cloud credentials in the desktop app
- store expiry, revocation, source-download flag, password hash later
- enforce quotas and delete objects
- provide a stable public URL/domain
- keep the large HTML bytes out of the API

### 4.2 Bring-your-own bucket (alternative)

For users who already have S3/OSS:

- Desktop uploads directly with configured credentials or a presigned URL generated by the user’s own tooling.
- Public bucket + lifecycle rule = simple, no metadata service.
- Private bucket + signed URL = link expires, but cannot have stable revocation/password without extra service.
- No central quota, abuse handling, or share list.

This is useful as an advanced option, not the default.

### 4.3 Static-only fallback

If no backend is acceptable at all:

- Export a self-contained `.html` locally.
- User uploads it to their own static host or sends the file.
- This is the existing `SHARING.md` portable mode.

The cloud design should not block this fallback.

---

## 5. Storage layout

One share is one prefix:

```text
shares/
  <share-id>/
    index.html          # public, immutable, sanitized
    manifest.json       # metadata; public or internal
    source.md           # private, optional
```

`share-id` is a random 128-bit URL-safe string, not derived from the note path or title.

If assets are not inlined:

```text
shares/
  <share-id>/
    index.html
    assets/
      <sha256>.<ext>
    source.md
```

Recommendation: **inline assets into `index.html` by default** (single upload, single object, no relative path bugs). Use an assets directory only when the artifact exceeds the single-file budget.

### Manifest

```json
{
  "format": "mdstudio.share/1",
  "id": "8f3c...",
  "title": "Field notes: the quiet web",
  "createdAt": "2026-12-08T22:00:00+08:00",
  "expiresAt": "2026-12-15T22:00:00+08:00",
  "sourceHash": "sha256:...",
  "sourceAvailable": true,
  "rendererVersion": "0.3.3",
  "size": 183420
}
```

Do not put private vault paths, usernames, or frontmatter fields in the public manifest.

---

## 6. Upload flow and API

### 6.1 Create share

```http
POST /v1/shares
Content-Type: application/json

{
  "title": "Field notes: the quiet web",
  "sourceHash": "sha256:...",
  "size": 183420,
  "expiresIn": 604800,
  "sourceAvailable": true
}
```

Response:

```json
{
  "shareId": "8f3c...",
  "uploadUrl": "https://storage.example/...&signature=...",
  "uploadHeaders": { "Content-Type": "text/html; charset=utf-8" },
  "publicUrl": "https://share.mdstudio.app/s/8f3c...",
  "expiresAt": "2026-12-15T22:00:00+08:00"
}
```

### 6.2 Upload

The native Tauri side uploads `index.html` with a single PUT.

- No `text/html` execution on the API server.
- Content-Type forced to `text/html; charset=utf-8`.
- Max size enforced server-side.
- Optional `source.md` uploaded to a **private** object with a separate presigned URL.

### 6.3 Finalize

```http
POST /v1/shares/8f3c.../finalize

{ "size": 183420, "sourceHash": "sha256:..." }
```

The server verifies object existence/size and marks the share `ready`.

### 6.4 Revoke

```http
DELETE /v1/shares/8f3c...
```

Deletes objects and metadata; public URL returns 410/404.

### 6.5 Metadata

```http
GET /v1/shares/8f3c.../meta
```

Used by the desktop “Shared links” list and by the page service for expiry checks.

### 6.6 Local share records

The desktop app keeps a local `shares.json` (not synced):

```json
[
  {
    "id": "8f3c...",
    "title": "Field notes: the quiet web",
    "url": "https://share.mdstudio.app/s/8f3c...",
    "createdAt": 1790000000,
    "expiresAt": 1790604800,
    "status": "ready"
  }
]
```

This enables a **Shared links** panel and local revoke shortcuts.

---

## 7. Serving the page

### Managed service

Route:

```text
GET https://share.mdstudio.app/s/<share-id>
```

Worker behavior:

1. Validate ID format.
2. Look up metadata.
3. If missing/revoked/expired → 404/410.
4. Fetch `index.html` from object storage.
5. Add/verify security headers and cache headers.
6. Return the page.

Caching:

- HTML is immutable; `Cache-Control: public, max-age=300` or edge cache with revocation purge.
- On revoke, delete object and purge cache by key.
- Do not cache expired pages at the edge indefinitely.

Security headers:

```text
Content-Security-Policy: default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
X-Frame-Options: DENY
```

If a password/decrypt script is added later, use a hash-based CSP and a minimal trusted script.

### BYO bucket

- Public object URL is the share URL.
- No expiry enforcement beyond bucket lifecycle.
- No password/revocation UI beyond deleting the object.
- Use a random key; never use the note filename as the public key.

---

## 8. What gets rendered

The share renderer is the same core as the app’s Rendered view, with sharing-specific rules:

1. Parse frontmatter; expose only title/date/tags.
2. Render GFM:
   - headings, lists, quotes, tables, code, links
   - `{width=50%}` images
   - `<br/>` in table cells
3. Sanitize with DOMPurify.
4. Resolve local images:
   - inline as data URLs
   - downscale to ≤1600px long edge
   - absolute/external images are not fetched by default
5. Pre-render Mermaid and DOT to inline SVG:
   - no Mermaid runtime on the phone
   - fallback to code block if render fails
6. Highlight code with Prism CSS, inline.
7. Add mobile article CSS and TOC.
8. Add Open Graph tags:
   - `og:title`
   - `og:description` from excerpt
   - `og:type=article`
   - optional generated cover image (later)
9. Add strict CSP and `noindex`.
10. Optionally add a **Download .md** link to the private source object.

The public page must be deterministic for the same source and renderer version; store `sourceHash` + `rendererVersion` in the manifest.

---

## 9. Security and privacy

### Defaults

- No automatic upload. Explicit **Share** action only.
- Public page is read-only.
- Raw `.md` is **not** publicly served by default.
- No vault path, local username, or private frontmatter in URLs/manifest.
- Share page sanitized and CSP-locked.
- Random 128-bit share IDs.
- Expiry and revoke.

### Threats

| Threat | Mitigation |
|---|---|
| Note contains malicious script | DOMPurify; no scripts in artifact; strict CSP |
| Source `.md` leaks | private object; separate signed URL; default off |
| Link guessed/enumerated | 128-bit random ID; rate limiting |
| Link forwarded publicly | expiry; revoke; optional password |
| Path traversal via assets | resolve within asset root; reject `..` |
| Upload abuse | quotas; max size; content-type allowlist; abuse reporting |
| Object storage credentials leaked | presigned URLs only; never ship keys |
| Expired page still cached | Worker metadata check + purge on revoke |
| Search indexing | `noindex,nofollow`; robots.txt |
| Sensitive metadata in OG tags | only title/excerpt explicitly approved |

### Password protection (later)

Preferred approach:

- Encrypt HTML client-side with AES-GCM.
- Password-derived key; key material in URL fragment (`#k=...`) so it is never sent to the server.
- Shared page decrypts in browser.
- Requires a small trusted script and CSP hash.
- Password hash/verifier not stored in plaintext.

Alternative: Worker checks a password cookie before serving; simpler UX but requires backend auth and leaks existence timing. Choose after product validation.

---

## 10. Quotas, expiry, costs

Suggested MVP limits:

- Max share artifact: **20 MB**
- Max source `.md`: **5 MB**
- Max shares per install/day: **50**
- Expiry choices: 1 hour / 24 hours / 7 days
- Max expiry: 30 days
- Anonymous sharing: yes, rate-limited by install ID + IP
- Signed-in sharing (later): higher quotas and share management

Cost profile:

- Object storage: cents per GB-month.
- CDN egress: provider-dependent; R2 has no egress fee, OSS/COS may charge.
- Worker requests: negligible for small volumes.
- Main cost is abuse/moderation if the service becomes public.

For China accessibility:

- Cloudflare R2 may be slow or unreliable without a China network.
- Aliyun OSS + CDN or Tencent COS + CDN is likely better for mainland users, but requires ICP/domain/compliance planning.
- This is a deployment decision, not a format decision.

---

## 11. Desktop implementation shape

### New Rust commands (suggested)

```rust
#[tauri::command]
fn cloud_create_share(request: CloudShareRequest) -> Result<CloudShareDraft, String>;

#[tauri::command]
fn cloud_upload_share(draft: CloudShareDraft, html: String, source: Option<String>) -> Result<CloudShareResult, String>;

#[tauri::command]
fn cloud_finalize_share(id: String) -> Result<CloudShareResult, String>;

#[tauri::command]
fn cloud_revoke_share(id: String) -> Result<(), String>;

#[tauri::command]
fn cloud_list_shares() -> Result<Vec<CloudShareRecord>, String>;
```

### Frontend modules

```text
share/
  render-share.js      # Markdown/assets/diagrams → HTML
  share-dialog.js      # options, progress, link/QR
  share-records.js     # local list of shared links
```

### Config

- Service base URL
- Optional custom share domain
- Timeout/retry policy
- Local share records path
- Provider/bucket config only for BYO mode

Never store cloud secret keys in localStorage or the frontend.

### Failure handling

- Upload interrupted → resume/retry; keep draft id.
- Finalize failure → do not show link; offer retry/delete.
- Expired draft → cleanup.
- Offline → keep local HTML and offer local export instead.

---

## 12. Phases

### Phase 1 — cloud artifact MVP (3–5 days)

- Render self-contained HTML.
- Create share + presigned upload.
- Upload `index.html`; finalize.
- Copy link + QR.
- Expiry 24h/7d.
- Revoke/delete.
- Mobile page with responsive CSS, diagrams, images.
- No password, no source download yet.

### Phase 2 — source copy + share management (2–3 days)

- Optional private `source.md`.
- **Download original** button with signed URL.
- Shared links list in desktop settings.
- Revoke from list.
- Share count/quota UI.

### Phase 3 — password / custom domain (2–3 days)

- Client-side encrypted page or Worker password gate.
- Custom domain/branding.
- Open Graph cover image.
- Signed-in quotas.

### Phase 4 — optional server rendering

Only if needed:

- server-side renderer for updates/themes
- web editor
- multi-note bundle
- analytics (privacy-preserving)

---

## 13. Acceptance criteria

- A local note with Chinese text, tables, code, images, Mermaid, and DOT can be uploaded in one action.
- Phone Safari/Chrome/WeChat browser opens the link and renders correctly.
- No network requests to third-party domains from the page.
- Raw `.md` is not publicly accessible unless the user enabled download.
- Share link expires at the selected time.
- Revoke makes the link return 404/410 promptly.
- Link ID is random and not derived from the note path/title.
- Upload progress, retry, and cancel work.
- Large artifact over 20MB fails with a clear message and no orphan object.
- Source `.md` with malicious HTML/scripts cannot execute on the share page.
- Shared page has correct OG title/description for chat previews.
- Desktop app can list and revoke its shares.

---

## 14. Open decisions

1. **Managed service vs bring-your-own bucket** — recommendation: managed service for normal users, BYO as advanced.
2. **Provider** — Cloudflare R2 (cheap/global) vs Aliyun OSS (China) vs S3.
3. **Domain** — `share.mdstudio.app` vs custom domain.
4. **Accounts** — anonymous first, optional sign-in later.
5. **Source download** — default off, opt-in per share.
6. **Password** — Phase 3, or required for all shares?
7. **TTL default** — 24h or 7d?
8. **Abuse policy** — public service requires reporting/takedown workflow.
9. **Multi-note bundles** — out of scope for file-level v1.

---

## 15. Recommendation

Ship **file-level cloud sharing with rendered HTML as the public artifact**:

1. One note → one self-contained HTML snapshot.
2. Direct upload to object storage via presigned URL.
3. Public link served by CDN/Worker, mobile-friendly and read-only.
4. Optional private `source.md` for download/portability.
5. TTL + revoke + quotas from day one.
6. Defer server-side Markdown rendering, password protection, and multi-note bundles.

This keeps the implementation small, stays consistent with MD Studio’s local-first model, and still gives the phone a real web page rather than a raw Markdown download.
