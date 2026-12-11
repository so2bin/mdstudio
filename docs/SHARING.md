# MD Studio Sharing — Top-Level Design

Status: **comparison / background**  
Date: 2026-12-08 (direction updated 2026-12-11)  
Scope: share a local Markdown note (vault note or an arbitrary `.md` file on the computer) so it can be opened on a phone or another browser.

> **Direction update (2026-12-11):** the chosen share format is **raw Markdown stored in object storage and rendered by a browser reader**, not a portable HTML artifact. The implemented design is in [`SHARING-CLOUD.md`](SHARING-CLOUD.md). Portable HTML remains a useful offline archive/export, but it is no longer the public share format. This document is kept as the comparison of HTML, LAN/QR and cloud modes.

---

## 1. Goals

1. A user can share one Markdown note without converting it by hand.
2. The shared page is **read-only**, mobile-friendly, and preserves the reading experience:
   - headings, lists, quotes, tables, code blocks
   - images
   - Mermaid and Graphviz/DOT diagrams
   - internal and external links
3. Sharing works for:
   - a note inside the current vault
   - an arbitrary Markdown file chosen from disk
4. The default path is **local-first and private**: no upload unless the user explicitly chooses a cloud mode.
5. The shared artifact must remain readable without MD Studio installed.

## 2. Non-goals (for v1)

- Collaborative editing on the phone.
- Sharing a whole vault or folder as a browsable site.
- Real-time sync between desktop and phone.
- A permanent public hosting service managed by MD Studio.
- Server-side Markdown rendering as the only path.

---

## 3. Three delivery shapes

There is no single delivery mechanism that is best for every case. The design should expose three shapes behind one **Share** action.

| Shape | How the phone opens it | Needs desktop app running? | Needs network? | Needs account/cloud? | Privacy | Recommendation |
|---|---|---|---|---|---|---|
| **A. Portable HTML** | Open the saved `.html` file in a browser | No | No | No | Highest | Ship first |
| **B. LAN link + QR** | Scan QR, open `http://192.168.x.x:port/s/<token>` | Yes | Same Wi-Fi | No | High | Ship second, best “one tap on phone” |
| **C. Cloud link** | Open `https://…/s/<token>` | No | Yes | Yes (S3/OSS or hosted service) | Medium | Optional, after storage integration |

### Important product distinction

A standalone `.html` file is excellent for archiving and for sending as a file, but mobile chat apps do not always open an HTML attachment in a browser. When the requirement is “scan and read on my phone now”, **LAN link** is the reliable path. When the requirement is “send a link to someone outside my Wi-Fi”, **cloud link** is required.

**Recommended v1: A + B.** Add C later without changing the note format or renderer.

> **Update (2026-12-11):** C was implemented first, but with **Markdown as the stored artifact** and a browser reader on our domain, not with a pre-rendered HTML page. Portable HTML (A) is still a reasonable local export; LAN/QR (B) is deferred. See [`SHARING-CLOUD.md`](SHARING-CLOUD.md).

---

## 4. User journeys

### J1 — Share a vault note to my phone over Wi-Fi

1. Open a note.
2. Click **Share** in the note toolbar or note context menu.
3. Choose **Wi-Fi / QR**.
4. MD Studio starts an ephemeral local server and shows a QR code and URL.
5. Scan the QR on the phone.
6. Read the mobile page.
7. Click **Stop sharing** or wait for expiry; the URL stops working.

### J2 — Export a portable HTML file

1. Open a note or choose **Share file…** for an arbitrary `.md`.
2. Choose **Offline HTML**.
3. Save `<title>.html`.
4. Send it via AirDrop, email, USB, cloud drive, or chat.
5. Open it in any browser; no network requests.

### J3 — Share an arbitrary Markdown file

1. `Share → Share file…`.
2. Select `C:\...\document.md`.
3. The app treats the file’s parent directory as the asset root.
4. Export HTML or start a LAN share.
5. If an image resolves outside the selected asset root, ask before embedding it.

