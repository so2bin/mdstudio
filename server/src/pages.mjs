export const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char]);

/* theme-boot.js runs before first paint so the page opens in the reader's
   system theme (or their last choice) without a flash. */
const themeBoot = (v) => `<script src="/theme-boot.js${v}"></script>`;

function layout({ title, description, bodyClass = "", bodyAttrs = "", content, head = "", assetTag = "" }) {
  const v = assetTag ? `?v=${encodeURIComponent(assetTag)}` : "";
  const lang = /[\u3400-\u9fff]/.test(`${title} ${description}`) ? "zh-CN" : "en";
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
<meta name="robots" content="noindex, nofollow">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#f7f3ea">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="stylesheet" href="/styles.css${v}">
<link rel="stylesheet" href="/share.css${v}">
${themeBoot(v)}${head}
</head>
<body class="${escapeHtml(bodyClass)}"${bodyAttrs ? ` ${bodyAttrs}` : ""}>
${content}
</body>
</html>`;
}

const brand = (config, href = "/") => `
<a class="share-brand" href="${escapeHtml(href)}">
  <span class="share-brand-mark">M</span>
  <span class="share-brand-name">${escapeHtml(config.brandName)}</span>
</a>`;

const themeButton = `
<button class="share-theme" id="shareTheme" type="button" aria-label="Switch theme" title="Switch theme">
  <span data-theme-icon="dark">◐</span>
  <span data-theme-icon="light" hidden>☀</span>
</button>`;

export function renderSharePage({ meta, config, assetTag = "" }) {
  const title = meta.title || "Shared note";
  const description = meta.excerpt || `A read-only note shared from ${config.brandName}.`;
  const head = `
<meta property="og:type" content="article">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:url" content="${escapeHtml(`${config.baseUrl}/s/${meta.id}`)}">
<meta property="og:site_name" content="${escapeHtml(config.brandName)}">
<meta name="twitter:card" content="summary">
<script src="/vendor/marked.min.js"></script>
<script src="/vendor/purify.min.js"></script>
<script src="/prism-bundle.js"></script>`;
  const content = `
<header class="share-top">
  ${brand(config)}
  <div class="share-top-right">
    <span class="share-chip">Shared note</span>
    ${themeButton}
  </div>
</header>
<main class="share-main">
  <article class="paper share-paper">
    <div class="doc-meta" id="shareMeta"><span class="share-status">Loading shared note…</span></div>
    <div class="rendered share-body" id="shareBody">
      <div class="share-skeleton" aria-hidden="true"><span></span><span></span><span></span></div>
    </div>
    <footer class="share-foot" id="shareFoot" hidden>
      <div class="share-foot-left">
        <span class="share-foot-mark">M</span>
        <span>Shared from ${escapeHtml(config.brandName)}</span>
      </div>
      <div class="share-foot-right">
        <a class="share-download" id="shareDownload" href="#" hidden>Download .md</a>
        <span class="share-expiry" id="shareExpiry"></span>
      </div>
    </footer>
  </article>
</main>
<div class="diagram-modal" id="diagramModal" hidden>
  <div class="diagram-viewer" role="dialog" aria-modal="true" aria-label="Diagram viewer">
    <header class="diagram-viewer-head">
      <span class="diagram-viewer-title" id="diagramViewerTitle">DIAGRAM</span>
      <div class="diagram-view-controls">
        <button class="diagram-view-btn" id="diagramZoomOut" type="button" aria-label="Zoom out">−</button>
        <button class="diagram-view-btn diagram-zoom-label" id="diagramZoomReset" type="button" title="Reset zoom">100%</button>
        <button class="diagram-view-btn" id="diagramZoomIn" type="button" aria-label="Zoom in">+</button>
        <span class="diagram-view-sep"></span>
        <button class="diagram-view-btn" id="diagramClose" type="button" aria-label="Close">×</button>
      </div>
    </header>
    <div class="diagram-viewport" id="diagramViewport">
      <div class="diagram-transform" id="diagramTransform"></div>
      <div class="diagram-view-hint">Drag to pan · Scroll to zoom · Double-click to reset</div>
    </div>
  </div>
</div>
<script src="/share.js${assetTag ? `?v=${encodeURIComponent(assetTag)}` : ""}"></script>`;
  return layout({ title: `${title} · ${config.brandName}`, description, bodyClass: "share-page", bodyAttrs: `data-share-id="${escapeHtml(meta.id)}"`, content, head, assetTag });
}

export function renderErrorPage({ status, title, message, config, assetTag = "" }) {
  const content = `
<header class="share-top">
  ${brand(config)}
  <div class="share-top-right"><span class="share-chip">${status}</span></div>
</header>
<main class="share-main share-main-narrow">
  <article class="paper share-paper">
    <p class="share-kicker">SHARE LINK</p>
    <h1 class="share-error-title">${escapeHtml(title)}</h1>
    <p class="share-error-copy">${escapeHtml(message)}</p>
    <p class="share-error-links"><a href="${escapeHtml(config.repoUrl)}">${escapeHtml(config.brandName)}</a></p>
  </article>
</main>`;
  return layout({ title: `${title} · ${config.brandName}`, description: message, bodyClass: "share-page share-error-page", content, assetTag });
}

export function renderLanding({ config, assetTag = "" }) {
  const content = `
<header class="share-top">
  ${brand(config)}
  <div class="share-top-right"><span class="share-chip">Share service</span></div>
</header>
<main class="share-main share-main-narrow">
  <article class="paper share-paper">
    <p class="share-kicker">CLOUD SHARING</p>
    <h1 class="share-error-title">Read-only notes, rendered like the desktop.</h1>
    <p class="share-error-copy">
      ${escapeHtml(config.brandName)} uploads the Markdown source of a note and gives you a private
      link. The page you are reading is rendered by the same type system, diagrams and code
      highlighter as the app — no app install, no account, no editable copy.
    </p>
    <div class="share-landing-steps">
      <div><span>01</span><p>Pick a note in ${escapeHtml(config.brandName)} and choose <strong>Share</strong>.</p></div>
      <div><span>02</span><p>The note is stored as plain <code>.md</code> in Aliyun OSS under a random id.</p></div>
      <div><span>03</span><p>Open the link anywhere; revoke it from the same dialog.</p></div>
    </div>
    <p class="share-error-links"><a href="${escapeHtml(config.repoUrl)}">${escapeHtml(config.brandName)} on GitHub</a></p>
  </article>
</main>`;
  return layout({ title: `${config.brandName} share`, description: "Read-only Markdown share links rendered in the browser.", bodyClass: "share-page share-landing", content, assetTag });
}
