(() => {
  "use strict";

  const article = document.getElementById("shareBody");
  const metaRow = document.getElementById("shareMeta");
  const foot = document.getElementById("shareFoot");
  const params = new URLSearchParams(window.location.search);
  const shareId = document.body.dataset.shareId || params.get("id");
  const API_BASE = String(window.__SHARE_API_BASE__ || "").replace(/\/+$/, "");
  const ASSET_BASE = String(window.__SHARE_BASE__ || "").replace(/\/+$/, "");
  const assetPath = (path) => `${ASSET_BASE}/${String(path).replace(/^\/+/, "")}`;
  if (!article || !shareId) return;

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char]);

  const ALIASES = {
    js: "javascript",
    ts: "typescript",
    sh: "bash",
    shell: "bash",
    ps1: "powershell",
    py: "python",
    rs: "rust",
    yml: "yaml",
    md: "markdown",
    "c++": "cpp",
    dockerfile: "docker",
  };

  /* ---------------------------------------------------------------- */
  /* lazy libraries                                                    */
  /* ---------------------------------------------------------------- */

  const scriptCache = new Map();
  const loadScript = (src) => {
    if (scriptCache.has(src)) return scriptCache.get(src);
    const promise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.addEventListener("load", () => resolve());
      script.addEventListener("error", () => {
        scriptCache.delete(src);
        reject(new Error(`Could not load ${src}`));
      });
      document.head.appendChild(script);
    });
    scriptCache.set(src, promise);
    return promise;
  };

  let mermaidPromise = null;
  const ensureMermaid = () => {
    if (window.mermaid) return Promise.resolve(window.mermaid);
    if (!mermaidPromise) mermaidPromise = loadScript(assetPath("vendor/mermaid.min.js")).then(() => window.mermaid);
    return mermaidPromise;
  };

  let vizPromise = null;
  const ensureViz = () => {
    if (window.Viz) return Promise.resolve(window.Viz);
    if (!vizPromise) {
      vizPromise = loadScript(assetPath("vendor/viz.js"))
        .then(() => loadScript(assetPath("vendor/full.render.js")))
        .then(() => window.Viz);
    }
    return vizPromise;
  };

  let markmapPromise = null;
  const ensureMarkmap = () => {
    if (window.markmap && window.markmap.Markmap && window.markmap.Transformer) return Promise.resolve(window.markmap);
    if (!markmapPromise) {
      markmapPromise = (async () => {
        if (!window.d3) await loadScript(assetPath("vendor/d3.min.js"));
        if (!window.markmap || !window.markmap.Transformer) await loadScript(assetPath("vendor/markmap-lib.js"));
        if (!window.markmap || !window.markmap.Markmap) await loadScript(assetPath("vendor/markmap-view.js"));
        if (!window.markmap || !window.markmap.Markmap) throw new Error("The mind map renderer did not initialise");
        return window.markmap;
      })().catch((err) => {
        markmapPromise = null;
        throw err;
      });
    }
    return markmapPromise;
  };

  /* ---------------------------------------------------------------- */
  /* markdown                                                          */
  /* ---------------------------------------------------------------- */

  const splitFrontmatter = (text) => {
    const match = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(String(text || ""));
    if (!match) return { data: {}, body: String(text || "") };
    const data = {};
    for (const line of match[1].split(/\r?\n/)) {
      const entry = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line);
      if (entry) data[entry[1].toLowerCase()] = entry[2].trim().replace(/^["']|["']$/g, "");
    }
    return { data, body: String(text).slice(match[0].length) };
  };

  const parseTags = (value) => {
    if (!value) return [];
    return String(value).replace(/^\[|\]$/g, "").split(/[,，]/)
      .map((tag) => tag.replace(/^#/, "").trim())
      .filter(Boolean)
      .slice(0, 8);
  };

  const countReadingWords = (body) => {
    const text = String(body || "")
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/<[^>]+>/g, " ")
      .replace(/[#>*_`~]/g, " ");
    const latin = (text.match(/[A-Za-z0-9][A-Za-z0-9'’.-]*/g) || []).length;
    const cjk = (text.match(/[\u3400-\u9fff\uf900-\ufaff]/g) || []).length;
    return latin + Math.ceil(cjk / 2);
  };

  const slugify = (text) => {
    let base = String(text || "").toLowerCase()
      .replace(/[^\w\s-]/g, "")
      .trim().replace(/\s+/g, "-");
    if (!base) base = "section";
    return base;
  };

  const decorateHeadings = () => {
    const used = new Set();
    $$("h1, h2, h3, h4", article).forEach((heading) => {
      const base = slugify(heading.textContent);
      let id = base;
      let index = 2;
      while (used.has(id)) id = `${base}-${index++}`;
      used.add(id);
      heading.id = id;
    });
  };

  const decorateWikiLinks = () => {
    const pattern = /\[\[([^\]\n]{1,120})\]\]/g;
    const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue || !node.nodeValue.includes("[[")) return NodeFilter.FILTER_REJECT;
        if (node.parentElement && node.parentElement.closest("pre, code, a")) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      const text = node.nodeValue;
      pattern.lastIndex = 0;
      if (!pattern.test(text)) continue;
      pattern.lastIndex = 0;
      const fragment = document.createDocumentFragment();
      let last = 0;
      let match;
      while ((match = pattern.exec(text))) {
        fragment.append(text.slice(last, match.index));
        const span = document.createElement("span");
        span.className = "wiki-link";
        span.title = "This link only resolves inside MD Studio";
        span.textContent = match[1];
        fragment.append(span);
        last = match.index + match[0].length;
      }
      fragment.append(text.slice(last));
      node.replaceWith(fragment);
    }
  };

  const missingImage = (img) => {
    const figure = img.closest("figure");
    const span = document.createElement("span");
    span.className = "share-image-missing";
    span.textContent = img.getAttribute("alt")
      ? `Image not included in this share · ${img.getAttribute("alt")}`
      : "Image not included in this share";
    img.replaceWith(span);
    if (figure && !figure.querySelector("img")) figure.replaceWith(span);
  };

  const decorateImages = () => {
    $$("img", article).forEach((img) => {
      if (img.hasAttribute("data-share-missing")) {
        missingImage(img);
        return;
      }
      let src = img.getAttribute("src") || "";
      if (src.startsWith("/api/shares/")) {
        src = `${API_BASE}${src}`;
        img.setAttribute("src", src);
      }
      if (!/^(https?:|data:image\/)/i.test(src)) {
        missingImage(img);
        return;
      }
      img.setAttribute("loading", "lazy");
      img.setAttribute("decoding", "async");
      img.setAttribute("referrerpolicy", "no-referrer");
      img.addEventListener("error", () => missingImage(img), { once: true });
      if (img.closest("figure")) return;
      const alt = img.getAttribute("alt") || "";
      const figure = document.createElement("figure");
      img.replaceWith(figure);
      figure.appendChild(img);
      if (alt) {
        const caption = document.createElement("figcaption");
        caption.textContent = alt;
        figure.appendChild(caption);
      }
    });
  };

  const decorateLinks = () => {
    $$("a[href]", article).forEach((anchor) => {
      const href = anchor.getAttribute("href") || "";
      if (/^https?:/i.test(href)) {
        anchor.target = "_blank";
        anchor.rel = "noreferrer noopener";
        return;
      }
      if (href.startsWith("#") || href.startsWith("mailto:")) return;
      const span = document.createElement("span");
      span.className = "share-dead-link";
      span.title = "Only available inside MD Studio";
      span.textContent = anchor.textContent;
      anchor.replaceWith(span);
    });
  };

  /* ---------------------------------------------------------------- */
  /* diagrams                                                          */
  /* ---------------------------------------------------------------- */

  const MARKMAP_COLORS = ["#1f77b4", "#ff7f0e", "#2ca02c", "#d62728", "#9467bd", "#8c564b", "#e377c2", "#17becf"];
  const MARKMAP_THEME = [
    "--markmap-font: 400 14px/1.45 'Segoe UI', 'Microsoft YaHei', sans-serif",
    "--markmap-text-color: var(--ink, #1e1c19)",
    "--markmap-a-color: var(--teal, #2f6f62)",
    "--markmap-a-hover-color: var(--teal, #2f6f62)",
    "--markmap-code-bg: var(--code-bg, #f4f0e7)",
    "--markmap-code-color: var(--code-string, #8a5a1f)",
    "--markmap-circle-open-bg: var(--paper-hi, #fefcf8)",
    "--markmap-highlight-bg: var(--amber-soft, #ffeedd)",
    "--markmap-highlight-node-bg: rgba(47, 111, 98, .08)",
    "--markmap-table-border: 1px solid var(--rule, #e6e2d9)",
  ].join(";");

  // markmap-lib parses labels with HTML enabled; treat them as untrusted
  // before they are inserted into the SVG foreignObject.
  const sanitizeMarkmapTree = (node) => {
    if (!node) return;
    if (typeof node.content === "string" && node.content) {
      node.content = DOMPurify.sanitize(node.content, {
        USE_PROFILES: { html: true },
        FORBID_TAGS: ["a", "img", "picture", "source", "video", "audio", "iframe", "object", "embed",
          "form", "input", "button", "select", "textarea", "style", "script", "link", "meta", "base"],
        FORBID_ATTR: ["src", "srcset", "href", "xlink:href", "formaction"],
      });
    }
    (node.children || []).forEach(sanitizeMarkmapTree);
  };

  const prepareMarkmapSource = (source) => {
    const lines = String(source || "").split(/\r?\n/);
    let currentNode = -1;
    for (let i = 0; i < lines.length; i++) {
      if (/^\s*(?:#{1,6}\s+|[-+*]\s+|\d+\.\s+)/.test(lines[i])) {
        currentNode = i;
        continue;
      }
      const quoted = /^(\s*)>\s?(.*)$/.exec(lines[i]);
      if (!quoted) continue;
      if (currentNode >= 0) {
        lines[currentNode] += `<br><span class="markmap-note">${escapeHtml(quoted[2])}</span>`;
      }
    }
    return lines.join("\n");
  };

  const mountMarkmap = async (container, source, width) => {
    const mm = await ensureMarkmap();
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "markmap markmap-live");
    svg.setAttribute("width", String(Math.max(300, width)));
    svg.setAttribute("height", "1200");
    svg.setAttribute("style", MARKMAP_THEME);
    svg.dataset.markmapSource = String(source || "");
    container.replaceChildren(svg);
    const { root } = new mm.Transformer().transform(prepareMarkmapSource(source));
    sanitizeMarkmapTree(root);
    const options = mm.deriveOptions({
      color: MARKMAP_COLORS,
      colorFreezeLevel: 2,
      spacingHorizontal: 72,
      spacingVertical: 10,
      paddingX: 12,
      nodeMinHeight: 18,
      maxWidth: 260,
    });
    const view = mm.Markmap.create(svg, { ...options, duration: 0, autoFit: false });
    await view.setData(root);
    await view.renderData();
    // Markmap's d3 zoom binds a double-click-to-zoom handler. In the inline
    // reader that conflicts with selecting/copying text, and the diagram
    // already has an explicit Open control.
    if (window.d3) window.d3.select(svg).on("dblclick.zoom", null);
    svg.addEventListener("dblclick", (event) => {
      event.preventDefault();
      event.stopPropagation();
    }, true);
    const group = svg.querySelector("g");
    if (!group) throw new Error("The mind map produced no content");
    const svgRect = svg.getBoundingClientRect();
    const box = group.getBoundingClientRect();
    if (!box.width || !box.height) throw new Error("The mind map could not be measured");
    const pad = 12;
    const x = box.left - svgRect.left - pad;
    const y = box.top - svgRect.top - pad;
    const w = Math.ceil(box.width + pad * 2);
    const h = Math.ceil(box.height + pad * 2);
    svg.setAttribute("viewBox", `${x} ${y} ${w} ${h}`);
    svg.setAttribute("width", String(w));
    svg.setAttribute("height", String(h));
    svg.style.width = `${w}px`;
    svg.style.height = `${h}px`;
    return svg;
  };

  let mermaidTheme = "";
  const configureMermaid = () => {
    const dark = document.documentElement.dataset.theme === "night";
    const key = dark ? "night" : "paper";
    if (mermaidTheme === key) return;
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: "base",
      htmlLabels: false,
      flowchart: { htmlLabels: false, useMaxWidth: true, curve: "basis" },
      sequence: { useMaxWidth: true, wrap: true },
      class: { htmlLabels: false },
      state: { htmlLabels: false },
      fontFamily: '"Source Sans 3", "Microsoft YaHei", sans-serif',
      fontSize: 14,
      themeVariables: dark ? {
        background: "#1c1a17",
        primaryColor: "#24211c",
        primaryTextColor: "#f3ede2",
        primaryBorderColor: "#8fc4b5",
        lineColor: "#8fc4b5",
        secondaryColor: "#253a34",
        secondaryTextColor: "#d8d0c3",
        secondaryBorderColor: "#4b4337",
        tertiaryColor: "#171512",
        tertiaryTextColor: "#b0a698",
        tertiaryBorderColor: "#39342c",
        noteBkgColor: "#3b2b1a",
        noteTextColor: "#f3ede2",
        noteBorderColor: "#d9a45e",
        actorBkg: "#24211c",
        actorBorder: "#8fc4b5",
        actorTextColor: "#f3ede2",
        signalColor: "#8fc4b5",
        labelBoxBkgColor: "#24211c",
        labelBoxBorderColor: "#4b4337",
        labelTextColor: "#f3ede2",
        clusterBkg: "#171512",
        clusterBorder: "#4b4337",
        edgeLabelBackground: "#24211c",
      } : {
        primaryColor: "#FEFCF8",
        primaryTextColor: "#1E1C19",
        primaryBorderColor: "#2F6F62",
        lineColor: "#2F6F62",
        secondaryColor: "#E9F3EF",
        secondaryTextColor: "#174B40",
        secondaryBorderColor: "#A9CFC5",
        tertiaryColor: "#F4F0E7",
        tertiaryTextColor: "#4E4940",
        tertiaryBorderColor: "#D8D1C3",
        noteBkgColor: "#FFEEDD",
        noteTextColor: "#472A00",
        noteBorderColor: "#D9A45E",
        actorBkg: "#FEFCF8",
        actorBorder: "#2F6F62",
        actorTextColor: "#1E1C19",
        signalColor: "#2F6F62",
        labelBoxBkgColor: "#FEFCF8",
        labelBoxBorderColor: "#C9C6BE",
        labelTextColor: "#1E1C19",
        edgeLabelBackground: "#FEFCF8",
      },
    });
    mermaidTheme = key;
  };

  const diagramJobs = [];
  let diagramId = 0;

  const renderDiagramJob = async (job) => {
    job.canvas.innerHTML = `<div class="diagram-loading">Rendering ${job.label.toLowerCase()}…</div>`;
    try {
      if (job.lang === "mermaid") {
        await ensureMermaid();
        configureMermaid();
        const result = await mermaid.render(`share-mmd-${++diagramId}`, job.source);
        job.canvas.innerHTML = DOMPurify.sanitize(result.svg, {
          USE_PROFILES: { svg: true, svgFilters: true },
          ADD_TAGS: ["style"],
          ADD_ATTR: ["style"],
        });
      } else if (job.lang === "markmap") {
        const width = Math.max(300, Math.min(760, (job.canvas.clientWidth || 700) - 28));
        const svg = await mountMarkmap(job.canvas, job.source, width);
        const contentWidth = parseFloat(svg.style.width) || svg.getBoundingClientRect().width || width;
        const cardWidth = Math.min(job.canvas.clientWidth || contentWidth + 30, contentWidth + 30);
        job.figure.style.width = `${Math.ceil(cardWidth)}px`;
        job.figure.style.maxWidth = "100%";
        job.figure.style.marginLeft = "auto";
        job.figure.style.marginRight = "auto";
      } else {
        const Viz = await ensureViz();
        const viz = new Viz();
        const svg = await viz.renderString(job.source, { engine: "dot" });
        job.canvas.innerHTML = DOMPurify.sanitize(svg, {
          USE_PROFILES: { svg: true, svgFilters: true },
          ADD_TAGS: ["style"],
          ADD_ATTR: ["style"],
        });
      }
    } catch (err) {
      job.canvas.innerHTML = `<pre class="diagram-error" role="alert">${escapeHtml(err && err.message ? err.message : String(err))}</pre>`;
    }
    const button = job.figure.querySelector(".diagram-full");
    if (button) {
      button.onclick = () => {
        const svg = job.canvas.querySelector("svg");
        if (svg) openViewer(svg, `${job.title} · diagram`);
      };
    }
  };

  const collectDiagrams = () => {
    const codes = $$("pre > code", article);
    for (const code of codes) {
      const match = /language-(mermaid|dot|graphviz|gv|markmap)/i.exec(code.className || "");
      if (!match) continue;
      const raw = match[1].toLowerCase();
      const lang = raw === "gv" ? "graphviz" : raw;
      const label = lang === "mermaid" ? "Mermaid" : lang === "markmap" ? "Mind map" : "Graphviz";
      const source = code.textContent;
      const pre = code.parentElement;
      const figure = document.createElement("figure");
      figure.className = "diagram-block";
      figure.innerHTML = `
        <div class="diagram-head">
          <span>${label.toUpperCase()} · DIAGRAM</span>
          <span class="diagram-engine">${lang === "mermaid" ? "flowchart" : lang === "markmap" ? "markmap" : "dot"}</span>
          <button class="diagram-full" type="button" title="Open fullscreen" aria-label="Open diagram fullscreen">⤢</button>
        </div>
        <div class="diagram-canvas"></div>
      `;
      pre.replaceWith(figure);
      const canvas = $(".diagram-canvas", figure);
      canvas.classList.add(lang === "mermaid" ? "mermaid-canvas" : lang === "markmap" ? "markmap-canvas" : "graphviz-canvas");
      diagramJobs.push({
        lang,
        label,
        title: label,
        source,
        figure,
        canvas,
      });
    }
  };

  const renderAllDiagrams = async () => {
    for (const job of diagramJobs) {
      await renderDiagramJob(job);
    }
  };

  const rerenderDiagrams = async () => {
    for (const job of diagramJobs) {
      await renderDiagramJob(job);
    }
  };

  /* ---------------------------------------------------------------- */
  /* code blocks                                                       */
  /* ---------------------------------------------------------------- */

  const copyText = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0";
      document.body.appendChild(area);
      area.select();
      let ok = false;
      try { ok = document.execCommand("copy"); } catch { ok = false; }
      area.remove();
      return ok;
    }
  };

  const COPY_ICON = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`;

  const decorateCodeBlocks = () => {
    $$("pre > code", article).forEach((code) => {
      const pre = code.parentElement;
      if (!pre || pre.closest(".code-block")) return;
      const raw = (code.className.match(/language-([\w+#.-]+)/) || [])[1] || "";
      const lang = ALIASES[raw.toLowerCase()] || raw.toLowerCase();
      if (lang && window.Prism && Prism.languages[lang]) {
        try { Prism.highlightElement(code); } catch { /* keep plain text */ }
      }
      const wrapper = document.createElement("div");
      wrapper.className = "code-block";
      const head = document.createElement("div");
      head.className = "code-head";
      const label = document.createElement("span");
      label.className = "code-lang";
      label.textContent = lang || "text";
      const copy = document.createElement("button");
      copy.className = "code-copy";
      copy.type = "button";
      copy.title = "Copy code";
      copy.setAttribute("aria-label", "Copy code block");
      copy.innerHTML = COPY_ICON;
      copy.addEventListener("click", async () => {
        const ok = await copyText(code.textContent);
        copy.innerHTML = ok ? "✓" : "×";
        copy.style.fontSize = "12px";
        setTimeout(() => { copy.innerHTML = COPY_ICON; copy.style.fontSize = ""; }, 1200);
      });
      head.append(label, copy);
      pre.replaceWith(wrapper);
      wrapper.append(head, pre);
    });
  };

  /* ---------------------------------------------------------------- */
  /* fullscreen diagram viewer                                         */
  /* ---------------------------------------------------------------- */

  const modal = $("#diagramModal");
  const viewport = $("#diagramViewport");
  const transform = $("#diagramTransform");
  const viewer = {
    zoom: 1, base: 1, panX: 0, panY: 0,
    dragging: false, startX: 0, startY: 0, originX: 0, originY: 0,
    previousFocus: null,
  };

  const updateViewer = () => {
    const target = transform.querySelector("svg, img");
    if (target) {
      const baseWidth = parseFloat(target.style.width) || target.getBoundingClientRect().width || 1;
      const baseHeight = parseFloat(target.style.height) || target.getBoundingClientRect().height || 1;
      const maxX = Math.max(0, (baseWidth * viewer.zoom - viewport.clientWidth) / 2);
      const maxY = Math.max(0, (baseHeight * viewer.zoom - viewport.clientHeight) / 2);
      viewer.panX = Math.max(-maxX, Math.min(maxX, viewer.panX));
      viewer.panY = Math.max(-maxY, Math.min(maxY, viewer.panY));
    }
    transform.style.transform = `translate(${viewer.panX}px, ${viewer.panY}px) scale(${viewer.zoom})`;
    const label = $("#diagramZoomReset");
    if (label) label.textContent = `${Math.round(viewer.zoom * 100)}%`;
  };

  const fitViewer = () => {
    const target = transform.firstElementChild;
    if (!target) return;
    const rect = viewport.getBoundingClientRect();
    const width = parseFloat(target.style.width) || target.getBoundingClientRect().width || 800;
    const height = parseFloat(target.style.height) || target.getBoundingClientRect().height || 600;
    viewer.base = Math.max(0.2, Math.min(2.5, (rect.width - 64) / width, (rect.height - 96) / height));
    viewer.zoom = viewer.base;
    viewer.panX = 0;
    viewer.panY = 0;
    updateViewer();
  };

  const openViewer = (svg, title) => {
    if (!modal || !transform || !svg) return;
    if (svg.classList && svg.classList.contains("markmap") && svg.dataset.markmapSource) {
      const host = document.createElement("div");
      host.className = "viewer-markmap-host";
      host.style.cssText = "display:flex;align-items:center;justify-content:center;width:100%;height:100%;";
      transform.replaceChildren(host);
      $("#diagramViewerTitle").textContent = title;
      viewer.previousFocus = document.activeElement;
      modal.hidden = false;
      document.body.classList.add("share-modal-open");
      mountMarkmap(host, svg.dataset.markmapSource, Math.max(640, Math.min(1200, window.innerWidth - 120)))
        .then(() => {
          fitViewer();
          $("#diagramClose").focus();
        })
        .catch(() => closeViewer());
      return;
    }
    const box = svg.viewBox && svg.viewBox.baseVal;
    const rect = svg.getBoundingClientRect();
    const width = (box && box.width) || rect.width || 800;
    const height = (box && box.height) || rect.height || 600;
    const clone = svg.cloneNode(true);
    clone.style.width = `${width}px`;
    clone.style.height = `${height}px`;
    clone.style.maxWidth = "none";
    clone.style.maxHeight = "none";
    transform.replaceChildren(clone);
    $("#diagramViewerTitle").textContent = title;
    viewer.previousFocus = document.activeElement;
    modal.hidden = false;
    document.body.classList.add("share-modal-open");
    requestAnimationFrame(() => {
      fitViewer();
      $("#diagramClose").focus();
    });
  };

  const closeViewer = () => {
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    transform.replaceChildren();
    document.body.classList.remove("share-modal-open");
    if (viewer.previousFocus && viewer.previousFocus.focus) viewer.previousFocus.focus();
  };

  if (modal) {
    $("#diagramClose").addEventListener("click", closeViewer);
    $("#diagramZoomIn").addEventListener("click", () => {
      viewer.zoom = Math.min(6, viewer.zoom * 1.25);
      updateViewer();
    });
    $("#diagramZoomOut").addEventListener("click", () => {
      viewer.zoom = Math.max(0.15, viewer.zoom / 1.25);
      updateViewer();
    });
    $("#diagramZoomReset").addEventListener("click", fitViewer);
    modal.addEventListener("click", (event) => { if (event.target === modal) closeViewer(); });
    document.addEventListener("keydown", (event) => {
      if (modal.hidden) return;
      if (event.key === "Escape") { event.preventDefault(); closeViewer(); }
    });
    viewport.addEventListener("dblclick", fitViewer);
    viewport.addEventListener("wheel", (event) => {
      event.preventDefault();
      viewer.zoom = Math.max(0.15, Math.min(6, viewer.zoom * (event.deltaY < 0 ? 1.12 : 0.89)));
      updateViewer();
    }, { passive: false });
    viewport.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      viewer.dragging = true;
      viewer.startX = event.clientX;
      viewer.startY = event.clientY;
      viewer.originX = viewer.panX;
      viewer.originY = viewer.panY;
      viewport.classList.add("dragging");
      viewport.setPointerCapture(event.pointerId);
    });
    viewport.addEventListener("pointermove", (event) => {
      if (!viewer.dragging) return;
      viewer.panX = viewer.originX + (event.clientX - viewer.startX);
      viewer.panY = viewer.originY + (event.clientY - viewer.startY);
      updateViewer();
    });
    const stopDrag = (event) => {
      if (!viewer.dragging) return;
      viewer.dragging = false;
      viewport.classList.remove("dragging");
      if (event.pointerId != null && viewport.hasPointerCapture(event.pointerId)) {
        viewport.releasePointerCapture(event.pointerId);
      }
    };
    viewport.addEventListener("pointerup", stopDrag);
    viewport.addEventListener("pointercancel", stopDrag);
  }

  /* ---------------------------------------------------------------- */
  /* theme                                                             */
  /* ---------------------------------------------------------------- */

  const themeButton = $("#shareTheme");
  const syncThemeButton = () => {
    if (!themeButton) return;
    const night = document.documentElement.dataset.theme === "night";
    const moon = $('[data-theme-icon="dark"]', themeButton);
    const sun = $('[data-theme-icon="light"]', themeButton);
    if (moon) moon.hidden = night;
    if (sun) sun.hidden = !night;
    themeButton.setAttribute("aria-label", night ? "Switch to light theme" : "Switch to dark theme");
  };

  if (themeButton) {
    themeButton.addEventListener("click", () => {
      const next = document.documentElement.dataset.theme === "night" ? "paper" : "night";
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem("mdstudio.share.theme", next); } catch { /* private mode */ }
      syncThemeButton();
      rerenderDiagrams();
    });
  }

  /* ---------------------------------------------------------------- */
  /* boot                                                              */
  /* ---------------------------------------------------------------- */

  /**
   * Local images are not uploaded with the note. Drop their src before the
   * HTML is inserted so the browser never requests a missing relative file.
   */
  const neutralizeLocalImages = (html) => html.replace(/<img\b[^>]*>/gi, (tag) => {
    const srcMatch = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
    const src = srcMatch ? (srcMatch[1] ?? srcMatch[2] ?? srcMatch[3] ?? "") : "";
    if (src && /^(https?:|data:|\/api\/shares\/)/i.test(src)) return tag;
    return tag.replace(/\bsrc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i, 'data-share-missing="1"');
  });

  const showLoadError = (message) => {
    metaRow.innerHTML = "";
    article.innerHTML = `
      <p class="share-kicker">SHARE LINK</p>
      <h1 class="share-error-title">This link is not available</h1>
      <p class="share-error-copy">${escapeHtml(message)}</p>
    `;
    foot.hidden = true;
  };

  const renderMeta = (data, body, doc) => {
    const tags = parseTags(data.tags);
    const words = countReadingWords(body);
    const minutes = Math.max(1, Math.ceil(words / 240));
    const parts = [];
    if (data.date) parts.push(`<span class="date">${escapeHtml(data.date)}</span>`);
    if (parts.length) parts.push(`<span class="meta-sep">·</span>`);
    parts.push(`<span class="read-time">${minutes} min read</span>`);
    for (const tag of tags) parts.push(`<span class="tag">${escapeHtml(tag)}</span>`);
    metaRow.innerHTML = parts.join("");
  };

  const renderFooter = (doc) => {
    const download = $("#shareDownload");
    if (doc.download && download) {
      download.href = `${API_BASE}/api/shares/${encodeURIComponent(shareId)}/raw`;
      download.hidden = false;
    }
    const expiry = $("#shareExpiry");
    if (expiry && doc.expiresAt) {
      const date = new Date(Number(doc.expiresAt));
      const label = date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
      expiry.textContent = `Expires ${label}`;
    }
    foot.hidden = false;
  };

  const boot = async () => {
    if (!window.marked || !window.DOMPurify) {
      showLoadError("The page renderer did not load. Check the connection and reload.");
      return;
    }
    let doc;
    try {
      const response = await fetch(`${API_BASE}/api/shares/${encodeURIComponent(shareId)}`, {
        headers: { Accept: "application/json" },
        cache: "no-store",
      });
      if (!response.ok) {
        let message = "This link does not exist or has been revoked.";
        if (response.status === 410) message = "This link has expired.";
        showLoadError(message);
        return;
      }
      doc = await response.json();
    } catch {
      showLoadError("The share service could not be reached. Check the connection and reload.");
      return;
    }

    document.title = `${doc.title} · MD Studio`;
    const { data, body } = splitFrontmatter(doc.markdown);
    let html = marked.parse(body, { gfm: true, breaks: false });
    html = html.replace(/(<img\b[^>]*?)(\s*\/?>)\{width=(\d{1,3})%\}/gi, (_, start, end, percent) => {
      const width = Math.max(10, Math.min(100, Number(percent)));
      return `${start} style="width:${width}%;height:auto"${end}`;
    });
    html = neutralizeLocalImages(html);
    html = DOMPurify.sanitize(html, {
      USE_PROFILES: { html: true },
      FORBID_TAGS: ["style", "link", "meta", "base"],
      ADD_ATTR: ["target", "rel", "style"],
    });
    article.innerHTML = html;

    if (!article.querySelector("h1")) {
      const heading = document.createElement("h1");
      heading.textContent = doc.title || "Shared note";
      article.prepend(heading);
    }

    $$("input[type='checkbox']", article).forEach((input) => { input.disabled = true; });
    $$("li", article).forEach((item) => {
      if (item.firstElementChild && item.firstElementChild.matches("input[type='checkbox']")) {
        item.classList.add("task-list-item");
      }
    });
    decorateHeadings();
    decorateLinks();
    decorateWikiLinks();
    decorateImages();
    collectDiagrams();
    renderMeta(data, body, doc);
    decorateCodeBlocks();
    renderFooter(doc);

    syncThemeButton();
    renderAllDiagrams().catch(() => {});
  };

  boot();
})();