### J4 — Publish a temporary link (later)

1. Choose **Cloud link**.
2. Select expiry (1 hour / 1 day / 7 days).
3. Upload a static artifact to the configured S3/OSS bucket.
4. Copy or share the URL.
5. Revoke early if needed.

---

## 5. Architecture

```text
┌─────────────────────────────┐
│ Tauri WebView (UI)          │
│  Share dialog / QR / status │
└──────────────┬──────────────┘
               │ ShareRequest
┌──────────────▼──────────────┐
│ Share Engine (frontend)     │
│  markdown → sanitized HTML  │
│  resolve assets             │
│  pre-render diagrams        │
│  inline theme CSS           │
└──────────────┬──────────────┘
               │ ShareArtifact (single HTML string)
┌──────────────▼──────────────┐
│ Native Share Service (Rust) │
│  write file                 │
│  start/stop LAN server      │
│  optional cloud upload      │
└───────┬─────────────┬───────┘
        │             │
   Save dialog    LAN / Cloud
        │             │
   .html file     phone browser
```

### Why render in the WebView?

The desktop app already has:

- vendored `marked`
- DOMPurify
- Prism
- Mermaid
- Viz.js/Graphviz
- the reading typography and diagram code

Reusing those avoids a second Markdown renderer and keeps the shared page visually consistent with the app. Rust should own file I/O, networking, expiry, and future uploads, not Markdown semantics.

For a future headless/CLI exporter, the same `ShareEngine` can be extracted into a pure JS module and run in Node; that is not required for v1.

---

## 6. Share artifact model

```ts
type ShareMode = "offline" | "lan" | "cloud";

interface ShareSource {
  kind: "vault-note" | "local-file";
  path: string;          // absolute or vault-relative
  assetRoot: string;     // usually the containing directory
  title?: string;
}

interface ShareOptions {
  mode: ShareMode;
  theme: "paper" | "sepia" | "night";
  includeImages: boolean;
  includeDiagrams: boolean;
  includeToc: boolean;
  expiresInMs?: number;  // lan/cloud
}

interface ShareArtifact {
  format: "mdstudio.share/1";
  title: string;
  html: string;
  bytes: number;
  images: number;
  diagrams: number;
  warnings: string[];
}

interface ShareSession {
  id: string;
  source: ShareSource;
  mode: "lan" | "cloud";
  url: string;
  token: string;
  createdAt: number;
  expiresAt: number;
}
```

The artifact is **one HTML file** for offline mode. For LAN/cloud, the same bytes are served/uploaded; no asset directory is required.

---

## 7. Rendering pipeline

### 7.1 Source parsing

1. Read Markdown as UTF-8.
2. Preserve the original file; sharing is always read-only.
3. Strip frontmatter for body rendering but extract only safe presentation fields:
   - `title`
   - `date`
   - `tags`
4. Do **not** expose arbitrary frontmatter keys.
5. If the note has no title, derive one from the first H1 or filename.

### 7.2 Markdown → HTML

Reuse the app’s current renderer, but with sharing-specific rules:

- `marked` with GFM tables
- DOMPurify sanitization
- `target="_blank"` + `rel="noreferrer noopener"` for external links
- tables wrapped in a horizontal-scroll container
- image width syntax `{width=50%}` honored
- `<br/>` in table cells honored
- unresolved wiki links become plain text unless a future “include linked notes” option is enabled

Raw HTML should follow the same sanitization policy as the app. A shared page must never execute untrusted note scripts.

### 7.3 Assets

- Resolve vault-relative and note-relative image paths.
- Read through the existing safe asset resolver.
- Default: inline images as `data:` URLs so the page is single-file.
- Downscale very large images before embedding (target ≤ 1600px long edge).
- If total artifact size would exceed the configured budget, either:
  - warn and omit optional images, or
  - offer a `.zip` bundle with `index.html` + `assets/`.
- Remote images are **not fetched by default**; remote URLs remain external and require network, or the user enables “download remote images” explicitly.

### 7.4 Mermaid and DOT

Pre-render diagrams **at export time** to inline SVG using the same renderer as the app:

- avoids shipping a large Mermaid runtime to the phone
- keeps the page offline-capable
- strips scripts/foreignObject where possible
- if a diagram fails to render, fall back to a readable code block and add a warning

### 7.5 HTML template

The exported document should be a small, self-contained page:

```html
<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex,nofollow">
    <title>…</title>
    <style>/* responsive share theme */</style>
  </head>
  <body>
    <main class="share-article">
      <header class="share-byline">…</header>
      <article>…</article>
    </main>
  </body>
</html>
```

Design constraints:

- max-width around 720–760px
- body text 17–18px, line-height 1.7
- 20–24px side padding on phones
- images `max-width:100%`
- tables and code blocks horizontally scrollable
- no external CSS, fonts, or scripts
- system font stack, including Chinese system fonts
- print stylesheet included (optional but cheap)

### 7.6 CSP

For a static page with no scripts:

```text
default-src 'none';
img-src data:;
style-src 'unsafe-inline';
font-src data:;
base-uri 'none';
form-action 'none';
```

If a theme toggle or copy button is added later, use a strict inline script with a nonce/hash rather than allowing arbitrary scripts.

---

## 8. Shape A — Portable HTML

### Flow

```text
Share → Offline HTML → choose theme/options → Save as…
→ write single .html → Open / Show in Explorer
```

### Native API

```rust
#[tauri::command]
fn share_export_html(request: ShareExportRequest) -> Result<ShareExportResult, String>;
```

Rust responsibilities:

- validate destination path
- write UTF-8 HTML
- return byte size and path

### UX details

- Default filename: `<slug>.html`
- Do not overwrite silently; use the native save dialog.
- After save: **Open** and **Show in folder**
- Show artifact size and warnings (e.g. “3 images omitted, artifact would exceed 20 MB”).
- Allow **Copy HTML**? Not necessary for v1; save file is clearer.

### Limitations to communicate

- Sending `.html` through some chat apps may show it as a file rather than opening it.
- For one-tap phone reading, use LAN or cloud.

---

## 9. Shape B — LAN link + QR

### Flow

```text
Share → Wi-Fi / QR → Start
→ bind ephemeral server → show QR + URL + countdown
→ phone scans → page opens
→ Stop or expiry
```

### Server design

- One active LAN share at a time is enough for v1.
- Bind to `0.0.0.0` on an ephemeral port (`:0`), then report the LAN IP.
- Routes:
  - `GET /s/<token>` → the generated HTML
  - `GET /health` → internal readiness only
  - everything else → 404
- No directory listing.
- No arbitrary file path in the URL; the token maps to an in-memory artifact.
- Token: 128-bit random, URL-safe.
- Default expiry: 30 minutes; UI can offer 10/30/60.
- Stop button shuts down the listener immediately.
- On app exit, stop automatically.

### QR and URL

- Generate QR in the app (no third-party QR service).
- Show both QR and a readable URL with a **Copy** button.
- If multiple network interfaces exist, use the primary private IPv4 address and show a picker/fallback URL if needed.
- Warn that both devices must be on the same network.
- Windows may show a firewall prompt on first use; explain this once.

### Security

- High-entropy token, no predictable note IDs in the URL.
- Read-only artifact only.
- Optional PIN for sensitive notes (phase 2.5).
- Rate-limit failed token attempts.
- CSP as above.
- No CORS credentials, no cookies.
- The page is available to anyone on the LAN who has the URL; the UI must state this plainly.

### Native API

```rust
#[tauri::command]
fn share_start_lan(request: ShareLanRequest) -> Result<ShareLanSession, String>;

#[tauri::command]
fn share_stop_lan(session_id: String) -> Result<(), String>;
```

Returns:

```json
{
  "id": "…",
  "url": "http://192.168.1.20:53121/s/…",
  "expiresAt": 1790000000000,
  "qrSvg": "…"
}
```

---

## 10. Shape C — Cloud link (later)

### Options

1. **User's S3/OSS bucket** (best fit for this app’s local-first/S3 design):
   - upload static HTML with a random object key
   - optional signed URL
   - lifecycle rule for expiry
   - revoke by deleting the object
2. **MD Studio hosted service** (future product decision):
   - requires accounts, abuse handling, storage, privacy policy, and a domain
   - not part of the first implementation

### Recommended initial cloud behavior

- Disabled until storage is configured.
- Upload only after explicit confirmation.
- Random 128-bit key; no title/path in the URL.
- `noindex`; no public listing.
- Default expiry 7 days; revoke deletes the object.
- Optional client-side password encryption:
  - derive AES-GCM key from password with PBKDF2/Argon2
  - put the key material in the URL **fragment** (`#k=…`) so it is not sent to the server
  - page decrypts in the browser
  - this requires a small trusted script; defer to a later phase.

### Why not v1

Cloud sharing introduces backend/account/abuse/security work. The portable HTML and LAN modes deliver most of the value without any of that.

---

## 11. UI / UX

### Entry points

- Note topbar: a **Share** icon
- Note right-click menu: **Share…**
- Vault menu / app menu: **Share a file…** for arbitrary local `.md`

### Share dialog

```text
SHARE NOTE
Share “Field notes: the quiet web”

[ Offline HTML ] [ Wi-Fi / QR ] [ Cloud link (setup) ]

Theme: Paper / Sepia / Night
[x] Include images
[x] Include diagrams
[x] Include table of contents

[ Preview ]                         [ Save HTML ]
```

### LAN panel

```text
SHARING OVER WI-FI
Scan with your phone

[ QR CODE ]

http://192.168.1.20:53121/s/8f3…
Copy link

Expires in 29:41
[ Stop sharing ]
```

### Mobile page

- No app chrome
- Title, date, tags
- Article typography
- Optional sticky mini TOC on wider phones/tablets
- code blocks scroll horizontally
- tables scroll horizontally
- external links open in a new tab
- footer: “Shared from MD Studio · Read-only”

### Accessibility

- semantic `<main>`, `<article>`, `<nav>`
- visible focus styles
- sufficient contrast in all three themes
- QR has a text fallback URL

---

## 12. API boundaries (suggested)

Frontend:

```ts
share.prepare(source, options): Promise<ShareArtifact>
share.exportHtml(artifact, destination?): Promise<{path: string}>
share.startLan(artifact, options): Promise<ShareLanSession>
share.stopLan(id): Promise<void>
share.uploadCloud(artifact, options): Promise<ShareCloudSession> // later
```

Rust:

```rust
prepare is frontend-only
write_share_html
start_lan_share
stop_lan_share
list_lan_sessions
upload_share_cloud // later
```

The **artifact** crosses the boundary as a string; Rust never needs to understand Markdown.

---

## 13. Security and privacy model

### Defaults

- No network activity for offline HTML.
- No upload without explicit user action.
- No arbitrary file access through the LAN server.
- Share page is read-only.
- Raw HTML from notes is sanitized.
- External links use `noopener/noreferrer`.

### Threats and mitigations

| Threat | Mitigation |
|---|---|
| Malicious script in note | DOMPurify; strict CSP; no raw script in artifact |
| Path traversal in image/link | reuse `safe_path`/asset resolver; asset root boundary |
| LAN URL guessed | 128-bit token; short TTL; stop control |
| LAN page indexed | no public DNS; `noindex`; local network only |
| Cloud link leaked | random key; expiry; revoke; optional password |
| Oversized artifact | image downscale; size budget; warnings |
| Sensitive frontmatter leaked | only title/date/tags are copied |
| Unintended external requests | CSP `default-src 'none'`; remote images off by default |

### Not solved in v1

- Screenshot/recording by the recipient.
- A malicious device on the same LAN with the URL.
- DRM or watermarking.

---

## 14. Performance and limits

Initial targets:

- Artifact ≤ **20 MB** for single-file HTML
- Images downscaled to ≤ 1600px long edge
- Maximum 100 images? practical soft warning
- Diagram SVGs must not contain external resources
- LAN first page load ≤ 1s on same Wi-Fi for a typical note
- Export a typical 200KB note + 3 images in < 2s

If the artifact exceeds the budget:

1. warn with a breakdown
2. offer “export ZIP bundle” (HTML + assets)
3. offer “omit remote/unused images”

---

## 15. Phased implementation

### Phase 0 — extract and stabilize renderer (½–1 day)

- Extract `renderShareHtml(markdown, assets, options)` from current preview code.
- Add fixtures and snapshot tests.
- Ensure the share renderer uses the same Markdown semantics as Rendered/Split.

### Phase 1 — portable HTML (2–3 days)

- Share button / dialog
- arbitrary local file picker
- asset embedding and image downscale
- pre-render Mermaid/DOT
- save dialog, Open / Show in Explorer
- mobile CSS and CSP
- test on iPhone Safari and Android Chrome

### Phase 2 — LAN QR (2–3 days)

- Rust ephemeral HTTP server
- token, expiry, stop
- QR generation
- firewall/network guidance
- end-to-end phone test

### Phase 3 — cloud link (3–5 days after storage exists)

- S3/OSS upload adapter
- random keys, TTL, revoke
- optional password encryption
- share history/cleanup

### Phase 4 — bundle / multi-note (optional)

- share a note plus linked notes
- table of contents across notes
- zip or mini static site
- offline search (optional)

---

## 16. Acceptance criteria

### Portable HTML

- Opens on desktop Chrome/Edge with no network.
- Opens on iPhone Safari and Android Chrome from Files/downloads.
- Headings, tables, code, images, Mermaid, DOT render.
- No external network requests (verified in DevTools).
- Note scripts do not execute.
- Chinese text, emoji, long URLs, and `<br/>` tables are correct.
- Artifact size and image warnings are accurate.

### LAN

- QR scan opens the note on a phone on the same Wi-Fi.
- Stop sharing immediately returns 404/connection refused.
- Expiry stops the server.
- URL token is not derived from the note path.
- No directory or arbitrary file route works.
- Server shuts down on app exit.

### Arbitrary file

- A file outside the vault can be shared.
- Relative images resolve from the file’s directory.
- Files outside the asset root require confirmation or are skipped.

---

## 17. Open decisions

1. **Cloud provider**: use the user's S3/OSS bucket, or a hosted MD Studio service?
2. **Default expiry**: 30 minutes for LAN; 24 hours or 7 days for cloud?
3. **Password-protected links**: required for v1, or later?
4. **Wiki links**: leave as text, or expand linked notes into a bundle?
5. **Share theme**: default to Paper regardless of the desktop theme, or mirror the current theme?
6. **Mobile editing**: explicitly out of scope, or a future “open in MD Studio” deep link?
7. **Custom domain / branding** for cloud pages.

---

## 18. Recommendation

Build **A + B** first:

1. **Portable HTML** gives a durable, private, offline artifact that works anywhere and requires no infrastructure.
2. **LAN + QR** gives the “open it on my phone right now” experience that a local HTML attachment cannot reliably provide.
3. **Cloud link** comes after the storage layer, accounts/abuse decisions, and a domain are settled.

This keeps the core product local-first, avoids turning MD Studio into a hosting service prematurely, and still covers the two real sharing intents: **archive/send a file** and **read on a nearby phone**.

> **What actually shipped (2026-12-11):** the cloud link, with Markdown stored in OSS and rendered by a same-origin reader page. The HTML artifact was rejected because its only unique benefit was embedded images, which are deferred anyway; storing Markdown keeps one renderer and one portable file. The image gap is shown as an explicit placeholder. LAN/QR and portable HTML export are still unimplemented.
