/* MD Studio — local-first Markdown workspace */
(() => {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const F = "```";

  const app = $("#app");
  const els = {
    vaultBtn: $("#vaultBtn"),
    vaultName: $("#vaultName"),
    vaultPath: $("#vaultPath"),
    fileCount: $("#fileCount"),
    vaultMenu: $("#vaultMenu"),
    vaultMenuList: $("#vaultMenuList"),
    openVaultBtn: $("#openVaultBtn"),
    openVaultFolderBtn: $("#openVaultFolderBtn"),
    emojiBtn: $("#emojiBtn"),
    emojiMenu: $("#emojiMenu"),
    emojiGrid: $("#emojiGrid"),
    search: $("#searchInput"),
    folderTree: $("#folderTree"),
    recentList: $("#recentList"),
    newNoteBtn: $("#newNoteBtn"),
    newFolderBtn: $("#newFolderBtn"),
    themeBtn: $("#themeBtn"),
    themeMenu: $("#themeMenu"),
    contextMenu: $("#contextMenu"),
    folderContextMenu: $("#folderContextMenu"),
    folderContextName: $("#folderContextName"),
    settingsBtn: $("#settingsBtn"),
    settingsModal: $("#settingsModal"),
    settingsVaultPath: $("#settingsVaultPath"),
    fontOptions: $("#fontOptions"),
    fontSizeRange: $("#fontSizeRange"),
    fontSizeValue: $("#fontSizeValue"),
    heading1Range: $("#heading1Size"),
    heading2Range: $("#heading2Size"),
    heading3Range: $("#heading3Size"),
    heading1Value: $("#heading1Value"),
    heading2Value: $("#heading2Value"),
    heading3Value: $("#heading3Value"),
    crumbs: $("#crumbs"),
    saveState: $("#saveState"),
    viewToggle: $("#viewToggle"),
    syncBtn: $("#syncBtn"),
    shareBtn: $("#shareBtn"),
    shareModal: $("#shareModal"),
    shareNoteTitle: $("#shareNoteTitle"),
    shareOptions: $("#shareOptions"),
    shareResult: $("#shareResult"),
    shareUrl: $("#shareUrl"),
    shareResultMeta: $("#shareResultMeta"),
    shareError: $("#shareError"),
    shareDownload: $("#shareDownload"),
    shareTtls: $("#shareTtls"),
    shareSubmit: $("#shareSubmit"),
    shareClose: $("#shareClose"),
    shareCopyBtn: $("#shareCopyBtn"),
    shareOpen: $("#shareOpen"),
    shareRevoke: $("#shareRevoke"),
    shareRecents: $("#shareRecents"),
    shareRecentList: $("#shareRecentList"),
    settingsShareEndpoint: $("#settingsShareEndpoint"),
    settingsShareToken: $("#settingsShareToken"),
    settingsShareTest: $("#settingsShareTest"),
    settingsShareApply: $("#settingsShareApply"),
    settingsShareStatus: $("#settingsShareStatus"),
    sourcePane: $("#sourcePane"),
    previewPane: $("#previewPane"),
    splitResizer: $("#splitResizer"),
    editorHost: $("#editorHost"),
    paper: $("#paper"),
    docMeta: $("#docMeta"),
    rendered: $("#rendered"),
    mdeditMount: $("#mdeditMount"),
    widthGrip: $("#widthGrip"),
    widthBadge: $("#widthBadge"),
    outline: $("#outline"),
    outlineToggle: $("#outlineToggle"),
    floatingOutline: $("#floatingOutline"),
    leftResizer: $("#leftResizer"),
    rightResizer: $("#rightResizer"),
    lineCol: $("#lineCol"),
    wordCount: $("#wordCount"),
    readTime: $("#readTime"),
    statusSync: $("#statusSync"),
    toast: $("#toast"),
  };

  const state = {
    vault: null,
    notes: [],
    folders: [],
    current: null,
    content: "",
    mode: "rendered",
    theme: localStorage.getItem("mdstudio.theme") || "paper",
    vaultHistory: (() => {
      try { return JSON.parse(localStorage.getItem("mdstudio.vaultHistory") || "[]"); }
      catch { return []; }
    })(),
    contextPath: null,
    folderContextPath: null,
    selectedFolder: "",
    leftCollapsed: localStorage.getItem("mdstudio.leftCollapsed") === "1",
    rightCollapsed: localStorage.getItem("mdstudio.rightCollapsed") === "1",
    sidebarWidth: Number(localStorage.getItem("mdstudio.sidebarWidth") || 252),
    inspectorWidth: Number(localStorage.getItem("mdstudio.inspectorWidth") || 260),
    noteOrder: {},
    outlineOpen: false,
    readingFont: localStorage.getItem("mdstudio.readingFont") || "editorial",
    readingSize: Number(localStorage.getItem("mdstudio.readingSize") || 18),
    heading1Size: Number(localStorage.getItem("mdstudio.heading1Size") || 42),
    heading2Size: Number(localStorage.getItem("mdstudio.heading2Size") || 26),
    heading3Size: Number(localStorage.getItem("mdstudio.heading3Size") || 20),
    searchQuery: "",
    searchResults: [],
    searchReady: false,
    searchToken: 0,
    searchTimer: null,
    openFolders: new Set(["essays", "architecture"]),
    dirty: false,
    saving: false,
    renderToken: 0,
    backlinkToken: 0,
    editor: null,
    saveTimer: null,
    previewTimer: null,
    width: 880,
    preferredWidth: 880,
    splitRatio: Math.min(0.75, Math.max(0.25, Number(localStorage.getItem("mdstudio.splitRatio") || 0.44))),
    diagram: { zoom: 1, base: 1, panX: 0, panY: 0, dragging: false, startX: 0, startY: 0, originX: 0, originY: 0, previousFocus: null, markmap: false },
    mdeditActive: false,
    mdeditDirty: false,
    mdeditPrefix: "",
    dragging: false,
    dragStartX: 0,
    dragStartWidth: 880,
    toastTimer: null,
    shareEndpoint: localStorage.getItem("mdstudio.share.endpoint") || "https://markloom-share-dgkpoqusdk.cn-hangzhou.fcapp.run",
    shareToken: localStorage.getItem("mdstudio.share.token") || "",
    shareTtl: 86400,
    shareBusy: false,
    shareRecord: null,
  };

  /* ------------------------------------------------------------------ */
  /* Tauri bridge / browser mock                                        */
  /* ------------------------------------------------------------------ */

  const tauriInvoke = window.__TAURI__ && window.__TAURI__.core
    ? window.__TAURI__.core.invoke
    : null;

  const invoke = async (cmd, args = {}) => {
    if (tauriInvoke) return tauriInvoke(cmd, args);
    return mockInvoke(cmd, args);
  };

  const MOCK_CONTENT = {
    "essays/quiet-web.md": [
      "---",
      "title: Field notes: the quiet web",
      "tags: essays, small-web",
      "date: Dec 6, 2026",
      "---",
      "# Field notes: the quiet web",
      "",
      "A personal folder of plain-text notes ages better than any hosted workspace. When your essays live as ordinary Markdown files on disk, reading feels unhurried again—free from notification badges, algorithmic feeds, and proprietary lock-in.",
      "",
      F + "mermaid",
      "flowchart LR",
      "  A[Local .md] --> B[Diff Queue]",
      "  B --> C[S3 Bucket]",
      "  C --> D((Mobile))",
      F,
      "",
      "![Morning desk notes drafted offline before syncing the personal vault.](assets/desk.jpg)",
      "",
      "## 1. Why plain text endures",
      "",
      "A file you can open in ten years is a better archive than a database you rent by the month. Markdown keeps the words portable while leaving room for diagrams, images, and the occasional table.",
      "",
      "## 2. Sync without a server",
      "",
      "The vault is the source of truth. Sync is a background courtesy: immutable revisions travel to S3 or OSS, and conflicts become visible copies instead of silent overwrites.",
      "",
      F + "toml",
      "[vault]",
      'path = "~/Notes/Personal"',
      'remote = "s3://quiet-web-vault"',
      'conflict_policy = "keep-both-with-timestamp"',
      F,
      "",
      "## 3. Quiet tools",
      "",
      "A writing tool should feel like a desk, not a control panel. The best interface is the one that disappears while the sentence is being made.",
    ].join("\n"),
    "architecture/sync-topology.md": [
      "---",
      "title: Sync topology & graph notes",
      "tags: architecture, mermaid",
      "date: Dec 5, 2026",
      "---",
      "# Sync topology & graph notes",
      "",
      "Notes stay readable as plain files on disk. When online, only changed SHA-256 chunks replicate to S3.",
      "",
      F + "mermaid",
      "sequenceDiagram",
      "  participant Disk as Local Vault",
      "  participant S3 as S3 Bucket",
      "  Disk->>S3: PUT diff/quiet-web.md",
      '  S3-->>Disk: 200 ETag "9f2a"',
      F,
      "",
      "Below is the dependency graph for the Markdown parser:",
      "",
      F + "dot",
      "digraph Parser {",
      "  rankdir=LR;",
      "  node [shape=box, style=rounded];",
      "  Source -> AST -> Mermaid;",
      "  AST -> Graphviz;",
      "  AST -> HTML;",
      "}",
      F,
      "",
      "The queue is deliberately boring: one writer per device, content-addressed revisions, and a tombstone that outlives the deleted note.",
    ].join("\n"),
    "essays/graphviz-for-writers.md": [
      "---",
      "title: Graphviz for writers",
      "tags: diagrams, graphviz",
      "date: Dec 3, 2026",
      "---",
      "# Graphviz for writers",
      "",
      "Using DOT digraphs to map essay arguments before drafting prose.",
      "",
      F + "dot",
      "digraph Essay {",
      "  rankdir=LR;",
      '  node [shape=box, style="rounded,filled", fillcolor="#FEFCF8", color="#C9C6BE"];',
      "  Claim -> Evidence;",
      "  Evidence -> Objection;",
      "  Objection -> Revision;",
      "  Revision -> Claim;",
      "}",
      F,
      "",
      "The graph is not decoration. It is a way to notice which claim is carrying too much weight.",
      "",
      "See also [[quiet-web]].",
    ].join("\n"),
    "essays/mind-map-outline.md": [
      "---",
      "title: Mapping an essay as a mind map",
      "tags: essays, markmap",
      "date: Dec 2, 2026",
      "---",
      "# Mapping an essay as a mind map",
      "",
      "Drafting starts with the shape of the argument, not the first sentence. A mind map keeps the branches visible while the prose is still provisional.",
      "",
      F + "markmap",
      "# The quiet web",
      "## Why plain text",
      "- Portable in ten years",
      "- Diffable in git",
      "- Readable without an app",
      "## Where sync fits",
      "- Immutable revisions",
      "- S3 or OSS as a destination",
      "- Conflicts stay visible",
      "## What to leave out",
      "- Accounts",
      "- Feeds",
      "- Analytics",
      F,
      "",
      "The map is a sketch, not an outline. Once a branch carries too many children, it is usually two essays wearing one title.",
    ].join("\n"),
    "reading-log/autumn-reading-list.md": [
      "---",
      "title: Autumn reading list",
      "tags: reading, books",
      "date: Nov 28, 2026",
      "---",
      "# Autumn reading list",
      "",
      "Notes on Stewart Brand, Robin Sloan, and vernacular software tools.",
      "",
      "- *How Buildings Learn* — Stewart Brand",
      "- *The Maintenance Race* — Stewart Brand",
      "- *Goodreads* — Robin Sloan",
      "",
      "The through-line is maintenance: the quiet work that keeps a system legible after the launch post is forgotten.",
    ].join("\n"),
    "essays/plain-text-longevity.md": [
      "---",
      "title: Plain-text longevity",
      "tags: essays, plain-text",
      "date: Nov 19, 2026",
      "---",
      "# Plain-text longevity",
      "",
      "Why UTF-8 files outlast every proprietary note database.",
      "",
      "A note is a small promise to your future self. The format should be boring enough to keep that promise.",
      "",
      "See [[quiet-web]] for the longer version.",
    ].join("\n"),
    "architecture/local-first.md": [
      "---",
      "title: Local-first, by default",
      "tags: architecture, sync",
      "date: Nov 12, 2026",
      "---",
      "# Local-first, by default",
      "",
      "The app opens a folder, not an account. Network storage is a destination, not a gate.",
      "",
      "1. The vault is a folder of `.md` files.",
      "2. The index is rebuildable.",
      "3. Sync is optional and observable.",
      "4. Conflicts are never silent.",
      "",
      "See [[quiet-web]] and [[sync-topology]].",
    ].join("\n"),
  };

  const initMermaid = () => {
    if (!window.mermaid) return;
    const dark = state.theme === "night";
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
  };

  let MOCK_META = [
    ["essays/quiet-web.md", "Field notes: the quiet web", "A personal folder of plain-text notes ages better than any hosted workspace.", ["essays", "small-web"], 1765000000],
    ["architecture/sync-topology.md", "Sync topology & graph notes", "Only changed SHA-256 chunks replicate to S3 when the device is online.", ["architecture", "mermaid"], 1764900000],
    ["essays/graphviz-for-writers.md", "Graphviz for writers", "Using DOT digraphs to map essay arguments before drafting prose.", ["diagrams", "graphviz"], 1764700000],
    ["essays/mind-map-outline.md", "Mapping an essay as a mind map", "Hold the argument's shape in a markmap block before drafting a single sentence.", ["essays", "markmap"], 1764600000],
    ["reading-log/autumn-reading-list.md", "Autumn reading list", "Notes on Stewart Brand, Robin Sloan, and vernacular software tools.", ["reading", "books"], 1764300000],
    ["essays/plain-text-longevity.md", "Plain-text longevity", "Why UTF-8 files outlast every proprietary note database.", ["essays", "plain-text"], 1763500000],
    ["architecture/local-first.md", "Local-first, by default", "The app opens a folder, not an account.", ["architecture", "sync"], 1762900000],
  ];

  const MOCK_FOLDERS = new Set(["architecture", "essays", "reading-log", "daily"]);
  const MOCK_DELETED = new Set();
  const WEB_STATE_KEY = "mdstudio.preview.state.v1";
  const WEB_ASSET_DB = "mdstudio-preview-assets";
  let webAssetDbPromise = null;

  const persistWebPreviewState = () => {
    if (tauriInvoke) return;
    try {
      localStorage.setItem(WEB_STATE_KEY, JSON.stringify({
        content: MOCK_CONTENT,
        meta: MOCK_META,
        folders: Array.from(MOCK_FOLDERS),
      }));
    } catch { /* preview state is best-effort */ }
  };

  const loadWebPreviewState = () => {
    if (tauriInvoke) return;
    try {
      const raw = localStorage.getItem(WEB_STATE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved || !saved.content || !Array.isArray(saved.meta)) return;
      for (const key of Object.keys(MOCK_CONTENT)) delete MOCK_CONTENT[key];
      Object.assign(MOCK_CONTENT, saved.content);
      MOCK_META = saved.meta;
      if (Array.isArray(saved.folders)) {
        MOCK_FOLDERS.clear();
        saved.folders.forEach((folder) => MOCK_FOLDERS.add(folder));
      }
    } catch { /* fall back to the bundled sample */ }
  };

  const openWebAssetDb = () => new Promise((resolve, reject) => {
    if (!window.indexedDB) { reject(new Error("IndexedDB unavailable")); return; }
    if (!webAssetDbPromise) {
      webAssetDbPromise = new Promise((res, rej) => {
        const request = indexedDB.open(WEB_ASSET_DB, 1);
        request.onupgradeneeded = () => {
          request.result.createObjectStore("assets", { keyPath: "path" });
        };
        request.onsuccess = () => res(request.result);
        request.onerror = () => rej(request.error || new Error("Could not open image store"));
      });
    }
    webAssetDbPromise.then(resolve, reject);
  });

  const saveWebAsset = async (name, data) => {
    const db = await openWebAssetDb();
    const safe = String(name || "pasted-image.png").replace(/[^a-z0-9._-]+/gi, "-");
    const path = `assets/${Date.now()}-${safe}`;
    const type = /\.jpe?g$/i.test(safe) ? "image/jpeg" : /\.gif$/i.test(safe) ? "image/gif" : /\.webp$/i.test(safe) ? "image/webp" : "image/png";
    await new Promise((resolve, reject) => {
      const tx = db.transaction("assets", "readwrite");
      tx.objectStore("assets").put({ path, data, type });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error || new Error("Could not save image"));
    });
    return path;
  };

  const readWebAsset = async (path) => {
    if (!String(path).startsWith("assets/")) return null;
    const db = await openWebAssetDb();
    return await new Promise((resolve) => {
      const tx = db.transaction("assets", "readonly");
      const request = tx.objectStore("assets").get(path);
      request.onsuccess = () => {
        const asset = request.result;
        resolve(asset ? `data:${asset.type || "image/png"};base64,${asset.data}` : null);
      };
      request.onerror = () => resolve(null);
    });
  };

  loadWebPreviewState();

  const mockNotes = () => MOCK_META
    .filter(([path]) => !MOCK_DELETED.has(path))
    .map(([path, title, excerpt, tags, modified]) => ({
      path,
      title,
      excerpt,
      tags,
      modified,
      folder: path.includes("/") ? path.split("/").slice(0, -1).join("/") : "",
    }));

  const mockVault = () => ({
    path: "C:/Users/you/Notes/Personal",
    name: "Personal",
    notes: mockNotes(),
    folders: Array.from(MOCK_FOLDERS).sort(),
  });

  const mockInvoke = async (cmd, args) => {
    if (cmd === "bootstrap" || cmd === "get_vault" || cmd === "open_vault") {
      return mockVault();
    }
    if (cmd === "pick_vault") return null;
    if (cmd === "search_notes") {
      const needle = (args.query || "").trim().toLowerCase();
      if (!needle) return [];
      return mockNotes().filter((note) => {
        const body = (MOCK_CONTENT[note.path] || "").toLowerCase();
        return `${note.title} ${(note.tags || []).join(" ")} ${note.excerpt} ${body}`.toLowerCase().includes(needle);
      });
    }
    if (cmd === "create_folder") {
      const folder = (args.folder || "").trim().replace(/^\/|\/$/g, "");
      if (!folder) throw new Error("Folder name is required");
      MOCK_FOLDERS.add(folder);
      persistWebPreviewState();
      return null;
    }
    if (cmd === "delete_note") {
      if (!(args.path in MOCK_CONTENT)) throw new Error("Note not found");
      delete MOCK_CONTENT[args.path];
      MOCK_DELETED.add(args.path);
      persistWebPreviewState();
      return null;
    }
    if (cmd === "move_note") {
      const row = MOCK_META.find(([p]) => p === args.path);
      if (!row) throw new Error("Note not found");
      const folder = (args.folder || "").trim().replace(/^\/|\/$/g, "");
      const base = args.path.split("/").pop();
      let target = `${folder ? folder + "/" : ""}${base}`;
      let n = 2;
      while (target in MOCK_CONTENT) target = `${folder ? folder + "/" : ""}${base.replace(/\.md$/i, "")}-${n++}.md`;
      MOCK_CONTENT[target] = MOCK_CONTENT[args.path];
      delete MOCK_CONTENT[args.path];
      row[0] = target;
      MOCK_DELETED.delete(target);
      persistWebPreviewState();
      return mockNotes().find((note) => note.path === target);
    }
    if (cmd === "read_note") {
      if (!(args.path in MOCK_CONTENT)) throw new Error("Note not found");
      return MOCK_CONTENT[args.path];
    }
    if (cmd === "save_note") {
      MOCK_CONTENT[args.path] = args.content;
      const note = mockNotes().find((n) => n.path === args.path);
      if (note) {
        note.modified = Math.floor(Date.now() / 1000);
        const heading = String(args.content || "").split(/\r?\n/).find((line) => /^#\s+/.test(line));
        if (heading) {
          note.title = heading.replace(/^#\s+/, "").trim();
          const row = MOCK_META.find(([p]) => p === args.path);
          if (row) row[1] = note.title;
        }
      }
      persistWebPreviewState();
      return note || mockNotes()[0];
    }
    if (cmd === "create_note") {
      const title = args.title || "Untitled";
      const base = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "untitled";
      const folder = (args.folder || "").replace(/^\/|\/$/g, "");
      let path = `${folder ? folder + "/" : ""}${base}.md`;
      let n = 2;
      while (path in MOCK_CONTENT) path = `${folder ? folder + "/" : ""}${base}-${n++}.md`;
      MOCK_CONTENT[path] = `---\ntitle: ${title}\ntags: \ndate: \n---\n\n# ${title}\n\n`;
      const modified = Math.floor(Date.now() / 1000);
      MOCK_META.push([path, title, "", [], modified]);
      persistWebPreviewState();
      return { path, title, excerpt: "", tags: [], modified, folder };
    }
    if (cmd === "backlinks") {
      const stem = args.path.split("/").pop().replace(/\.md$/i, "").toLowerCase();
      const current = mockNotes().find((n) => n.path === args.path);
      const title = current ? current.title.toLowerCase() : stem;
      const out = [];
      for (const [p, content] of Object.entries(MOCK_CONTENT)) {
        if (p === args.path) continue;
        const low = content.toLowerCase();
        if (low.includes(`[[${stem}]]`) || low.includes(`[[${title}]]`)) {
          const n = mockNotes().find((x) => x.path === p);
          if (n) out.push({ path: n.path, title: n.title, excerpt: n.excerpt });
        }
      }
      return out;
    }
    if (cmd === "save_asset") return saveWebAsset(args.name, args.data);
    if (cmd === "read_asset") return (await readWebAsset(args.path)) || args.path;
    if (cmd === "open_external") {
      window.open(args.url, "_blank", "noopener");
      return null;
    }
    throw new Error(`Unknown mock command: ${cmd}`);
  };

  /* ------------------------------------------------------------------ */
  /* small helpers                                                      */
  /* ------------------------------------------------------------------ */

  const escapeHtml = (value) => String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

  const stripFrontmatter = (text) => {
    if (!text.startsWith("---")) return text;
    const end = text.indexOf("\n---", 3);
    if (end < 0) return text;
    return text.slice(end + 4).replace(/^\s+/, "");
  };

  const formatDate = (seconds, withYear = true) => {
    const d = new Date((seconds || Math.floor(Date.now() / 1000)) * 1000);
    const opts = withYear
      ? { month: "short", day: "numeric", year: "numeric" }
      : { month: "short", day: "numeric" };
    return new Intl.DateTimeFormat("en-US", opts).format(d);
  };

  const countWords = (text) => {
    const clean = stripFrontmatter(text)
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/`[^`]*`/g, " ")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
      .replace(/\[[^\]]*\]\([^)]*\)/g, " ")
      .replace(/[#>*_~\-]/g, " ");
    return clean.split(/\s+/).filter(Boolean).length;
  };

  const readingMinutes = (words) => Math.max(1, Math.ceil(words / 200));

  const icon = (name, cls = "") => `<span data-lucide="${name}"${cls ? ` class="${cls}"` : ""}></span>`;

  const refreshIcons = () => {
    if (window.lucide && lucide.createIcons) lucide.createIcons();
  };

  const toast = (message) => {
    els.toast.textContent = message;
    els.toast.classList.add("show");
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => els.toast.classList.remove("show"), 2600);
  };

  const noteByPath = (path) => state.notes.find((n) => n.path === path) || null;

  const rememberVault = (vault) => {
    if (!vault || !vault.path) return;
    const entry = { path: vault.path, name: vault.name || "Vault" };
    state.vaultHistory = [entry, ...state.vaultHistory.filter((v) => v.path !== entry.path)].slice(0, 6);
    localStorage.setItem("mdstudio.vaultHistory", JSON.stringify(state.vaultHistory));
  };

  const featuredNote = (notes) => notes.find((n) => /(^|\/)quiet-web\.md$/i.test(n.path)) || notes[0];

  const refreshVault = async () => {
    const info = await invoke("get_vault");
    const currentPath = state.current && state.current.path;
    applyVault(info);
    if (currentPath) {
      const still = noteByPath(currentPath);
      if (still) {
        state.current = still;
        renderCrumbs();
        renderDocMeta();
      }
    }
    return info;
  };

  const setSaveState = (text, muted = true) => {
    els.saveState.textContent = text;
    els.saveState.style.color = muted ? "" : "var(--teal)";
    if (els.statusSync) {
      const iconName = text === "Saved locally" ? "hard-drive" : text === "Save failed" ? "circle-alert" : "circle-dot";
      els.statusSync.innerHTML = `${icon(iconName)} ${escapeHtml(text)}`;
      refreshIcons();
    }
  };

  /* ------------------------------------------------------------------ */
  /* data / library                                                     */
  /* ------------------------------------------------------------------ */

  const saveNoteOrder = () => {
    try {
      const key = "mdstudio.noteOrder.v1";
      const all = JSON.parse(localStorage.getItem(key) || "{}");
      all[(state.vault && state.vault.path) || ""] = state.noteOrder;
      localStorage.setItem(key, JSON.stringify(all));
    } catch {
      // Ordering is a convenience; a storage failure must not block the app.
    }
  };

  const loadNoteOrder = (vault) => {
    try {
      const key = "mdstudio.noteOrder.v1";
      const all = JSON.parse(localStorage.getItem(key) || "{}");
      state.noteOrder = all[(vault && vault.path) || ""] || {};
    } catch {
      state.noteOrder = {};
    }
  };

  const applyVault = (vault) => {
    state.vault = vault;
    state.notes = vault.notes || [];
    state.folders = vault.folders || [];
    loadNoteOrder(vault);
    state.notes.sort((a, b) => (b.modified || 0) - (a.modified || 0));
    rememberVault(vault);
    els.vaultName.textContent = vault.name || "Personal";
    els.fileCount.textContent = `${state.notes.length} files`;
    const path = (vault.path || "").replace(/\\/g, "/");
    els.vaultPath.textContent = path ? `${path} · local` : "Local folder";
    renderSidebar();
    renderRecent();
    if (state.current) {
      const next = noteByPath(state.current.path);
      if (next) state.current = next;
    }
  };

  const folderNames = () => {
    const names = new Set(state.folders || []);
    for (const note of state.notes) {
      if (note.folder) names.add(note.folder);
    }
    return Array.from(names).filter(Boolean).sort((a, b) => a.localeCompare(b));
  };

  const visibleNotes = () => {
    const query = els.search.value.trim().toLowerCase();
    if (!query) return state.notes;
    if (state.searchReady && state.searchQuery === query) return state.searchResults;
    return state.notes.filter((n) => `${n.title} ${n.excerpt} ${(n.tags || []).join(" ")} ${n.path}`.toLowerCase().includes(query));
  };

  const renderSidebar = () => {
    els.fileCount.textContent = `${state.notes.length} ${state.notes.length === 1 ? "file" : "files"}`;
    const query = els.search.value.trim().toLowerCase();
    const notes = visibleNotes();

    if (!notes.length && !query && !state.folders.length) {
      els.folderTree.innerHTML = `<div class="empty" style="height:100px;font-size:14px">No notes yet</div>`;
      return;
    }

    if (query) {
      if (!notes.length) {
        els.folderTree.innerHTML = `<div class="empty search-empty" style="height:72px;font-size:14px">No notes match “${escapeHtml(query)}”<small><button class="empty-action" data-clear-search type="button">Clear search</button></small></div>`;
        return;
      }
      els.folderTree.innerHTML = `<div class="folder-notes" style="margin-left:0">${notes.map(noteRow).join("")}</div>`;
      bindNoteRows();
      refreshIcons();
      return;
    }

    const groups = new Map();
    for (const folder of folderNames()) groups.set(folder, []);
    for (const note of notes) {
      const key = note.folder || "";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(note);
    }
    for (const [folder, list] of groups) {
      const manual = state.noteOrder[folder] || [];
      list.sort((a, b) => {
        const ai = manual.indexOf(a.path);
        const bi = manual.indexOf(b.path);
        if (ai !== -1 && bi !== -1) return ai - bi;
        if (ai !== -1) return 1;
        if (bi !== -1) return -1;
        return (b.modified || 0) - (a.modified || 0);
      });
    }
    const order = Array.from(groups.keys()).sort((a, b) => {
      if (a === "") return 1;
      if (b === "") return -1;
      return a.localeCompare(b);
    });

    els.folderTree.innerHTML = order.map((folder) => {
      if (!folder) {
        return `<div class="folder-notes" style="margin-left:0">${groups.get("").map(noteRow).join("")}</div>`;
      }
      const open = state.openFolders.has(folder);
      const selected = state.selectedFolder === folder;
      return `<div class="folder-group">
        <button class="folder-row ${open ? "" : "closed"} ${selected ? "selected" : ""}" data-folder="${escapeHtml(folder)}" title="Right-click for folder actions">
          ${icon("folder")}
          <span class="folder-name">${escapeHtml(folder)}/</span>
          <span class="chev">${icon("chevron-down")}</span>
        </button>
        ${open ? `<div class="folder-notes">${groups.get(folder).length ? groups.get(folder).map(noteRow).join("") : '<div class="empty-folder">Empty folder</div>'}</div>` : ""}
      </div>`;
    }).join("");

    $$(".folder-row", els.folderTree).forEach((btn) => {
      btn.addEventListener("click", () => {
        const folder = btn.dataset.folder;
        state.selectedFolder = folder;
        if (state.openFolders.has(folder)) state.openFolders.delete(folder);
        else state.openFolders.add(folder);
        renderSidebar();
      });
      btn.addEventListener("contextmenu", (event) => {
        event.preventDefault();
        openFolderContextMenu(event.clientX, event.clientY, btn.dataset.folder);
      });
      btn.addEventListener("keydown", (event) => {
        if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
          event.preventDefault();
          const rect = btn.getBoundingClientRect();
          openFolderContextMenu(rect.left + 8, rect.bottom + 2, btn.dataset.folder);
        }
      });
      btn.addEventListener("dragover", (event) => {
        if (!event.dataTransfer) return;
        event.preventDefault();
        btn.classList.add("drop-target");
      });
      btn.addEventListener("dragleave", () => btn.classList.remove("drop-target"));
      btn.addEventListener("drop", async (event) => {
        event.preventDefault();
        btn.classList.remove("drop-target");
        const path = event.dataTransfer && event.dataTransfer.getData("text/mdstudio-note");
        if (path) await moveNote(path, btn.dataset.folder);
      });
    });
    bindNoteRows();
    refreshIcons();
  };

  const noteRow = (note) => {
    const active = state.current && state.current.path === note.path;
    return `<button class="note-row ${active ? "active" : ""}" draggable="true" data-path="${escapeHtml(note.path)}" data-folder="${escapeHtml(note.folder || "")}" title="${escapeHtml(note.title)}">
      ${icon("file-text")}
      <span class="note-title">${escapeHtml(note.title)}</span>
      ${active ? '<span class="active-dot"></span>' : ""}
    </button>`;
  };

  const reorderNote = async (sourcePath, targetPath, after = false) => {
    if (!sourcePath || !targetPath || sourcePath === targetPath) return;
    const source = noteByPath(sourcePath);
    const target = noteByPath(targetPath);
    if (!source || !target) return;
    if (source.folder !== target.folder) {
      await moveNote(sourcePath, target.folder);
      return;
    }
    const rows = $$(`.note-row[data-folder="${CSS.escape(source.folder || "")}"]`, els.folderTree);
    const paths = rows.map((row) => row.dataset.path).filter((path) => path !== sourcePath);
    const targetIndex = paths.indexOf(targetPath);
    if (targetIndex < 0) return;
    paths.splice(targetIndex + (after ? 1 : 0), 0, sourcePath);
    state.noteOrder[source.folder || ""] = paths;
    saveNoteOrder();
    renderSidebar();
    renderRecent();
    toast("Note order updated");
  };

  const bindNoteRows = () => {
    $$(".note-row", els.folderTree).forEach((btn) => {
      btn.addEventListener("click", () => openNote(btn.dataset.path));
      btn.addEventListener("contextmenu", (event) => {
        event.preventDefault();
        openContextMenu(event.clientX, event.clientY, btn.dataset.path);
      });
      btn.addEventListener("keydown", (event) => {
        if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
          event.preventDefault();
          const rect = btn.getBoundingClientRect();
          openContextMenu(rect.left + 18, rect.top + 18, btn.dataset.path);
        }
      });
      btn.addEventListener("dragstart", (event) => {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/mdstudio-note", btn.dataset.path);
        btn.classList.add("dragging");
      });
      btn.addEventListener("dragover", (event) => {
        if (!event.dataTransfer || !Array.from(event.dataTransfer.types).includes("text/mdstudio-note")) return;
        event.preventDefault();
        event.stopPropagation();
        const rect = btn.getBoundingClientRect();
        const after = event.clientY > rect.top + rect.height / 2;
        btn.classList.toggle("drop-before", !after);
        btn.classList.toggle("drop-after", after);
      });
      btn.addEventListener("dragleave", () => btn.classList.remove("drop-before", "drop-after"));
      btn.addEventListener("drop", async (event) => {
        const source = event.dataTransfer && event.dataTransfer.getData("text/mdstudio-note");
        if (!source) return;
        event.preventDefault();
        event.stopPropagation();
        const rect = btn.getBoundingClientRect();
        const after = event.clientY > rect.top + rect.height / 2;
        btn.classList.remove("drop-before", "drop-after");
        await reorderNote(source, btn.dataset.path, after);
      });
      btn.addEventListener("dragend", () => {
        btn.classList.remove("dragging", "drop-before", "drop-after");
      });
    });
  };

  const renderRecent = () => {
    const query = els.search.value.trim();
    const section = els.recentList.closest(".recent-section");
    if (section) section.style.display = query ? "none" : "";
    const recent = (query ? visibleNotes() : state.notes).slice(0, 5);
    els.recentList.innerHTML = recent.map((note) => `
      <button class="recent-row" data-path="${escapeHtml(note.path)}">
        <span class="recent-title">${escapeHtml(note.title)}</span>
        <span class="recent-date">${formatDate(note.modified, false)}</span>
      </button>
    `).join("");
    $$(".recent-row", els.recentList).forEach((btn) => {
      btn.addEventListener("click", () => openNote(btn.dataset.path));
    });
  };

  const renderCrumbs = () => {
    if (!state.current) {
      els.crumbs.innerHTML = `<span class="current">No note selected</span>`;
      return;
    }
    if (state.current.external) {
      const name = state.current.path.split(/[\\/]/).pop() || state.current.title;
      els.crumbs.innerHTML = `<span class="crumb">External</span><span class="sep">›</span><span class="crumb current">${escapeHtml(name)}</span>`;
      return;
    }
    const parts = state.current.path.split("/");
    const folderParts = parts.slice(0, -1);
    const out = [`<span class="crumb">${escapeHtml(state.vault && state.vault.name ? state.vault.name : "Personal")}</span>`];
    for (const part of folderParts) {
      out.push(`<span class="sep">›</span><span class="crumb">${escapeHtml(part)}</span>`);
    }
    out.push(`<span class="sep">›</span><span class="crumb current">${escapeHtml(parts[parts.length - 1])}</span>`);
    els.crumbs.innerHTML = out.join("");
  };

  /* ------------------------------------------------------------------ */
  /* editor / preview                                                   */
  /* ------------------------------------------------------------------ */

  const initEditor = () => {
    state.editor = CodeMirror(els.editorHost, {
      value: "",
      mode: "markdown",
      theme: "mdstudio",
      lineNumbers: true,
      lineWrapping: true,
      styleActiveLine: true,
      tabSize: 2,
      extraKeys: {
        Enter: "newlineAndIndentContinueMarkdownList",
        "Ctrl-S": () => saveNow(),
        "Cmd-S": () => saveNow(),
      },
    });
    state.editor.on("change", () => {
      if (state.suppressEditorChange) return;
      state.content = state.editor.getValue();
      state.dirty = true;
      setSaveState("Unsaved changes", false);
      scheduleSave();
      updateStatus();
      if (state.mode === "split") schedulePreview();
      if (state.mode === "source") renderOutlineFromContent();
    });
    state.editor.on("cursorActivity", updateStatus);
    if (window.ResizeObserver) {
      let resizeFrame = 0;
      const observer = new ResizeObserver(() => {
        if (state.mode === "rendered") return;
        cancelAnimationFrame(resizeFrame);
        resizeFrame = requestAnimationFrame(() => state.editor && state.editor.refresh());
      });
      observer.observe(els.sourcePane);
    }
  };

  const setEditorContent = (content) => {
    state.suppressEditorChange = true;
    state.editor.setValue(content);
    state.editor.clearHistory();
    state.suppressEditorChange = false;
    state.editor.setCursor({ line: 0, ch: 0 });
    updateStatus();
  };

  const updateStatus = () => {
    const doc = state.content || "";
    const words = countWords(doc);
    els.wordCount.textContent = `${words} ${words === 1 ? "word" : "words"}`;
    els.readTime.textContent = `${readingMinutes(words)} min read`;
    if (state.mode === "source" && state.editor) {
      const cur = state.editor.getCursor();
      els.lineCol.textContent = `Ln ${cur.line + 1}, Col ${cur.ch + 1}`;
    } else {
      els.lineCol.textContent = state.mode === "split"
        ? "Split view"
        : state.mode === "mdedit"
          ? "Mdedit view"
          : "Rendered view";
    }
  };

  const scheduleSave = () => {
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(saveNow, 700);
  };

  const saveNow = async () => {
    if (!state.current || !state.dirty) return true;
    if (state.saving) {
      await new Promise((resolve) => {
        const timer = setInterval(() => {
          if (!state.saving) {
            clearInterval(timer);
            resolve();
          }
        }, 30);
      });
      return !state.dirty;
    }
    clearTimeout(state.saveTimer);
    state.saving = true;
    setSaveState("Saving…");
    try {
      if (state.current.external) {
        const meta = await invoke("save_external_note", { path: state.current.path, content: state.content });
        state.current = { ...state.current, ...meta, external: true };
        state.dirty = false;
        setSaveState("Saved to file");
        renderCrumbs();
        renderDocMeta();
        return true;
      }
      const meta = await invoke("save_note", { path: state.current.path, content: state.content });
      state.current = { ...state.current, ...meta };
      const idx = state.notes.findIndex((n) => n.path === meta.path);
      if (idx >= 0) state.notes[idx] = { ...state.notes[idx], ...meta };
      state.notes.sort((a, b) => (b.modified || 0) - (a.modified || 0));
      state.dirty = false;
      setSaveState("Saved locally");
      renderSidebar();
      renderRecent();
      renderCrumbs();
      return true;
    } catch (err) {
      setSaveState("Save failed", false);
      toast(`Could not save: ${err}`);
      return false;
    } finally {
      state.saving = false;
    }
  };

  const ensureSaved = async () => {
    if (!state.dirty) return true;
    const ok = await saveNow();
    if (!ok) toast("Save failed — staying on this note so your edits are not lost.");
    return ok;
  };

  const openNote = async (path) => {
    if (!path) return;
    if (state.current && state.current.path === path) {
      return;
    }
    if (!(await ensureSaved())) return;
    const note = noteByPath(path);
    if (!note) return;
    try {
      setSaveState("Opening…");
      const content = await invoke("read_note", { path });
      state.current = note;
      state.content = content;
      state.dirty = false;
      state.selectedFolder = note.folder || "";
      state.openFolders.add(note.folder || "");
      setEditorContent(content);
      renderSidebar();
      renderRecent();
      renderCrumbs();
      renderDocMeta();
      setSaveState("Saved locally");
      state.backlinkToken++;
      if (state.mode === "source") {
        renderOutlineFromContent();
      } else if (state.mode === "mdedit") {
        destroyMdedit(false);
        if (!mountMdedit(content)) await setMode("rendered");
        else renderOutlineFromContent();
      } else {
        await renderPreview();
      }
    } catch (err) {
      setSaveState("Open failed", false);
      toast(`Could not open note: ${err}`);
    }
  };

  const openExternalContent = async (name, content, path = name) => {
    if (!(await ensureSaved())) return;
    const titleLine = String(content || "").split(/\r?\n/).find((line) => /^#\s+/.test(line));
    const title = titleLine ? titleLine.replace(/^#\s+/, "").trim() : name.replace(/\.(md|markdown)$/i, "");
    state.current = {
      path,
      title: title || name,
      tags: [],
      modified: Math.floor(Date.now() / 1000),
      external: true,
      folder: "",
    };
    state.content = content;
    state.dirty = false;
    state.selectedFolder = "";
    setEditorContent(content);
    renderSidebar();
    renderRecent();
    renderCrumbs();
    renderDocMeta();
    setSaveState("Temporary file");
    state.backlinkToken++;
    if (state.mode === "source") {
      renderOutlineFromContent();
    } else if (state.mode === "mdedit") {
      destroyMdedit(false);
      if (!mountMdedit(content)) await setMode("rendered");
      else renderOutlineFromContent();
    } else {
      await renderPreview();
    }
  };

  const openExternalFile = async (path) => {
    if (!path) return;
    try {
      const note = await invoke("read_external_note", { path });
      await openExternalContent(note.title || path.split(/[\\/]/).pop(), note.content, note.path);
      toast("Opened temporary file");
    } catch (err) {
      toast(`Could not open Markdown file: ${err}`);
    }
  };

  const setupExternalDrop = () => {
    const webview = window.__TAURI__ && window.__TAURI__.webview
      ? window.__TAURI__.webview.getCurrentWebview()
      : null;
    if (webview && webview.onDragDropEvent) {
      webview.onDragDropEvent((event) => {
        const payload = event.payload || {};
        if (payload.type !== "drop") return;
        const path = (payload.paths || []).find((item) => /\.(md|markdown)$/i.test(item));
        if (path) openExternalFile(path);
      });
    } else if (window.__TAURI__ && window.__TAURI__.event) {
      window.__TAURI__.event.listen("tauri://drag-drop", (event) => {
        const path = (event.payload && event.payload.paths || []).find((item) => /\.(md|markdown)$/i.test(item));
        if (path) openExternalFile(path);
      });
    }
    document.addEventListener("dragover", (event) => {
      if (event.dataTransfer && Array.from(event.dataTransfer.types || []).includes("Files")) {
        event.preventDefault();
      }
    });
    document.addEventListener("drop", async (event) => {
      const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
      if (!file || !/\.(md|markdown)$/i.test(file.name)) return;
      event.preventDefault();
      try {
        await openExternalContent(file.name, await file.text());
        toast("Opened temporary file");
      } catch (err) {
        toast(`Could not open Markdown file: ${err}`);
      }
    });
  };

  const renderDocMeta = () => {
    if (!state.current) {
      els.docMeta.innerHTML = "";
      return;
    }
    const note = state.current;
    const tags = note.tags || [];
    const words = countWords(state.content);
    els.docMeta.innerHTML = `
      <span class="date">${formatDate(note.modified || Math.floor(Date.now() / 1000))}</span>
      <span class="meta-sep">·</span>
      <span>${readingMinutes(words)} min read</span>
      <span class="meta-sep">·</span>
      ${tags.slice(0, 3).map((tag, i) => `<span class="tag ${i === 0 ? "amber" : ""}">#${escapeHtml(tag)}</span>`).join("")}
      <span class="meta-right">${state.mode === "split" ? "SPLIT" : state.mode === "mdedit" ? "MDEDIT" : "RENDERED"}</span>
    `;
  };

  const decorateWikiLinks = () => {
    const walker = document.createTreeWalker(els.rendered, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const parent = node.parentElement;
      if (!parent || parent.closest("pre, code, a")) continue;
      if (/\[\[[^\]]+\]\]/.test(node.nodeValue)) nodes.push(node);
    }
    for (const node of nodes) {
      const text = node.nodeValue;
      const fragment = document.createDocumentFragment();
      let last = 0;
      const re = /\[\[([^\]]+)\]\]/g;
      let match;
      while ((match = re.exec(text))) {
        if (match.index > last) fragment.appendChild(document.createTextNode(text.slice(last, match.index)));
        const a = document.createElement("a");
        a.href = "#";
        a.className = "wiki-link";
        a.dataset.wiki = match[1].trim();
        a.textContent = match[1].trim();
        fragment.appendChild(a);
        last = match.index + match[0].length;
      }
      if (last < text.length) fragment.appendChild(document.createTextNode(text.slice(last)));
      node.parentNode.replaceChild(fragment, node);
    }
    $$(".wiki-link", els.rendered).forEach((link) => {
      link.addEventListener("click", (event) => {
        event.preventDefault();
        const target = link.dataset.wiki.toLowerCase();
        const note = state.notes.find((n) => {
          const stem = n.path.split("/").pop().replace(/\.md$/i, "").toLowerCase();
          return stem === target || n.title.toLowerCase() === target;
        });
        if (note) openNote(note.path);
        else toast(`No note named “${link.dataset.wiki}”`);
      });
    });
  };

  const copyToClipboard = async (text) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch { /* fall through to the legacy path */ }
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    } catch {
      return false;
    }
  };

  const decorateCodeBlocks = () => {
    const aliases = {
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
    $$("pre > code", els.rendered).forEach((code) => {
      const pre = code.parentElement;
      if (!pre || pre.closest(".code-block")) return;
      const raw = (code.className.match(/language-([\w+#.-]+)/) || [])[1] || "";
      const lang = aliases[raw.toLowerCase()] || raw.toLowerCase();
      if (lang && window.Prism && Prism.languages[lang]) {
        try {
          Prism.highlightElement(code);
        } catch { /* keep the plain code block readable */ }
      }
      const wrapper = document.createElement("div");
      wrapper.className = "code-block";
      pre.replaceWith(wrapper);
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
      copy.innerHTML = icon("copy");
      copy.addEventListener("click", async () => {
        const ok = await copyToClipboard(code.textContent);
        toast(ok ? "Code copied" : "Could not copy code");
      });
      head.appendChild(label);
      head.appendChild(copy);
      wrapper.appendChild(head);
      wrapper.appendChild(pre);
    });
    refreshIcons();
  };

  const wrapImages = () => {
    $$("img", els.rendered).forEach((img) => {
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

  const renderPreview = async () => {
    const token = ++state.renderToken;
    if (!state.current) return;
    renderDocMeta();
    const source = stripFrontmatter(state.content);
    let html = marked.parse(source, { gfm: true, breaks: false });
    html = html.replace(/(<img\b[^>]*?)(\s*\/?>)\{width=(\d{1,3})%\}/gi, (_, start, end, percent) => {
      const width = Math.max(10, Math.min(100, Number(percent)));
      return `${start} style="width:${width}%;height:auto"${end}`;
    });
    html = DOMPurify.sanitize(html, {
      USE_PROFILES: { html: true },
      ADD_ATTR: ["target", "rel", "style"],
    });
    els.rendered.innerHTML = html;
    $$("a[href^='http']", els.rendered).forEach((a) => {
      a.removeAttribute("target");
      a.rel = "noreferrer noopener";
    });
    $$("input[type='checkbox']", els.rendered).forEach((input) => { input.disabled = true; });
    wrapImages();
    decorateWikiLinks();
    decorateHeadings();
    await decorateDiagrams(token);
    if (token !== state.renderToken) return;
    decorateCodeBlocks();
    await resolveImages(token);
    requestAnimationFrame(positionChrome);
  };

  const decorateHeadings = () => {
    const used = new Set();
    const headings = $$("h1,h2,h3", els.rendered);
    const outline = [];
    headings.forEach((heading) => {
      let base = heading.textContent.toLowerCase()
        .replace(/[^\w\s-]/g, "")
        .trim().replace(/\s+/g, "-");
      if (!base) base = "section";
      let id = base;
      let n = 2;
      while (used.has(id)) id = `${base}-${n++}`;
      used.add(id);
      heading.id = id;
      outline.push({ level: Number(heading.tagName.slice(1)), text: heading.textContent, id });
    });
    renderOutline(outline);
  };

  const renderOutline = (items) => {
    if (!items.length) {
      els.outline.innerHTML = `<div class="no-backlinks">No headings</div>`;
      return;
    }
    els.outline.innerHTML = items.map((item) => `
      <a href="#${escapeHtml(item.id)}" class="level-${item.level}" data-id="${escapeHtml(item.id)}">${escapeHtml(item.text)}</a>
    `).join("");
    $$("a", els.outline).forEach((a) => {
      a.addEventListener("click", (event) => {
        event.preventDefault();
        const el = document.getElementById(a.dataset.id);
        if (!el) return;
        const pane = els.previewPane;
        const top = el.getBoundingClientRect().top - pane.getBoundingClientRect().top + pane.scrollTop - 18;
        pane.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
        closeOutline();
      });
    });
  };

  const renderOutlineFromContent = () => {
    const lines = stripFrontmatter(state.content).split("\n");
    const items = [];
    let inFence = false;
    for (const line of lines) {
      if (line.trim().startsWith("```")) { inFence = !inFence; continue; }
      if (inFence) continue;
      const m = /^(#{1,3})\s+(.+)$/.exec(line);
      if (m) items.push({ level: m[1].length, text: m[2].replace(/[#*_`]/g, ""), id: "" });
    }
    if (!items.length) {
      els.outline.innerHTML = `<div class="no-backlinks">No headings</div>`;
      return;
    }
    els.outline.innerHTML = items.map((item, index) => `<button type="button" class="outline-static level-${item.level}" data-outline-index="${index}">${escapeHtml(item.text)}</button>`).join("");
    $$("button[data-outline-index]", els.outline).forEach((button) => {
      button.addEventListener("click", () => {
        if (state.mode !== "mdedit") return;
        const heading = $$(".mdedit-prosemirror h1, .mdedit-prosemirror h2, .mdedit-prosemirror h3")[Number(button.dataset.outlineIndex)];
        if (!heading) return;
        const pane = els.previewPane;
        const top = heading.getBoundingClientRect().top - pane.getBoundingClientRect().top + pane.scrollTop - 18;
        pane.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
        closeOutline();
      });
    });
  };

  const MARKMAP_COLORS = ["#1f77b4", "#ff7f0e", "#2ca02c", "#d62728", "#9467bd", "#8c564b", "#e377c2", "#17becf"];

  let markmapModules = null;
  const loadScript = (src) => new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[data-lazy="${src}"]`);
    if (existing) {
      if (existing.dataset.loaded === "1") { resolve(); return; }
      existing.addEventListener("load", resolve);
      existing.addEventListener("error", () => reject(new Error(`Could not load ${src}`)));
      return;
    }
    const script = document.createElement("script");
    script.src = src;
    script.dataset.lazy = src;
    script.addEventListener("load", () => { script.dataset.loaded = "1"; resolve(); });
    script.addEventListener("error", () => reject(new Error(`Could not load ${src}`)));
    document.head.appendChild(script);
  });

  const ensureMarkmap = async () => {
    if (window.markmap && window.markmap.Markmap && window.markmap.Transformer) return window.markmap;
    if (!markmapModules) {
      markmapModules = (async () => {
        if (!window.d3) await loadScript("vendor/d3.min.js");
        if (!window.markmap || !window.markmap.Transformer) await loadScript("vendor/markmap-lib.js");
        if (!window.markmap || !window.markmap.Markmap) await loadScript("vendor/markmap-view.js");
        if (!window.markmap || !window.markmap.Markmap) throw new Error("The mind map renderer did not initialise");
        return window.markmap;
      })().catch((err) => {
        markmapModules = null;
        throw err;
      });
    }
    return markmapModules;
  };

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

  // markmap-lib parses with HTML enabled; node labels must be treated as
  // untrusted HTML before they reach the SVG foreignObject.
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
    svg.__markmapView = view;
    svg.__markmapZoom = view.zoom;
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
    // Measure in SVG user units. getBoundingClientRect() is in screen pixels and
    // becomes wrong when .diagram-canvas svg { max-width:100% } scales the SVG
    // down (for example on a smaller/high-DPI Windows display), which used to
    // leave the mind map blank or clipped.
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    let box = null;
    try { box = svg.getBBox(); } catch { /* fall back to the group */ }
    if ((!box || !box.width || !box.height) && group) {
      try { box = group.getBBox(); } catch { /* handled below */ }
    }
    if (!box || !box.width || !box.height) throw new Error("The mind map could not be measured");
    const pad = 12;
    const x = box.x - pad;
    const y = box.y - pad;
    const w = Math.ceil(box.width + pad * 2);
    const h = Math.ceil(box.height + pad * 2);
    svg.setAttribute("viewBox", `${x} ${y} ${w} ${h}`);
    svg.setAttribute("width", String(w));
    svg.setAttribute("height", String(h));
    svg.style.width = `${w}px`;
    // Let the intrinsic width/height ratio drive the rendered height. A fixed
    // pixel height here makes CSS max-width scaling leave a large blank area
    // and pushes the map out of view on smaller/high-DPI displays.
    svg.style.height = "auto";
    return svg;
  };

  const decorateDiagrams = async (token) => {
    const codes = $$("pre > code", els.rendered);
    let index = 0;
    for (const code of codes) {
      const cls = code.className || "";
      const m = /language-(mermaid|dot|graphviz|gv|markmap)/i.exec(cls);
      if (!m) continue;
      const rawLang = m[1].toLowerCase();
      const lang = rawLang === "gv" ? "graphviz" : rawLang;
      const label = lang === "mermaid" ? "MERMAID" : lang === "markmap" ? "MIND MAP" : "GRAPHVIZ";
      const engine = lang === "mermaid" ? "flowchart" : lang === "markmap" ? "markmap" : "dot";
      const source = code.textContent;
      const pre = code.parentElement;
      const figure = document.createElement("figure");
      figure.className = "diagram-block";
      figure.innerHTML = `
        <div class="diagram-head">
          ${icon(lang === "mermaid" ? "workflow" : lang === "markmap" ? "network" : "git-branch")}
          <span>${label} · DIAGRAM</span>
          <span class="diagram-engine">${engine}</span>
          <button class="diagram-full" type="button" title="Open fullscreen" aria-label="Open diagram fullscreen">${icon("expand")}</button>
        </div>
        <div class="diagram-canvas"><div class="diagram-loading">Rendering diagram…</div></div>
      `;
      pre.replaceWith(figure);
      const canvas = $(".diagram-canvas", figure);
      canvas.classList.add(lang === "mermaid" ? "mermaid-canvas" : lang === "markmap" ? "markmap-canvas" : "graphviz-canvas");
      const id = `mmd-${Date.now()}-${index++}`;
      try {
        if (lang === "mermaid") {
          const result = await mermaid.render(id, source);
          if (token !== state.renderToken) return;
          canvas.innerHTML = DOMPurify.sanitize(result.svg, {
            USE_PROFILES: { svg: true, svgFilters: true },
            ADD_TAGS: ["style"],
            ADD_ATTR: ["style"],
          });
        } else if (lang === "markmap") {
          const width = Math.max(320, Math.min(880, (canvas.clientWidth || 720) - 30));
          if (token !== state.renderToken) return;
          const svg = await mountMarkmap(canvas, source, width);
          // A mind map is a reading surface, not a small inline figure. Let the
          // card and the SVG use the full width of the article column.
          figure.classList.add("diagram-block-markmap");
          figure.style.width = "100%";
          figure.style.maxWidth = "100%";
          figure.style.marginLeft = "0";
          figure.style.marginRight = "0";
          svg.setAttribute("width", "100%");
          svg.style.width = "100%";
          svg.style.maxWidth = "100%";
          svg.style.height = "auto";
        } else {
          const viz = new Viz();
          const svg = await viz.renderString(source, { engine: "dot" });
          if (token !== state.renderToken) return;
          canvas.innerHTML = DOMPurify.sanitize(svg, {
            USE_PROFILES: { svg: true, svgFilters: true },
            ADD_TAGS: ["style"],
            ADD_ATTR: ["style"],
          });
        }
      } catch (err) {
        if (token !== state.renderToken) return;
        canvas.innerHTML = `<pre class="diagram-error" role="alert">${escapeHtml(err && err.message ? err.message : String(err))}</pre>`;
      } finally {
        document.querySelectorAll('[id^="dmmd-"]').forEach((node) => node.remove());
      }
      $(".diagram-full", figure).addEventListener("click", () => {
        const svg = canvas.querySelector("svg");
        if (!svg) return;
        const title = lang === "mermaid" ? "Mermaid" : lang === "markmap" ? "Mind map" : "Graphviz";
        openDiagramViewer(svg, `${title} · diagram`);
      });
    }
    refreshIcons();
  };

  const resolveImages = async (token) => {
    const images = $$("img", els.rendered);
    for (const img of images) {
      const src = img.getAttribute("src");
      if (!src || /^(https?:|data:|asset:|blob:)/i.test(src)) continue;
      try {
        const data = await invoke("read_asset", { path: src });
        if (token !== state.renderToken) return;
        img.src = data;
      } catch {
        img.remove();
      }
    }
  };

  const schedulePreview = () => {
    clearTimeout(state.previewTimer);
    state.previewTimer = setTimeout(() => {
      if (state.mode === "split") renderPreview();
    }, 420);
  };

  const splitFrontmatter = (content) => {
    const match = String(content || "").match(/^(---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$))/);
    return match
      ? { prefix: match[1], body: String(content).slice(match[1].length) }
      : { prefix: "", body: String(content || "") };
  };

  let mdeditDiagramId = 0;

  const fileToBase64 = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      resolve(result.slice(result.indexOf(",") + 1));
    };
    reader.onerror = () => reject(reader.error || new Error("Could not read image"));
    reader.readAsDataURL(file);
  });

  const highlightMdeditCode = (source, language) => {
    const key = String(language || "").toLowerCase();
    const grammar = window.Prism && window.Prism.languages
      ? (window.Prism.languages[key] || window.Prism.languages.plaintext)
      : null;
    if (!grammar || !window.Prism) return escapeHtml(source);
    try {
      return window.Prism.highlight(source, grammar, key);
    } catch {
      return escapeHtml(source);
    }
  };

  const renderMdeditDiagram = async (source, language) => {
    const lang = String(language || "").toLowerCase();
    if (lang === "mermaid") {
      const id = `mdedit-${++mdeditDiagramId}`;
      const result = await mermaid.render(id, source);
      document.querySelectorAll('[id^="dmdedit-"]').forEach((node) => node.remove());
      return DOMPurify.sanitize(result.svg, {
        USE_PROFILES: { svg: true, svgFilters: true },
        ADD_TAGS: ["style"],
        ADD_ATTR: ["style"],
      });
    }
    if (lang === "markmap") {
      const holder = document.createElement("div");
      holder.style.cssText = "position:fixed;left:-100000px;top:0;width:720px;height:1200px;pointer-events:none;";
      document.body.appendChild(holder);
      try {
        await mountMarkmap(holder, source, 720);
      } finally {
        holder.remove();
        holder.removeAttribute("style");
        holder.className = "mdedit-markmap-live";
      }
      return holder;
    }
    const viz = new Viz();
    const svg = await viz.renderString(source, { engine: "dot" });
    return DOMPurify.sanitize(svg, {
      USE_PROFILES: { svg: true, svgFilters: true },
      ADD_TAGS: ["style"],
      ADD_ATTR: ["style"],
    });
  };

  const mountMdedit = (content) => {
    if (!window.MDEdit) {
      toast("Mdedit is unavailable in this build.");
      return false;
    }
    const source = splitFrontmatter(content);
    const check = window.MDEdit.check(source.body);
    if (!check.ok) {
      toast(`Mdedit cannot safely edit ${check.reasons.join(", ")} yet. Use Source for this note.`);
      return false;
    }
    state.mdeditPrefix = source.prefix;
    state.mdeditDirty = false;
    state.mdeditActive = true;
    els.mdeditMount.hidden = false;
    els.rendered.hidden = true;
    window.MDEdit.mount(els.mdeditMount, source.body, {
      onChange: (body) => {
        state.content = state.mdeditPrefix + body;
        state.mdeditDirty = true;
        state.dirty = true;
        setSaveState("Unsaved changes", false);
        scheduleSave();
        updateStatus();
        renderOutlineFromContent();
      },
      resolveImage: async (src) => {
        const data = await invoke("read_asset", { path: src });
        return data;
      },
      highlightCode: highlightMdeditCode,
      renderDiagram: renderMdeditDiagram,
      openDiagram: (svg, title) => openDiagramViewer(svg, title),
      openImage,
      openLink: openExternalUrl,
      onImageFile: async (file) => {
        try {
          const data = await fileToBase64(file);
          return await invoke("save_asset", { name: file.name || "pasted-image.png", data });
        } catch (err) {
          toast(`Could not add image: ${err}`);
          return null;
        }
      },
    });
    return true;
  };

  const destroyMdedit = (commit = true) => {
    if (!state.mdeditActive) return;
    if (commit && state.mdeditDirty && window.MDEdit) {
      state.content = state.mdeditPrefix + window.MDEdit.getMarkdown();
    }
    if (window.MDEdit) window.MDEdit.destroy();
    els.mdeditMount.innerHTML = "";
    els.mdeditMount.hidden = true;
    els.rendered.hidden = false;
    state.mdeditActive = false;
    state.mdeditDirty = false;
    state.mdeditPrefix = "";
  };

  const animateView = () => {
    if (!els.paper) return;
    els.paper.classList.remove("view-enter");
    void els.paper.offsetWidth;
    els.paper.classList.add("view-enter");
    clearTimeout(animateView.timer);
    animateView.timer = setTimeout(() => els.paper.classList.remove("view-enter"), 240);
  };

  const applySplitRatio = (ratio = state.splitRatio, persist = false) => {
    const next = Math.min(0.75, Math.max(0.25, Number.isFinite(ratio) ? ratio : 0.44));
    state.splitRatio = next;
    if (persist) localStorage.setItem("mdstudio.splitRatio", String(next));
    if (!els.sourcePane) return;
    if (state.mode === "split") {
      els.sourcePane.style.flex = `0 0 ${next * 100}%`;
      els.sourcePane.style.width = `${next * 100}%`;
    } else {
      els.sourcePane.style.removeProperty("flex");
      els.sourcePane.style.removeProperty("width");
    }
    if (els.splitResizer) {
      els.splitResizer.setAttribute("aria-valuenow", String(Math.round(next * 100)));
      els.splitResizer.setAttribute("aria-valuetext", `${Math.round(next * 100)}% source`);
    }
  };

  const setupSplitResizer = () => {
    const resizer = els.splitResizer;
    if (!resizer) return;
    let dragging = false;
    const updateFromPointer = (clientX) => {
      const rect = els.sourcePane.parentElement.getBoundingClientRect();
      if (rect.width <= 0) return;
      applySplitRatio((clientX - rect.left) / rect.width);
    };
    const start = (event) => {
      if (state.mode !== "split" || event.button !== 0) return;
      event.preventDefault();
      dragging = true;
      resizer.classList.add("dragging");
      resizer.setPointerCapture(event.pointerId);
      updateFromPointer(event.clientX);
    };
    const move = (event) => {
      if (!dragging) return;
      updateFromPointer(event.clientX);
    };
    const stop = (event) => {
      if (!dragging) return;
      dragging = false;
      resizer.classList.remove("dragging");
      if (resizer.hasPointerCapture(event.pointerId)) resizer.releasePointerCapture(event.pointerId);
      applySplitRatio(state.splitRatio, true);
    };
    resizer.addEventListener("pointerdown", start);
    resizer.addEventListener("pointermove", move);
    resizer.addEventListener("pointerup", stop);
    resizer.addEventListener("pointercancel", stop);
    resizer.addEventListener("dblclick", () => applySplitRatio(0.44, true));
    resizer.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      applySplitRatio(state.splitRatio + (event.key === "ArrowLeft" ? -0.02 : 0.02), true);
    });
    window.addEventListener("resize", () => {
      if (state.mode === "split") applySplitRatio(state.splitRatio);
    });
    applySplitRatio(state.splitRatio);
  };

  const setMode = async (mode, preserveScroll = false) => {
    if (!["source", "rendered", "split", "mdedit"].includes(mode)) return;
    if (state.mode === "mdedit" && mode !== "mdedit") {
      destroyMdedit(true);
      setEditorContent(state.content);
    }
    const scrollTop = preserveScroll ? els.previewPane.scrollTop : 0;
    if (mode === "mdedit" && state.mode !== "mdedit") {
      if (!(await ensureSaved())) return;
      if (!window.MDEdit) {
        toast("Mdedit is unavailable in this build.");
        return;
      }
      const check = window.MDEdit.check(splitFrontmatter(state.content).body);
      if (!check.ok) {
        toast(`Mdedit cannot safely edit ${check.reasons.join(", ")} yet. Use Source for this note.`);
        return;
      }
    }
    state.mode = mode;
    if (els.emojiBtn) els.emojiBtn.hidden = mode === "rendered";
    if (mode === "rendered" && els.emojiMenu) els.emojiMenu.hidden = true;
    app.dataset.mode = mode;
    applySplitRatio(state.splitRatio);
    $$("#viewToggle button").forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
    if (mode === "source") {
      renderOutlineFromContent();
      setTimeout(() => state.editor && state.editor.refresh(), 0);
    } else if (mode === "mdedit") {
      if (!mountMdedit(state.content)) {
        state.mode = "rendered";
        app.dataset.mode = "rendered";
        $$("#viewToggle button").forEach((b) => b.classList.toggle("active", b.dataset.mode === "rendered"));
        await renderPreview();
        updateStatus();
        renderDocMeta();
        return;
      }
      renderOutlineFromContent();
      setTimeout(() => window.MDEdit && window.MDEdit.focus(), 30);
    } else {
      await renderPreview();
      if (mode === "split") setTimeout(() => state.editor && state.editor.refresh(), 0);
      if (preserveScroll) els.previewPane.scrollTop = scrollTop;
    }
    updateStatus();
    renderDocMeta();
    requestAnimationFrame(positionChrome);
    if (mode !== "source") animateView();
  };

  const contentWidth = () => {
    const style = getComputedStyle(els.previewPane);
    const padding = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
    return Math.max(540, Math.floor(els.previewPane.clientWidth - padding));
  };

  const maxWidth = () => Math.min(1120, contentWidth());

  const clampWidth = (width) => Math.max(540, Math.min(maxWidth(), Math.round(width)));

  const positionChrome = () => {
    if (!els.paper) return;
    if (!["rendered", "mdedit"].includes(state.mode)) {
      positionOutlineChrome();
      return;
    }
    const paper = els.paper.getBoundingClientRect();
    const preview = els.previewPane.getBoundingClientRect();
    const top = preview.top + 34;
    els.widthGrip.style.left = `${Math.round(paper.right - 8)}px`;
    els.widthGrip.style.top = `${Math.round(top)}px`;
    els.widthBadge.style.left = `${Math.round(Math.min(paper.right - 62, window.innerWidth - 76))}px`;
    els.widthBadge.style.top = `${Math.round(top - 31)}px`;
    positionOutlineChrome();
  };

  const applyWidth = (width, persist = true) => {
    state.width = clampWidth(width);
    document.documentElement.style.setProperty("--reading-width", `${state.width}px`);
    els.widthGrip.setAttribute("aria-valuemin", "540");
    els.widthGrip.setAttribute("aria-valuemax", String(maxWidth()));
    requestAnimationFrame(() => {
      const actual = Math.round(els.paper.getBoundingClientRect().width);
      if (actual > 0) {
        els.widthBadge.textContent = `${actual} px`;
        els.widthGrip.setAttribute("aria-valuenow", String(actual));
        els.widthGrip.setAttribute("aria-valuetext", `${actual} pixels`);
      }
      positionChrome();
    });
    if (persist) {
      state.preferredWidth = state.width;
      localStorage.setItem("mdstudio.readingWidth.v2", String(state.width));
    }
  };

  const setupWidthDrag = () => {
    const saved = Number(localStorage.getItem("mdstudio.readingWidth.v2") || 880);
    applyWidth(saved, false);
    state.preferredWidth = state.width;

    els.widthGrip.addEventListener("pointerdown", (event) => {
      if (!["rendered", "mdedit"].includes(state.mode)) return;
      event.preventDefault();
      state.dragging = true;
      state.dragStartX = event.clientX;
      state.dragStartWidth = els.paper.getBoundingClientRect().width;
      document.body.classList.add("resizing-width");
      const selection = window.getSelection();
      if (selection) selection.removeAllRanges();
      els.widthGrip.classList.add("dragging");
      els.widthBadge.classList.add("show");
      els.widthGrip.setPointerCapture(event.pointerId);
    });

    els.widthGrip.addEventListener("pointermove", (event) => {
      if (!state.dragging) return;
      const dx = event.clientX - state.dragStartX;
      applyWidth(state.dragStartWidth + dx * 2, false);
    });

    const stop = () => {
      if (!state.dragging) return;
      state.dragging = false;
      document.body.classList.remove("resizing-width");
      const selection = window.getSelection();
      if (selection) selection.removeAllRanges();
      els.widthGrip.classList.remove("dragging");
      applyWidth(state.width, true);
      setTimeout(() => els.widthBadge.classList.remove("show"), 550);
    };
    els.widthGrip.addEventListener("pointerup", stop);
    els.widthGrip.addEventListener("pointercancel", stop);

    els.widthGrip.addEventListener("dblclick", () => {
      applyWidth(880, true);
      toast("Reading width reset to 880 px");
    });

    els.widthGrip.addEventListener("keydown", (event) => {
      if (!["rendered", "mdedit"].includes(state.mode)) return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        const step = event.shiftKey ? 60 : 20;
        applyWidth(state.width + (event.key === "ArrowRight" ? step : -step), true);
      }
      if (event.key === "Home" || event.key === "End") {
        event.preventDefault();
        applyWidth(event.key === "Home" ? 540 : 1120, true);
      }
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        applyWidth(880, true);
      }
    });

    window.addEventListener("resize", () => applyWidth(state.preferredWidth, false));
  };

  /* ------------------------------------------------------------------ */
  /* UI bindings                                                        */
  /* ------------------------------------------------------------------ */

  const openInputModal = (options = {}) => new Promise((resolve) => {
    const modal = $("#noteModal");
    const input = $("#noteTitleInput");
    const create = $("#noteCreate");
    const cancel = $("#noteCancel");
    if (!modal || !input || !create || !cancel) {
      resolve(window.prompt(options.title || "Name", options.value || ""));
      return;
    }
    $("#noteModalTitle").textContent = options.title || "Start a new page";
    $("#noteModal .modal-kicker").textContent = options.kicker || "NEW NOTE";
    $("#noteModal .modal-copy").textContent = options.copy || "A plain Markdown file will be created in the current folder.";
    $("#noteModalLabel").textContent = options.label || "Title";
    create.textContent = options.button || "Create note";
    const previousFocus = document.activeElement;
    modal.hidden = false;
    input.value = options.value || "Untitled note";
    input.focus();
    input.select();

    const finish = (value) => {
      modal.hidden = true;
      input.removeEventListener("keydown", onKey);
      create.removeEventListener("click", onCreate);
      cancel.removeEventListener("click", onCancel);
      modal.removeEventListener("pointerdown", onBackdrop);
      modal.removeEventListener("keydown", onModalKey);
      if (previousFocus && previousFocus.focus) previousFocus.focus();
      resolve(value);
    };
    const onCreate = () => finish(input.value.trim());
    const onCancel = () => finish(null);
    const onKey = (event) => {
      if (event.key === "Enter") { event.preventDefault(); onCreate(); }
    };
    const onModalKey = (event) => {
      if (event.key === "Escape") { event.preventDefault(); onCancel(); }
      if (event.key === "Tab") {
        const focusable = [input, cancel, create];
        const index = focusable.indexOf(document.activeElement);
        if (index >= 0) {
          event.preventDefault();
          focusable[(index + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length].focus();
        }
      }
    };
    const onBackdrop = (event) => { if (event.target === modal) onCancel(); };
    input.addEventListener("keydown", onKey);
    create.addEventListener("click", onCreate);
    cancel.addEventListener("click", onCancel);
    modal.addEventListener("pointerdown", onBackdrop);
    modal.addEventListener("keydown", onModalKey);
  });

  const openNewNoteModal = (folder = "") => openInputModal({
    kicker: "NEW NOTE",
    title: "Start a new page",
    copy: folder
      ? `A plain Markdown file will be created in ${folder}/.`
      : "A plain Markdown file will be created in the vault root.",
    label: "Title",
    value: "Untitled note",
    button: "Create note",
  });

  const confirmAction = (options = {}) => new Promise((resolve) => {
    const modal = $("#confirmModal");
    const ok = $("#confirmOk");
    const cancel = $("#confirmCancel");
    $("#confirmKicker").textContent = options.kicker || "CONFIRM";
    $("#confirmTitle").textContent = options.title || "Are you sure?";
    $("#confirmCopy").textContent = options.copy || "";
    ok.textContent = options.button || "Confirm";
    const previousFocus = document.activeElement;
    modal.hidden = false;
    ok.focus();

    const finish = (value) => {
      modal.hidden = true;
      ok.removeEventListener("click", onOk);
      cancel.removeEventListener("click", onCancel);
      modal.removeEventListener("pointerdown", onBackdrop);
      modal.removeEventListener("keydown", onModalKey);
      if (previousFocus && previousFocus.focus) previousFocus.focus();
      resolve(value);
    };
    const onOk = () => finish(true);
    const onCancel = () => finish(false);
    const onBackdrop = (event) => { if (event.target === modal) onCancel(); };
    const onModalKey = (event) => {
      if (event.key === "Escape") { event.preventDefault(); onCancel(); }
      if (event.key === "Tab") {
        const focusable = [cancel, ok];
        const index = focusable.indexOf(document.activeElement);
        if (index >= 0) {
          event.preventDefault();
          focusable[(index + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length].focus();
        }
      }
    };
    ok.addEventListener("click", onOk);
    cancel.addEventListener("click", onCancel);
    modal.addEventListener("pointerdown", onBackdrop);
    modal.addEventListener("keydown", onModalKey);
  });

  const updateDiagramTransform = () => {
    const d = state.diagram;
    const viewport = $("#diagramViewport");
    const target = $("#diagramTransform svg, #diagramTransform img");
    if (viewport && target) {
      const baseWidth = parseFloat(target.style.width) || target.getBoundingClientRect().width || 1;
      const baseHeight = parseFloat(target.style.height) || target.getBoundingClientRect().height || 1;
      const maxX = Math.max(0, (baseWidth * d.zoom - viewport.clientWidth) / 2);
      const maxY = Math.max(0, (baseHeight * d.zoom - viewport.clientHeight) / 2);
      d.panX = Math.max(-maxX, Math.min(maxX, d.panX));
      d.panY = Math.max(-maxY, Math.min(maxY, d.panY));
    }
    const transform = $("#diagramTransform");
    if (transform) transform.style.transform = `translate(${d.panX}px, ${d.panY}px) scale(${d.zoom})`;
    const label = $("#diagramZoomReset");
    if (label) label.textContent = `${Math.round(d.zoom * 100)}%`;
  };

  const fitDiagram = () => {
    const viewport = $("#diagramViewport");
    const target = $("#diagramTransform svg, #diagramTransform img");
    if (!viewport || !target) return;
    const rect = viewport.getBoundingClientRect();
    const width = parseFloat(target.style.width) || target.getBoundingClientRect().width || 800;
    const height = parseFloat(target.style.height) || target.getBoundingClientRect().height || 600;
    // The mind map is intentionally opened at a readable width instead of
    // shrinking an 80+ node map to a few pixels to fit both dimensions.
    const base = state.diagram.markmap
      ? Math.max(0.35, Math.min(2.2, (rect.width - 72) / width))
      : Math.max(0.2, Math.min(3, (rect.width - 90) / width, (rect.height - 90) / height));
    state.diagram.base = base;
    state.diagram.zoom = base;
    state.diagram.panX = 0;
    state.diagram.panY = 0;
    updateDiagramTransform();
    const markmapSvg = $("#diagramTransform svg");
    if (state.diagram.markmap && markmapSvg && window.d3 && markmapSvg.__markmapZoom) {
      window.d3.select(markmapSvg).call(markmapSvg.__markmapZoom.transform, window.d3.zoomIdentity);
    }
  };

  const setDiagramZoom = (zoom) => {
    state.diagram.zoom = Math.max(0.2, Math.min(5, zoom));
    updateDiagramTransform();
  };

  const closeDiagramViewer = () => {
    const modal = $("#diagramModal");
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    modal.classList.remove("diagram-markmap-mode");
    state.diagram.markmap = false;
    const oldSvg = $("#diagramTransform svg");
    if (oldSvg && oldSvg.__markmapLabelObserver) oldSvg.__markmapLabelObserver.disconnect();
    const hint = $("#diagramViewHint");
    if (hint) hint.textContent = "Drag to pan · Scroll to zoom · Double-click to reset";
    $("#diagramTransform").replaceChildren();
    const previous = state.diagram.previousFocus;
    if (previous && previous.focus) previous.focus();
  };

  const openDiagramViewer = (target, title) => {
    const modal = $("#diagramModal");
    const transform = $("#diagramTransform");
    if (!modal || !transform || !target) return;
    if (target.classList && target.classList.contains("markmap") && target.dataset.markmapSource) {
      state.diagram.markmap = true;
      modal.classList.add("diagram-markmap-mode");
      const hint = $("#diagramViewHint");
      if (hint) hint.textContent = "Drag to pan · Scroll or pinch to zoom · Click a node to fold";
      const host = document.createElement("div");
      host.className = "diagram-markmap-host";
      host.style.cssText = "display:flex;align-items:flex-start;justify-content:center;width:100%;height:100%;";
      transform.replaceChildren(host);
      $("#diagramViewerTitle").textContent = title;
      state.diagram.previousFocus = document.activeElement;
      modal.hidden = false;
      mountMarkmap(host, target.dataset.markmapSource, Math.max(640, Math.min(1200, window.innerWidth - 160)))
        .then(() => {
          fitDiagram();
          const svg = host.querySelector("svg");
          if (svg && window.d3) {
            const content = svg.querySelector("g");
            const syncMarkmapLabel = () => {
              const label = $("#diagramZoomReset");
              if (!label || !content) return;
              const match = /scale\(([^)]+)\)/.exec(content.getAttribute("transform") || "");
              const k = match ? Number.parseFloat(match[1]) : 1;
              if (Number.isFinite(k)) label.textContent = `${Math.round(k * state.diagram.base * 100)}%`;
            };
            svg.addEventListener("wheel", syncMarkmapLabel, { capture: true, passive: true });
            svg.addEventListener("pointerup", syncMarkmapLabel);
            if (content && window.MutationObserver) {
              const observer = new MutationObserver(syncMarkmapLabel);
              observer.observe(content, { attributes: true, attributeFilter: ["transform"] });
              svg.__markmapLabelObserver = observer;
            }
            syncMarkmapLabel();
          }
          $("#diagramClose").focus();
        })
        .catch(() => {
          closeDiagramViewer();
        });
      return;
    }
    state.diagram.markmap = false;
    modal.classList.remove("diagram-markmap-mode");
    const hint = $("#diagramViewHint");
    if (hint) hint.textContent = "Drag to pan · Scroll to zoom · Double-click to reset";
    const isImage = target.tagName.toLowerCase() === "img";
    const viewBox = !isImage && target.viewBox ? target.viewBox.baseVal : null;
    const rect = target.getBoundingClientRect();
    const width = isImage
      ? (target.naturalWidth || rect.width || 800)
      : ((viewBox && viewBox.width) || rect.width || 800);
    const height = isImage
      ? (target.naturalHeight || rect.height || 600)
      : ((viewBox && viewBox.height) || rect.height || 600);
    const clone = target.cloneNode(true);
    clone.style.width = `${width}px`;
    clone.style.height = `${height}px`;
    clone.style.maxWidth = "none";
    clone.style.maxHeight = "none";
    transform.replaceChildren(clone);
    $("#diagramViewerTitle").textContent = title;
    state.diagram.previousFocus = document.activeElement;
    modal.hidden = false;
    requestAnimationFrame(() => {
      fitDiagram();
      $("#diagramClose").focus();
    });
  };

  const openExternalUrl = async (url) => {
    try {
      await invoke("open_external", { url });
    } catch (err) {
      toast(`Could not open link: ${err}`);
    }
  };

  const openVaultFolder = async () => {
    try {
      await invoke("open_vault_folder");
    } catch (err) {
      toast(`Could not open vault folder: ${err}`);
    }
  };

  const revealNote = async (path) => {
    try {
      await invoke("reveal_note", { path });
    } catch (err) {
      toast(`Could not reveal note: ${err}`);
    }
  };

  const EMOJI_CHOICES = [
    "✅", "❌", "⚠️", "⭐", "🔥", "💡", "📌", "🚀",
    "📝", "🔍", "📊", "🎯", "🧩", "🛠️", "📚", "🏷️",
    "🔒", "🌐", "💬", "👉", "🔗", "📎", "🧠", "✨",
    "❓", "❗", "👍", "👎", "🚧", "🧪", "📦", "🧭",
  ];

  const insertEmoji = (emoji) => {
    if (state.mode === "mdedit" && window.MDEdit && window.MDEdit.insertText) {
      window.MDEdit.insertText(emoji);
    } else if (state.mode === "source" || state.mode === "split") {
      if (!state.editor) return;
      state.editor.replaceSelection(emoji);
      state.editor.focus();
    } else {
      return;
    }
    els.emojiMenu.hidden = true;
    els.emojiBtn.setAttribute("aria-expanded", "false");
  };

  const registerFileHandler = async () => {
    const status = $("#settingsRegisterStatus");
    if (!status) return;
    status.textContent = "Registering…";
    status.className = "settings-share-status";
    try {
      await invoke("register_file_associations");
      status.textContent = "Registered — right-click a .md file";
      status.className = "settings-share-status ok";
      toast("Added MD Studio to Windows “Open with”");
    } catch (err) {
      status.textContent = `Could not register: ${err}`;
      status.className = "settings-share-status bad";
    }
  };

  const loadAppInfo = async () => {
    try {
      const info = await invoke("app_info");
      const build = info.build_unix
        ? new Date(Number(info.build_unix) * 1000).toLocaleString(undefined, {
            year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
          })
        : "—";
      if ($("#appVersion")) $("#appVersion").textContent = info.version;
      if ($("#appBuild")) $("#appBuild").textContent = build;
      if ($("#appReleased")) $("#appReleased").textContent = info.release_date || "—";
      if ($("#appRepo")) {
        $("#appRepo").href = info.repository;
        $("#appRepo").textContent = info.repository.replace(/^https?:\/\//, "");
      }
    } catch {
      // Settings still works if the native info command is unavailable in a browser mock.
    }
  };

  const openImage = (src, alt = "") => {
    const img = document.createElement("img");
    img.src = src;
    img.alt = alt || "Image";
    img.onload = () => openDiagramViewer(img, alt ? `Image · ${alt}` : "Image");
    if (img.complete) openDiagramViewer(img, alt ? `Image · ${alt}` : "Image");
  };

  const openMoveModal = (path) => {
    const note = noteByPath(path);
    if (!note) return;
    const modal = $("#moveModal");
    const list = $("#moveFolderList");
    const cancel = $("#moveCancel");
    const previousFocus = document.activeElement;
    $("#moveTitle").textContent = `Move “${note.title}”`;
    $("#moveCopy").textContent = "Choose a destination folder.";
    const folders = state.folders.slice().sort((a, b) => a.localeCompare(b));
    list.innerHTML = folders.length
      ? folders.map((folder) => {
          const current = folder === note.folder;
          return `<button class="move-folder ${current ? "current" : ""}" data-move-folder="${escapeHtml(folder)}" type="button" ${current ? "disabled" : ""}>
            ${icon("folder")}<span>${escapeHtml(folder)}/</span>${current ? "<small>Current</small>" : ""}
          </button>`;
        }).join("")
      : `<div class="no-backlinks">Create a folder first, then move this note into it.</div>`;
    modal.hidden = false;
    refreshIcons();
    setTimeout(() => {
      const first = list.querySelector(".move-folder:not([disabled])");
      (first || cancel).focus();
    }, 20);

    const finish = () => {
      modal.hidden = true;
      cancel.removeEventListener("click", finish);
      modal.removeEventListener("pointerdown", onBackdrop);
      modal.removeEventListener("keydown", onKey);
      if (previousFocus && previousFocus.focus) previousFocus.focus();
    };
    const onBackdrop = (event) => { if (event.target === modal) finish(); };
    const onKey = (event) => {
      if (event.key === "Escape") { event.preventDefault(); finish(); }
      if (event.key === "Tab") {
        const focusable = [...list.querySelectorAll(".move-folder:not([disabled])"), cancel];
        if (!focusable.length) return;
        const index = focusable.indexOf(document.activeElement);
        if (index >= 0) {
          event.preventDefault();
          focusable[(index + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length].focus();
        }
      }
    };
    list.querySelectorAll(".move-folder:not([disabled])").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const folder = btn.dataset.moveFolder;
        finish();
        await moveNote(path, folder);
      });
    });
    cancel.addEventListener("click", finish);
    modal.addEventListener("pointerdown", onBackdrop);
    modal.addEventListener("keydown", onKey);
  };

  const openHistoryModal = async (path) => {
    const modal = $("#historyModal");
    const list = $("#historyList");
    const closeBtn = $("#historyClose");
    if (!modal || !list) return;
    const previousFocus = document.activeElement;
    const finish = () => {
      modal.hidden = true;
      modal.removeEventListener("pointerdown", onBackdrop);
      modal.removeEventListener("keydown", onKey);
      closeBtn.removeEventListener("click", finish);
      if (previousFocus && previousFocus.focus) previousFocus.focus();
    };
    const onBackdrop = (event) => { if (event.target === modal) finish(); };
    const onKey = (event) => {
      if (event.key === "Escape") { event.preventDefault(); finish(); }
    };
    closeBtn.addEventListener("click", finish);
    modal.addEventListener("pointerdown", onBackdrop);
    modal.addEventListener("keydown", onKey);
    modal.hidden = false;
    list.innerHTML = `<div class="history-empty">Loading versions…</div>`;
    closeBtn.focus();
    let backups = [];
    try {
      backups = await invoke("list_backups", { path });
    } catch (err) {
      list.innerHTML = `<div class="history-empty">Could not load versions: ${escapeHtml(String(err))}</div>`;
      return;
    }
    if (!backups.length) {
      list.innerHTML = `<div class="history-empty">No saved versions yet. The next save will create a backup.</div>`;
      return;
    }
    list.innerHTML = backups.map((backup) => {
      const saved = new Date(Number(backup.modified) * 1000);
      const date = saved.toLocaleDateString(undefined, { month: "short", day: "numeric" });
      const time = saved.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
      const size = backup.size > 1024 ? `${(backup.size / 1024).toFixed(1)} KB` : `${backup.size} B`;
      return `<div class="history-item">
        <span class="history-when"><strong>${escapeHtml(date)} · ${escapeHtml(time)}</strong><small>snapshot</small></span>
        <span class="history-size">${size}</span>
        <button class="history-restore" type="button" data-backup-id="${escapeHtml(backup.id)}">Restore</button>
      </div>`;
    }).join("");
    $$(".history-restore", list).forEach((button) => {
      button.addEventListener("click", async () => {
        const ok = await confirmAction({
          kicker: "RESTORE VERSION",
          title: "Restore this saved version?",
          copy: "The current note will be backed up first, then replaced with this version.",
          button: "Restore",
        });
        if (!ok) return;
        try {
          if (state.current && state.current.path === path && !(await ensureSaved())) return;
          await invoke("restore_backup", { path, id: button.dataset.backupId });
          state.current = null;
          state.dirty = false;
          await refreshVault();
          finish();
          await openNote(path);
          toast("Version restored");
        } catch (err) {
          toast(`Could not restore version: ${err}`);
        }
      });
    });
  };

  const closePopovers = () => {
    const focusedVault = els.vaultMenu.contains(document.activeElement);
    const focusedTheme = els.themeMenu.contains(document.activeElement);
    const focusedEmoji = els.emojiMenu.contains(document.activeElement);
    const focusedContext = els.contextMenu.contains(document.activeElement);
    const focusedFolder = els.folderContextMenu.contains(document.activeElement);
    els.vaultMenu.hidden = true;
    els.themeMenu.hidden = true;
    els.emojiMenu.hidden = true;
    els.contextMenu.hidden = true;
    els.folderContextMenu.hidden = true;
    els.vaultBtn.setAttribute("aria-expanded", "false");
    els.themeBtn.setAttribute("aria-expanded", "false");
    els.emojiBtn.setAttribute("aria-expanded", "false");
    if (focusedVault) els.vaultBtn.focus();
    if (focusedTheme) els.themeBtn.focus();
    if (focusedEmoji) els.emojiBtn.focus();
    if (focusedContext && state.contextPath) {
      const row = $(`.note-row[data-path="${CSS.escape(state.contextPath)}"]`);
      if (row) row.focus();
    }
    if (focusedFolder && state.folderContextPath) {
      const row = $(`.folder-row[data-folder="${CSS.escape(state.folderContextPath)}"]`);
      if (row) row.focus();
    }
  };

  const renderVaultMenu = () => {
    let history = state.vaultHistory.slice();
    if (state.vault && state.vault.path && !history.some((v) => v.path === state.vault.path)) {
      history = [{ path: state.vault.path, name: state.vault.name }, ...history];
    }
    if (!history.length) history = [{ path: "", name: "No vaults yet" }];
    els.vaultMenuList.innerHTML = history.map((vault) => {
      const current = state.vault && vault.path === state.vault.path;
      return `<button class="menu-item ${current ? "current" : ""}" data-vault-path="${escapeHtml(vault.path)}" type="button" role="menuitem">
        ${icon("folder")}
        <span class="vault-text"><span>${escapeHtml(vault.name || "Vault")}</span><span class="vault-path-mini">${escapeHtml((vault.path || "").replace(/\\/g, "/"))}</span></span>
        ${current ? icon("check") : ""}
      </button>`;
    }).join("");
    $$(".menu-item[data-vault-path]", els.vaultMenuList).forEach((btn) => {
      btn.addEventListener("click", async () => {
        els.vaultMenu.hidden = true;
        const path = btn.dataset.vaultPath;
        if (!path || (state.vault && path === state.vault.path)) return;
        try {
          if (!(await ensureSaved())) return;
          const info = await invoke("open_vault", { path });
          state.current = null;
          applyVault(info);
          const featured = featuredNote(info.notes);
          if (featured) await openNote(featured.path);
          else showEmptyVault(info);
          toast(`Opened ${info.name}`);
        } catch (err) {
          toast(`Could not open vault: ${err}`);
        }
      });
    });
    refreshIcons();
  };

  const showEmptyVault = (vault) => {
    if (state.mdeditActive) destroyMdedit(false);
    if (state.mode === "mdedit") {
      state.mode = "rendered";
      app.dataset.mode = "rendered";
      $$("#viewToggle button").forEach((b) => b.classList.toggle("active", b.dataset.mode === "rendered"));
    }
    state.current = null;
    state.content = "";
    setEditorContent("");
    els.crumbs.innerHTML = `<span class="current">${escapeHtml(vault.name || "Empty vault")}</span>`;
    els.rendered.innerHTML = `<div class="empty">This folder has no Markdown notes.<small>Create a note or add a folder.</small></div>`;
    els.docMeta.innerHTML = "";
    els.outline.innerHTML = `<div class="no-backlinks">No headings</div>`;
  };

  const openVaultPicker = async () => {
    closePopovers();
    try {
      const vault = await invoke("pick_vault");
      if (!vault) return;
      if (!(await ensureSaved())) return;
      state.current = null;
      applyVault(vault);
      const featured = featuredNote(vault.notes);
      if (featured) await openNote(featured.path);
      else showEmptyVault(vault);
      toast(`Opened ${vault.name}`);
    } catch (err) {
      toast(`Could not open folder: ${err}`);
    }
  };

  const applyTheme = async (theme) => {
    const next = ["paper", "sepia", "night"].includes(theme) ? theme : "paper";
    state.theme = next;
    document.documentElement.dataset.theme = next;
    localStorage.setItem("mdstudio.theme", next);
    invoke("set_window_theme", { theme: next }).catch(() => {});
    $$("#themeMenu .theme-option").forEach((btn) => btn.classList.toggle("active", btn.dataset.theme === next));
    closePopovers();
    initMermaid();
    if (state.current && state.mode !== "source" && state.mode !== "mdedit") {
      const scrollTop = els.previewPane.scrollTop;
      await renderPreview();
      els.previewPane.scrollTop = scrollTop;
    }
  };

  const readingFontStacks = {
    editorial: '"Newsreader", "Microsoft YaHei", "Microsoft YaHei UI", "PingFang SC", "Noto Sans CJK SC", Georgia, serif',
    sans: '"Source Sans 3", "Microsoft YaHei", "Microsoft YaHei UI", "PingFang SC", "Noto Sans CJK SC", "Segoe UI", sans-serif',
    system: '"Segoe UI", "Microsoft YaHei", "Microsoft YaHei UI", "PingFang SC", sans-serif',
  };

  const applyReadingPrefs = () => {
    const font = readingFontStacks[state.readingFont] ? state.readingFont : "editorial";
    state.readingFont = font;
    const hasHeadingPrefs = localStorage.getItem("mdstudio.heading1Size") !== null;
    if (!hasHeadingPrefs && Number(state.readingSize) === 19) state.readingSize = 18;
    state.readingSize = Math.max(15, Math.min(24, Number(state.readingSize) || 18));
    state.heading1Size = Math.max(28, Math.min(60, Number(state.heading1Size) || 42));
    state.heading2Size = Math.max(18, Math.min(40, Number(state.heading2Size) || 26));
    state.heading3Size = Math.max(14, Math.min(30, Number(state.heading3Size) || 20));
    document.documentElement.style.setProperty("--reading-font", readingFontStacks[font]);
    document.documentElement.style.setProperty("--reading-size", `${state.readingSize}px`);
    document.documentElement.style.setProperty("--heading-1-size", `${state.heading1Size}px`);
    document.documentElement.style.setProperty("--heading-2-size", `${state.heading2Size}px`);
    document.documentElement.style.setProperty("--heading-3-size", `${state.heading3Size}px`);
    document.documentElement.dataset.readingFont = font;
    localStorage.setItem("mdstudio.readingFont", font);
    localStorage.setItem("mdstudio.readingSize", String(state.readingSize));
    localStorage.setItem("mdstudio.heading1Size", String(state.heading1Size));
    localStorage.setItem("mdstudio.heading2Size", String(state.heading2Size));
    localStorage.setItem("mdstudio.heading3Size", String(state.heading3Size));
    $$("#fontOptions .font-option").forEach((btn) => btn.classList.toggle("active", btn.dataset.readingFont === font));
    if (els.fontSizeRange) els.fontSizeRange.value = String(state.readingSize);
    if (els.fontSizeValue) els.fontSizeValue.textContent = `${state.readingSize} px`;
    if (els.heading1Range) els.heading1Range.value = String(state.heading1Size);
    if (els.heading2Range) els.heading2Range.value = String(state.heading2Size);
    if (els.heading3Range) els.heading3Range.value = String(state.heading3Size);
    if (els.heading1Value) els.heading1Value.textContent = `${state.heading1Size} px`;
    if (els.heading2Value) els.heading2Value.textContent = `${state.heading2Size} px`;
    if (els.heading3Value) els.heading3Value.textContent = `${state.heading3Size} px`;
    requestAnimationFrame(positionChrome);
  };

  const applyPanelWidths = (persist = true) => {
    const maxLeft = Math.min(380, Math.max(220, window.innerWidth * 0.34));
    const maxRight = Math.min(400, Math.max(220, window.innerWidth * 0.34));
    state.sidebarWidth = Math.max(180, Math.min(maxLeft, Number(state.sidebarWidth) || 252));
    state.inspectorWidth = Math.max(200, Math.min(maxRight, Number(state.inspectorWidth) || 260));
    document.documentElement.style.setProperty("--sidebar-width", `${state.sidebarWidth}px`);
    document.documentElement.style.setProperty("--inspector-width", `${state.inspectorWidth}px`);
    if (persist) {
      localStorage.setItem("mdstudio.sidebarWidth", String(state.sidebarWidth));
      localStorage.setItem("mdstudio.inspectorWidth", String(state.inspectorWidth));
    }
    requestAnimationFrame(() => {
      applyWidth(state.preferredWidth, false);
      positionChrome();
    });
  };

  const positionOutlineChrome = () => {
    const fab = els.outlineToggle;
    const panel = els.floatingOutline;
    if (!fab || !panel) return;
    // The page button is hidden in source mode; split/rendered/mdedit all share the preview column.
    const show = state.mode !== "source";
    fab.hidden = !show;
    if (!show) {
      panel.hidden = true;
      state.outlineOpen = false;
      fab.setAttribute("aria-expanded", "false");
      return;
    }
    const rect = els.previewPane.getBoundingClientRect();
    const fabWidth = fab.getBoundingClientRect().width || 78;
    fab.style.left = `${Math.round(Math.max(12, rect.right - fabWidth - 14))}px`;
    fab.style.top = `${Math.round(rect.top + 6)}px`;
    panel.style.left = `${Math.round(Math.max(12, rect.right - 264))}px`;
    panel.style.top = `${Math.round(rect.top + 44)}px`;
  };

  const closeOutline = () => {
    state.outlineOpen = false;
    if (els.floatingOutline) els.floatingOutline.hidden = true;
    if (els.outlineToggle) els.outlineToggle.setAttribute("aria-expanded", "false");
  };

  const setupPanelResize = () => {
    const startDrag = (side, event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      const startX = event.clientX;
      const startWidth = side === "left" ? state.sidebarWidth : state.inspectorWidth;
      const resizer = side === "left" ? els.leftResizer : els.rightResizer;
      resizer.setPointerCapture(event.pointerId);
      document.body.classList.add("resizing-panel");
      resizer.classList.add("active");
      const move = (moveEvent) => {
        const dx = moveEvent.clientX - startX;
        if (side === "left") {
          state.sidebarWidth = startWidth + dx;
        } else {
          state.inspectorWidth = startWidth - dx;
        }
        applyPanelWidths(false);
      };
      const end = () => {
        resizer.removeEventListener("pointermove", move);
        resizer.removeEventListener("pointerup", end);
        resizer.removeEventListener("pointercancel", end);
        document.body.classList.remove("resizing-panel");
        resizer.classList.remove("active");
        applyPanelWidths(true);
      };
      resizer.addEventListener("pointermove", move);
      resizer.addEventListener("pointerup", end);
      resizer.addEventListener("pointercancel", end);
    };
    if (els.leftResizer) els.leftResizer.addEventListener("pointerdown", (event) => startDrag("left", event));
    if (els.rightResizer) els.rightResizer.addEventListener("pointerdown", (event) => startDrag("right", event));
    [["leftResizer", "left"], ["rightResizer", "right"]].forEach(([id, side]) => {
      const el = $("#" + id);
      if (!el) return;
      el.addEventListener("keydown", (event) => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        if (event.key === "Home") {
          if (side === "left") state.sidebarWidth = 180;
          else state.inspectorWidth = 200;
        } else if (event.key === "End") {
          if (side === "left") state.sidebarWidth = 380;
          else state.inspectorWidth = 400;
        } else {
          const delta = event.key === "ArrowRight" ? 16 : -16;
          if (side === "left") state.sidebarWidth += delta;
          else state.inspectorWidth -= delta;
        }
        applyPanelWidths(true);
      });
      el.addEventListener("dblclick", () => {
        if (side === "left") state.sidebarWidth = 252;
        else state.inspectorWidth = 260;
        applyPanelWidths(true);
      });
    });
    window.addEventListener("resize", () => applyPanelWidths(false));
  };

  const applySidebarState = () => {
    app.dataset.left = state.leftCollapsed ? "closed" : "open";
    app.dataset.right = state.rightCollapsed ? "closed" : "open";
    const left = $("#toggleLeft");
    const right = $("#toggleRight");
    if (left) {
      left.setAttribute("aria-pressed", String(!state.leftCollapsed));
      left.title = state.leftCollapsed ? "Show library" : "Hide library";
    }
    if (right) {
      right.setAttribute("aria-pressed", String(!state.rightCollapsed));
      right.title = state.rightCollapsed ? "Show inspector" : "Hide inspector";
    }
    localStorage.setItem("mdstudio.leftCollapsed", state.leftCollapsed ? "1" : "0");
    localStorage.setItem("mdstudio.rightCollapsed", state.rightCollapsed ? "1" : "0");
    requestAnimationFrame(() => {
      applyWidth(state.preferredWidth, false);
      positionChrome();
      positionOutlineChrome();
      if (state.editor && state.mode !== "rendered") state.editor.refresh();
    });
  };

  /* ------------------------------------------------------------------ */
  /* cloud sharing                                                      */
  /* ------------------------------------------------------------------ */

  const SHARE_KEY = "mdstudio.shares";
  const SHARE_APPLY_URL = "https://so2bin.github.io/mdstudio/apply.html";

  const shareRecords = () => {
    try {
      const value = JSON.parse(localStorage.getItem(SHARE_KEY) || "[]");
      return Array.isArray(value) ? value.filter((item) => item && item.id && item.url) : [];
    } catch {
      return [];
    }
  };

  const saveShareRecords = (records) => {
    try {
      localStorage.setItem(SHARE_KEY, JSON.stringify(records.slice(0, 20)));
    } catch { /* storage full or private mode */ }
  };

  const shareEndpointValue = () => {
    const raw = String(state.shareEndpoint || "").trim().replace(/\/+$/, "");
    if (!raw) return "";
    return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  };

  const formatShareWhen = (ms) => {
    const date = new Date(Number(ms));
    if (!ms || Number.isNaN(date.getTime())) return "";
    return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  };

  const setShareTtl = (ttl) => {
    state.shareTtl = ttl;
    $$("#shareTtls button").forEach((button) => {
      button.classList.toggle("active", Number(button.dataset.ttl) === ttl);
    });
  };

  const showShareError = (message) => {
    els.shareError.textContent = message;
    els.shareError.hidden = false;
  };

  const showShareResult = (record) => {
    state.shareRecord = record;
    els.shareOptions.hidden = true;
    els.shareResult.hidden = false;
    els.shareSubmit.hidden = true;
    els.shareUrl.value = record.url;
    els.shareResultMeta.textContent = `Expires ${formatShareWhen(record.expiresAt)} · rendered from Markdown`;
    setTimeout(() => {
      els.shareUrl.focus();
      els.shareUrl.select();
    }, 30);
  };

  const showShareOptions = () => {
    state.shareRecord = null;
    els.shareOptions.hidden = false;
    els.shareResult.hidden = true;
    els.shareSubmit.hidden = false;
  };

  const renderShareRecents = () => {
    const records = shareRecords();
    if (!records.length) {
      els.shareRecents.hidden = true;
      return;
    }
    els.shareRecents.hidden = false;
    els.shareRecentList.innerHTML = records.slice(0, 5).map((record) => {
      const expired = Number(record.expiresAt) <= Date.now();
      return `
        <div class="share-recent" data-share-id="${escapeHtml(record.id)}">
          <div class="share-recent-main">
            <div class="share-recent-title">${escapeHtml(record.title || "Shared note")}</div>
            <div class="share-recent-meta">${expired ? "Expired" : "Expires"} ${escapeHtml(formatShareWhen(record.expiresAt))}</div>
          </div>
          <div class="share-recent-actions">
            <button type="button" data-share-action="copy" title="Copy link" aria-label="Copy link">${icon("copy")}</button>
            <button type="button" data-share-action="open" title="Open page" aria-label="Open page">${icon("external-link")}</button>
            <button type="button" data-share-action="revoke" title="Stop sharing" aria-label="Stop sharing">${icon("trash-2")}</button>
          </div>
        </div>`;
    }).join("");
    refreshIcons();
  };

  const openShareModal = async (path = null) => {
    if (path && (!state.current || state.current.path !== path)) await openNote(path);
    if (!state.current) {
      toast("Open a note before sharing it");
      return;
    }
    showShareOptions();
    els.shareError.hidden = true;
    els.shareNoteTitle.textContent = state.current.title;
    els.shareDownload.checked = false;
    setShareTtl(86400);
    els.shareSubmit.disabled = false;
    els.shareSubmit.textContent = "Create link";
    renderShareRecents();
    if (!shareEndpointValue()) {
      showShareError("Add your share server in Settings → Cloud sharing. It stores the Markdown and serves the read-only page.");
      els.shareSubmit.disabled = true;
    }
    els.shareModal.hidden = false;
    setTimeout(() => els.shareSubmit.focus(), 30);
  };

  const closeShareModal = () => {
    if (!els.shareModal || els.shareModal.hidden) return;
    els.shareModal.hidden = true;
    els.shareBtn.focus();
  };

  const normalizeShareAssetPath = (src, notePath) => {
    const clean = String(src || "").split(/[?#]/)[0].replace(/\\/g, "/");
    if (!clean || /^(https?:|data:|blob:|asset:|#)/i.test(clean)) return null;
    if (clean.startsWith("/")) return clean.replace(/^\/+/, "");
    const base = String(notePath || "").split("/").slice(0, -1).filter(Boolean);
    const parts = [...base, ...clean.split("/")];
    const out = [];
    for (const part of parts) {
      if (!part || part === ".") continue;
      if (part === "..") out.pop();
      else out.push(part);
    }
    return out.join("/");
  };

  const collectShareAssets = async (markdown, notePath) => {
    const refs = new Set();
    const add = (value) => {
      const src = String(value || "").trim().replace(/^<|>$/g, "");
      if (!src || /^(https?:|data:|blob:|asset:|#)/i.test(src)) return;
      refs.add(src);
    };
    const mdImage = /!\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^"']*["'])?\s*\)/g;
    const htmlImage = /<img\b[^>]*\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
    let match;
    while ((match = mdImage.exec(markdown))) add(match[1]);
    while ((match = htmlImage.exec(markdown))) add(match[1] || match[2] || match[3]);
    const assets = [];
    const seen = new Set();
    for (const src of refs) {
      const raw = src;
      const decoded = (() => { try { return decodeURIComponent(src); } catch { return src; } })();
      const candidates = [decoded, normalizeShareAssetPath(decoded, notePath)].filter(Boolean);
      let payload = null;
      let resolved = "";
      for (const candidate of [...new Set(candidates)]) {
        try {
          const data = await invoke("read_asset", { path: candidate });
          if (typeof data === "string" && data.startsWith("data:")) {
            payload = data;
            resolved = candidate;
            break;
          }
        } catch { /* try the next resolution */ }
      }
      if (!payload || seen.has(raw)) continue;
      const m = /^data:([^;]+);base64,([\s\S]+)$/.exec(payload);
      if (!m) continue;
      if (m[2].length * 0.75 > 5 * 1024 * 1024) continue;
      const name = decoded.split("/").pop() || "image";
      assets.push({ path: raw, name, type: m[1], data: m[2] });
      seen.add(raw);
    }
    return assets;
  };

  const createShareLink = async () => {
    if (state.shareBusy || !state.current) return;
    const endpoint = shareEndpointValue();
    if (!endpoint) {
      showShareError("Add your share server in Settings → Cloud sharing first.");
      return;
    }
    const saved = await ensureSaved();
    if (!saved) return;
    const markdown = state.content;
    if (!markdown.trim()) {
      showShareError("This note is empty.");
      return;
    }
    els.shareSubmit.textContent = "Collecting images…";
    const assets = await collectShareAssets(markdown, state.current.path).catch(() => []);
    state.shareBusy = true;
    els.shareError.hidden = true;
    els.shareSubmit.disabled = true;
    els.shareSubmit.textContent = "Creating link…";
    try {
      const headers = { "Content-Type": "application/json" };
      if (state.shareToken) headers.Authorization = `Bearer ${state.shareToken}`;
      const response = await fetch(`${endpoint}/api/shares`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          markdown,
          title: state.current.title,
          expiresIn: state.shareTtl,
          download: els.shareDownload.checked,
          assets,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || `Share server returned ${response.status}`);
      const record = {
        id: payload.id,
        title: state.current.title,
        url: payload.url,
        createdAt: payload.createdAt,
        expiresAt: payload.expiresAt,
        deleteToken: payload.deleteToken,
      };
      saveShareRecords([record, ...shareRecords().filter((item) => item.id !== record.id)]);
      showShareResult(record);
      renderShareRecents();
      toast("Share link created");
    } catch (err) {
      const raw = String(err && err.message ? err.message : err);
      const message = /failed to fetch|networkerror|load failed/i.test(raw)
        ? `Could not reach ${endpoint}. Is the share server running?`
        : raw;
      showShareError(message);
    } finally {
      state.shareBusy = false;
      els.shareSubmit.disabled = false;
      els.shareSubmit.textContent = "Create link";
    }
  };

  const revokeShareRecord = async (record) => {
    if (!record) return false;
    const ok = await confirmAction({
      kicker: "STOP SHARING",
      title: "Revoke this link?",
      copy: "The page will stop working immediately. The local note is untouched.",
      button: "Stop sharing",
    });
    if (!ok) return false;
    let origin = shareEndpointValue();
    try {
      origin = new URL(record.url).origin;
    } catch { /* keep the configured endpoint */ }
    try {
      const response = await fetch(`${origin}/api/shares/${encodeURIComponent(record.id)}`, {
        method: "DELETE",
        headers: { "X-Share-Token": record.deleteToken || "" },
      });
      if (!response.ok && response.status !== 404) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.error || `Server returned ${response.status}`);
      }
      saveShareRecords(shareRecords().filter((item) => item.id !== record.id));
      return true;
    } catch (err) {
      toast(`Could not revoke link: ${err && err.message ? err.message : err}`);
      return false;
    }
  };

  const saveShareSettings = () => {
    state.shareEndpoint = String(els.settingsShareEndpoint.value || "").trim().replace(/\/+$/, "");
    state.shareToken = String(els.settingsShareToken.value || "").trim();
    try {
      localStorage.setItem("mdstudio.share.endpoint", state.shareEndpoint);
      localStorage.setItem("mdstudio.share.token", state.shareToken);
    } catch { /* storage unavailable */ }
  };

  const testShareConnection = async () => {
    saveShareSettings();
    const endpoint = shareEndpointValue();
    const status = els.settingsShareStatus;
    if (!endpoint) {
      status.textContent = "Enter a server URL first";
      status.className = "settings-share-status bad";
      return;
    }
    status.textContent = "Checking…";
    status.className = "settings-share-status";
    try {
      const response = await fetch(`${endpoint}/api/health`, { headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const health = await response.json();
      status.textContent = health.ok
        ? `Connected · ${health.storage} storage${health.ui === false ? " · reader assets missing" : ""}`
        : "Server reachable, storage is not healthy";
      status.className = `settings-share-status ${health.ok ? "ok" : "bad"}`;
    } catch (err) {
      status.textContent = `Could not connect: ${err && err.message ? err.message : err}`;
      status.className = "settings-share-status bad";
    }
  };

  const openSettings = () => {
    const modal = els.settingsModal;
    if (!modal) return;
    if (els.settingsVaultPath) {
      els.settingsVaultPath.textContent = state.vault ? state.vault.path : "No vault open";
      els.settingsVaultPath.title = state.vault ? state.vault.path : "";
    }
    applyReadingPrefs();
    loadAppInfo();
    if (els.settingsShareEndpoint) {
      els.settingsShareEndpoint.value = state.shareEndpoint;
      els.settingsShareToken.value = state.shareToken;
      els.settingsShareStatus.textContent = "";
      els.settingsShareStatus.className = "settings-share-status";
    }
    modal.hidden = false;
    const previousFocus = document.activeElement;
    const closeBtn = $("#settingsClose");
    const finish = () => {
      modal.hidden = true;
      modal.removeEventListener("pointerdown", onBackdrop);
      modal.removeEventListener("keydown", onKey);
      closeBtn.removeEventListener("click", finish);
      if (previousFocus && previousFocus.focus) previousFocus.focus();
    };
    const onBackdrop = (event) => { if (event.target === modal) finish(); };
    const onKey = (event) => {
      if (event.key === "Escape") { event.preventDefault(); finish(); }
      if (event.key === "Tab") {
        const focusable = [...modal.querySelectorAll("button, input")];
        if (!focusable.length) return;
        const index = focusable.indexOf(document.activeElement);
        if (index >= 0) {
          event.preventDefault();
          focusable[(index + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length].focus();
        }
      }
    };
    closeBtn.addEventListener("click", finish);
    modal.addEventListener("pointerdown", onBackdrop);
    modal.addEventListener("keydown", onKey);
    setTimeout(() => modal.querySelector(".font-option.active")?.focus(), 20);
  };

  const openContextMenu = (x, y, path) => {
    closePopovers();
    state.contextPath = path;
    els.contextMenu.hidden = false;
    const rect = els.contextMenu.getBoundingClientRect();
    const left = Math.min(x, window.innerWidth - rect.width - 12);
    const top = Math.min(y, window.innerHeight - rect.height - 12);
    els.contextMenu.style.left = `${Math.max(8, left)}px`;
    els.contextMenu.style.top = `${Math.max(8, top)}px`;
    refreshIcons();
    requestAnimationFrame(() => els.contextMenu.querySelector(".context-item")?.focus());
  };

  const deleteNote = async (path) => {
    const note = noteByPath(path);
    if (!note) return;
    const ok = await confirmAction({
      kicker: "DELETE NOTE",
      title: `Delete “${note.title}”?`,
      copy: "The Markdown file will be removed from the vault. This cannot be undone.",
      button: "Delete note",
    });
    if (!ok) return;
    try {
      const wasCurrent = state.current && state.current.path === path;
      await invoke("delete_note", { path });
      const info = await refreshVault();
      if (wasCurrent) {
        state.current = null;
        const next = featuredNote(info.notes);
        if (next) await openNote(next.path);
        else showEmptyVault(info);
      }
      toast("Note deleted");
    } catch (err) {
      toast(`Could not delete note: ${err}`);
    }
  };

  const moveNote = async (path, folder) => {
    const note = noteByPath(path);
    if (!note || !folder) return;
    if (note.folder === folder) {
      toast(`Already in ${folder}/`);
      return;
    }
    try {
      if (!(await ensureSaved())) return;
      const wasCurrent = state.current && state.current.path === path;
      const moved = await invoke("move_note", { path, folder });
      await refreshVault();
      state.openFolders.add(folder);
      if (wasCurrent) {
        state.current = null;
        await openNote(moved.path);
      } else {
        renderSidebar();
      }
      toast(`Moved to ${folder}/`);
    } catch (err) {
      toast(`Could not move note: ${err}`);
    }
  };

  const createFolder = async (parent = "") => {
    const name = await openInputModal({
      kicker: parent ? "NEW SUBFOLDER" : "NEW FOLDER",
      title: parent ? `New folder in ${parent}/` : "Create a folder",
      copy: "Folders are ordinary directories inside your vault. Drop notes onto them to move them.",
      label: "Folder name",
      value: "new-folder",
      button: "Create folder",
    });
    if (!name) return;
    try {
      const folderName = (parent ? `${parent.replace(/\/$/, "")}/${name}` : name).replace(/^\/|\/$/g, "");
      await invoke("create_folder", { folder: folderName });
      await refreshVault();
      state.openFolders.add(folderName);
      state.selectedFolder = folderName;
      renderSidebar();
      toast(`Created ${folderName}/`);
    } catch (err) {
      toast(`Could not create folder: ${err}`);
    }
  };

  const createNoteFlow = async (folderOverride = null) => {
    const folder = folderOverride !== null
      ? folderOverride
      : (state.selectedFolder || (state.current && state.current.folder) || "");
    const title = await openNewNoteModal(folder);
    if (!title || !title.trim()) return;
    try {
      const note = await invoke("create_note", { folder, title: title.trim() });
      await refreshVault();
      state.openFolders.add(folder);
      state.selectedFolder = folder;
      renderSidebar();
      renderRecent();
      await openNote(note.path);
    } catch (err) {
      toast(`Could not create note: ${err}`);
    }
  };

  const openFolderContextMenu = (x, y, folder) => {
    closePopovers();
    state.folderContextPath = folder;
    els.folderContextName.textContent = `${folder}/`;
    els.folderContextMenu.hidden = false;
    const rect = els.folderContextMenu.getBoundingClientRect();
    els.folderContextMenu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - rect.width - 12))}px`;
    els.folderContextMenu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - rect.height - 12))}px`;
    refreshIcons();
    requestAnimationFrame(() => els.folderContextMenu.querySelector(".context-item")?.focus());
  };

  const renameFolder = async (folder) => {
    const current = state.current && state.current.path;
    const name = await openInputModal({
      kicker: "RENAME FOLDER",
      title: "Rename folder",
      copy: "The folder and its notes will keep their contents; only the folder name changes.",
      label: "New folder name",
      value: folder.split("/").pop(),
      button: "Rename folder",
    });
    if (!name) return;
    try {
      const newFolder = await invoke("rename_folder", { path: folder, newName: name });
      await refreshVault();
      if (state.selectedFolder === folder || state.selectedFolder.startsWith(`${folder}/`)) {
        state.selectedFolder = newFolder + state.selectedFolder.slice(folder.length);
        state.openFolders.add(state.selectedFolder);
      }
      if (current && current.startsWith(`${folder}/`)) {
        state.current = null;
        await openNote(newFolder + current.slice(folder.length));
      } else {
        renderSidebar();
      }
      toast(`Renamed to ${newFolder}/`);
    } catch (err) {
      toast(`Could not rename folder: ${err}`);
    }
  };

  const deleteFolder = async (folder) => {
    const ok = await confirmAction({
      kicker: "DELETE FOLDER",
      title: `Delete “${folder}/”?`,
      copy: "Only empty folders can be deleted. Notes and files inside will block the deletion.",
      button: "Delete folder",
    });
    if (!ok) return;
    try {
      const current = state.current && state.current.path;
      await invoke("delete_folder", { path: folder });
      const info = await refreshVault();
      if (state.selectedFolder === folder || state.selectedFolder.startsWith(`${folder}/`)) {
        state.selectedFolder = (state.current && state.current.folder) || (info.folders[0] || "");
      }
      renderSidebar();
      if (current && current.startsWith(`${folder}/`)) {
        state.current = null;
        const next = featuredNote(info.notes);
        if (next) await openNote(next.path);
        else showEmptyVault(info);
      }
      toast("Folder deleted");
    } catch (err) {
      toast(`Could not delete folder: ${err}`);
    }
  };

  const bindUI = () => {
    document.addEventListener("contextmenu", (event) => {
      if (event.target.closest("input, textarea, [contenteditable='true'], .CodeMirror")) return;
      event.preventDefault();
    });
    const getCurrent = window.__TAURI__ && window.__TAURI__.window
      ? window.__TAURI__.window.getCurrentWindow
      : null;
    const currentWindow = getCurrent ? getCurrent() : null;
    if (currentWindow) {
      $("#winMin").addEventListener("click", () => currentWindow.minimize());
      $("#winMax").addEventListener("click", () => currentWindow.toggleMaximize());
      $("#winClose").addEventListener("click", () => currentWindow.close());
      $("#titlebar").addEventListener("dblclick", (event) => {
        if (!event.target.closest(".window-controls")) currentWindow.toggleMaximize();
      });
    }
    els.rendered.addEventListener("click", (event) => {
      const anchor = event.target.closest("a[href]");
      if (!anchor) return;
      const url = anchor.href;
      if (!/^https?:\/\//i.test(url)) return;
      event.preventDefault();
      openExternalUrl(url);
    });
    $("#diagramClose").addEventListener("click", closeDiagramViewer);
    $("#diagramZoomIn").addEventListener("click", () => setDiagramZoom(state.diagram.zoom * 1.25));
    $("#diagramZoomOut").addEventListener("click", () => setDiagramZoom(state.diagram.zoom / 1.25));
    $("#diagramZoomReset").addEventListener("click", fitDiagram);
    $("#diagramModal").addEventListener("pointerdown", (event) => {
      if (event.target === $("#diagramModal")) closeDiagramViewer();
    });
    const diagramViewport = $("#diagramViewport");
    const markmapFullscreenTarget = (event) => !!(event.target && event.target.closest && event.target.closest(".diagram-markmap-host"));
    diagramViewport.addEventListener("pointerdown", (event) => {
      // The fullscreen markmap owns its own pan/zoom and node click handling.
      // Capturing the pointer here would swallow node clicks and make the map
      // appear read-only.
      if (markmapFullscreenTarget(event)) return;
      if (event.button !== 0) return;
      const d = state.diagram;
      d.dragging = true;
      d.startX = event.clientX;
      d.startY = event.clientY;
      d.originX = d.panX;
      d.originY = d.panY;
      diagramViewport.classList.add("dragging");
      diagramViewport.setPointerCapture(event.pointerId);
    });
    diagramViewport.addEventListener("pointermove", (event) => {
      const d = state.diagram;
      if (!d.dragging) return;
      d.panX = d.originX + event.clientX - d.startX;
      d.panY = d.originY + event.clientY - d.startY;
      updateDiagramTransform();
    });
    const endDiagramDrag = (event) => {
      state.diagram.dragging = false;
      diagramViewport.classList.remove("dragging");
      if (diagramViewport.hasPointerCapture(event.pointerId)) diagramViewport.releasePointerCapture(event.pointerId);
    };
    diagramViewport.addEventListener("pointerup", endDiagramDrag);
    diagramViewport.addEventListener("pointercancel", endDiagramDrag);
    diagramViewport.addEventListener("dblclick", fitDiagram);
    diagramViewport.addEventListener("wheel", (event) => {
      // Let markmap's d3 zoom receive wheel/trackpad events. The outer viewer
      // zoom is only for images, Mermaid and Graphviz.
      if (markmapFullscreenTarget(event)) return;
      event.preventDefault();
      const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
      setDiagramZoom(state.diagram.zoom * factor);
    }, { passive: false });
    const searchKbd = $("#searchKbd");
    if (searchKbd) {
      searchKbd.textContent = /Mac|iPhone|iPad/i.test(navigator.platform || "") ? "⌘K" : "Ctrl K";
    }
    $("#viewToggle").addEventListener("click", (event) => {
      const btn = event.target.closest("button[data-mode]");
      if (btn) setMode(btn.dataset.mode, true);
    });

    const clearSearch = () => {
      clearTimeout(state.searchTimer);
      state.searchToken++;
      state.searchQuery = "";
      state.searchResults = [];
      state.searchReady = false;
      els.search.value = "";
      renderSidebar();
      renderRecent();
    };
    const runSearch = (query) => {
      clearTimeout(state.searchTimer);
      const token = ++state.searchToken;
      state.searchQuery = query;
      state.searchReady = false;
      state.searchResults = [];
      renderSidebar();
      renderRecent();
      if (!query) return;
      state.searchTimer = setTimeout(async () => {
        try {
          const results = await invoke("search_notes", { query });
          if (token !== state.searchToken || state.searchQuery !== query) return;
          state.searchResults = results;
          state.searchReady = true;
          renderSidebar();
          renderRecent();
        } catch (err) {
          if (token === state.searchToken) toast(`Search failed: ${err}`);
        }
      }, 180);
    };
    els.search.addEventListener("input", () => runSearch(els.search.value.trim().toLowerCase()));
    els.search.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        clearSearch();
        els.search.blur();
      }
    });
    els.folderTree.addEventListener("click", (event) => {
      if (event.target.closest("[data-clear-search]")) {
        clearSearch();
        els.search.focus();
      }
    });

    els.outlineToggle.addEventListener("click", (event) => {
      event.stopPropagation();
      state.outlineOpen = !state.outlineOpen;
      els.floatingOutline.hidden = !state.outlineOpen;
      els.outlineToggle.setAttribute("aria-expanded", String(state.outlineOpen));
      positionOutlineChrome();
      if (state.outlineOpen) {
        requestAnimationFrame(() => {
          const first = $("#outline a, #outline button") || $("#outlineClose");
          if (first) first.focus();
        });
      }
    });
    $("#outlineClose").addEventListener("click", closeOutline);
    els.floatingOutline.addEventListener("focusout", (event) => {
      if (!state.outlineOpen) return;
      const next = event.relatedTarget;
      if (next && (els.floatingOutline.contains(next) || els.outlineToggle.contains(next))) return;
      closeOutline();
    });
    document.addEventListener("pointerdown", (event) => {
      if (!state.outlineOpen) return;
      if (event.target.closest("#floatingOutline, #outlineToggle")) return;
      closeOutline();
    }, true);
    $("#toggleLeft").addEventListener("click", () => {
      state.leftCollapsed = !state.leftCollapsed;
      applySidebarState();
    });
    els.settingsBtn.addEventListener("click", openSettings);
    els.shareBtn.addEventListener("click", () => openShareModal());
    els.shareClose.addEventListener("click", closeShareModal);
    els.shareModal.addEventListener("pointerdown", (event) => {
      if (event.target === els.shareModal) closeShareModal();
    });
    els.shareModal.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeShareModal();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = $$("button, input", els.shareModal).filter((el) => !el.disabled && el.getClientRects().length);
      if (!focusable.length) return;
      const index = focusable.indexOf(document.activeElement);
      event.preventDefault();
      focusable[(index + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length].focus();
    });
    els.shareSubmit.addEventListener("click", createShareLink);
    els.shareCopyBtn.addEventListener("click", async () => {
      const ok = await copyToClipboard(state.shareRecord ? state.shareRecord.url : els.shareUrl.value);
      els.shareCopyBtn.textContent = ok ? "Copied" : "Copy failed";
      setTimeout(() => { els.shareCopyBtn.textContent = "Copy"; }, 1400);
    });
    els.shareOpen.addEventListener("click", () => {
      if (state.shareRecord) openExternalUrl(state.shareRecord.url);
    });
    els.shareRevoke.addEventListener("click", async () => {
      if (!state.shareRecord) return;
      if (await revokeShareRecord(state.shareRecord)) {
        toast("Link revoked");
        showShareOptions();
        renderShareRecents();
      }
    });
    els.shareTtls.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-ttl]");
      if (button) setShareTtl(Number(button.dataset.ttl));
    });
    els.shareRecentList.addEventListener("click", async (event) => {
      const button = event.target.closest("button[data-share-action]");
      if (!button) return;
      const row = button.closest("[data-share-id]");
      const record = shareRecords().find((item) => item.id === (row && row.dataset.shareId));
      if (!record) return;
      const action = button.dataset.shareAction;
      if (action === "copy") {
        const ok = await copyToClipboard(record.url);
        toast(ok ? "Link copied" : "Could not copy link");
      }
      if (action === "open") openExternalUrl(record.url);
      if (action === "revoke") {
        if (await revokeShareRecord(record)) {
          toast("Link revoked");
          renderShareRecents();
          if (state.shareRecord && state.shareRecord.id === record.id) showShareOptions();
        }
      }
    });
    els.settingsShareEndpoint.addEventListener("change", saveShareSettings);
    els.settingsShareEndpoint.addEventListener("blur", saveShareSettings);
    els.settingsShareToken.addEventListener("change", saveShareSettings);
    els.settingsShareTest.addEventListener("click", testShareConnection);
    if (els.settingsShareApply) {
      els.settingsShareApply.addEventListener("click", () => openExternalUrl(SHARE_APPLY_URL));
    }
    $("#settingsOpenVault").addEventListener("click", openVaultFolder);
    $("#settingsRegisterFile").addEventListener("click", registerFileHandler);
    els.vaultPath.addEventListener("click", openVaultFolder);
    els.vaultPath.title = "Open vault folder in Explorer";
    $("#openVaultFolderBtn").addEventListener("click", () => {
      closePopovers();
      openVaultFolder();
    });
    $("#appRepo").addEventListener("click", (event) => {
      event.preventDefault();
      openExternalUrl($("#appRepo").href);
    });
    $("#settingsChangeVault").addEventListener("click", () => {
      $("#settingsClose").click();
      openVaultPicker();
    });
    $$("#fontOptions .font-option").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.readingFont = btn.dataset.readingFont;
        applyReadingPrefs();
      });
    });
    els.fontSizeRange.addEventListener("input", () => {
      state.readingSize = Number(els.fontSizeRange.value);
      applyReadingPrefs();
    });
    [["heading1Range", "heading1Size"], ["heading2Range", "heading2Size"], ["heading3Range", "heading3Size"]].forEach(([rangeKey, stateKey]) => {
      const range = els[rangeKey];
      if (!range) return;
      range.addEventListener("input", () => {
        state[stateKey] = Number(range.value);
        applyReadingPrefs();
      });
    });

    els.vaultBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      const willOpen = els.vaultMenu.hidden;
      closePopovers();
      if (willOpen) {
        renderVaultMenu();
        els.vaultMenu.hidden = false;
        els.vaultBtn.setAttribute("aria-expanded", "true");
        requestAnimationFrame(() => els.vaultMenu.querySelector(".menu-item")?.focus());
      }
    });
    els.openVaultBtn.addEventListener("click", openVaultPicker);

    els.themeBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      const willOpen = els.themeMenu.hidden;
      closePopovers();
      if (willOpen) {
        els.themeMenu.hidden = false;
        els.themeBtn.setAttribute("aria-expanded", "true");
        requestAnimationFrame(() => els.themeMenu.querySelector(".theme-option.active")?.focus());
      }
    });
    $$("#themeMenu .theme-option").forEach((btn) => {
      btn.addEventListener("click", () => applyTheme(btn.dataset.theme));
    });
    els.emojiGrid.innerHTML = EMOJI_CHOICES.map((emoji) => (
      `<button class="emoji-choice" type="button" role="menuitem" data-emoji="${emoji}">${emoji}</button>`
    )).join("");
    $$(".emoji-choice", els.emojiGrid).forEach((btn) => {
      btn.addEventListener("click", () => insertEmoji(btn.dataset.emoji));
    });
    els.emojiBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      const willOpen = els.emojiMenu.hidden;
      closePopovers();
      if (willOpen) {
        els.emojiMenu.hidden = false;
        els.emojiBtn.setAttribute("aria-expanded", "true");
        requestAnimationFrame(() => els.emojiGrid.querySelector(".emoji-choice")?.focus());
      }
    });
    [els.vaultMenu, els.themeMenu, els.emojiMenu].forEach((menu) => {
      menu.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          closePopovers();
          return;
        }
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        event.preventDefault();
        const items = $$('[role="menuitem"]', menu);
        const index = items.indexOf(document.activeElement);
        const next = event.key === "ArrowDown"
          ? (index + 1) % items.length
          : (index - 1 + items.length) % items.length;
        items[next]?.focus();
      });
    });

    els.newNoteBtn.addEventListener("click", () => createNoteFlow());
    els.newFolderBtn.addEventListener("click", () => createFolder());

    els.contextMenu.addEventListener("click", async (event) => {
      const item = event.target.closest("button[data-action]");
      if (!item) return;
      const path = state.contextPath;
      closePopovers();
      if (!path) return;
      if (item.dataset.action === "open") await openNote(path);
      if (item.dataset.action === "move") openMoveModal(path);
      if (item.dataset.action === "history") openHistoryModal(path);
      if (item.dataset.action === "share") await openShareModal(path);
      if (item.dataset.action === "reveal") await revealNote(path);
      if (item.dataset.action === "delete") await deleteNote(path);
    });
    els.contextMenu.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closePopovers();
        return;
      }
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      const items = $$(".context-item", els.contextMenu);
      const index = items.indexOf(document.activeElement);
      const next = event.key === "ArrowDown"
        ? (index + 1) % items.length
        : (index - 1 + items.length) % items.length;
      items[next]?.focus();
    });

    els.folderContextMenu.addEventListener("click", async (event) => {
      const item = event.target.closest("button[data-folder-action]");
      if (!item) return;
      const folder = state.folderContextPath;
      closePopovers();
      if (!folder) return;
      if (item.dataset.folderAction === "new-note") await createNoteFlow(folder);
      if (item.dataset.folderAction === "new-folder") await createFolder(folder);
      if (item.dataset.folderAction === "rename") await renameFolder(folder);
      if (item.dataset.folderAction === "delete") await deleteFolder(folder);
    });
    els.folderContextMenu.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closePopovers();
        return;
      }
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      const items = $$(".context-item", els.folderContextMenu);
      const index = items.indexOf(document.activeElement);
      const next = event.key === "ArrowDown"
        ? (index + 1) % items.length
        : (index - 1 + items.length) % items.length;
      items[next]?.focus();
    });

    document.addEventListener("click", (event) => {
      if (!event.target.closest(".popover, #vaultBtn, #themeBtn, #contextMenu, #folderContextMenu")) closePopovers();
    });
    document.addEventListener("keydown", (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s" && state.mode === "mdedit") {
        event.preventDefault();
        saveNow();
        return;
      }
      if (event.key !== "Escape") return;
      const diagramModal = $("#diagramModal");
      if (diagramModal && !diagramModal.hidden) {
        closeDiagramViewer();
        return;
      }
      if (state.outlineOpen) {
        closeOutline();
        return;
      }
      const historyModal = $("#historyModal");
      if (historyModal && !historyModal.hidden) {
        $("#historyClose").click();
        return;
      }
      const confirmModal = $("#confirmModal");
      const noteModal = $("#noteModal");
      if (confirmModal && !confirmModal.hidden) {
        $("#confirmCancel").click();
        return;
      }
      if (els.shareModal && !els.shareModal.hidden) {
        closeShareModal();
        return;
      }
      if (noteModal && !noteModal.hidden) {
        $("#noteCancel").click();
        return;
      }
      closePopovers();
    });
    els.previewPane.addEventListener("scroll", () => { els.contextMenu.hidden = true; });

    els.syncBtn.addEventListener("click", () => {
      toast("This build stores notes locally. S3 / OSS sync is in the design doc, not enabled yet.");
    });

    window.addEventListener("keydown", (event) => {
      const mod = event.metaKey || event.ctrlKey;
      if (!mod) return;
      if (event.key.toLowerCase() === "k") {
        event.preventDefault();
        els.search.focus();
        els.search.select();
      }
      if (event.key.toLowerCase() === "s") {
        event.preventDefault();
        saveNow();
      }
      if (event.key.toLowerCase() === "e") {
        event.preventDefault();
        setMode(state.mode === "source" ? "rendered" : "source");
      }
    });

    window.addEventListener("blur", () => saveNow());
  };

  /* ------------------------------------------------------------------ */
  /* boot                                                               */
  /* ------------------------------------------------------------------ */

  const boot = async () => {
    bindUI();
    initEditor();
    setupWidthDrag();
    setupPanelResize();
    setupSplitResizer();
    applyPanelWidths();
    applyReadingPrefs();
    applySidebarState();
    initMermaid();
    applyTheme(state.theme);
    refreshIcons();
    setupExternalDrop();
    if (window.__TAURI__ && window.__TAURI__.event) {
      window.__TAURI__.event.listen("open-external-file", (event) => {
        if (event && event.payload) openExternalFile(event.payload);
      });
    }
    setMode("rendered");
    try {
      const vault = await invoke("bootstrap");
      applyVault(vault);
      const startupFile = await invoke("take_startup_file").catch(() => null);
      if (startupFile) {
        await openExternalFile(startupFile);
      } else if (vault.notes.length) {
        const featured = vault.notes.find((n) => /(^|\/)quiet-web\.md$/i.test(n.path)) || vault.notes[0];
        await openNote(featured.path);
      } else {
        els.rendered.innerHTML = `<div class="empty">No notes yet.<small>Open a folder or create a note.</small></div>`;
      }
    } catch (err) {
      setSaveState("Startup failed", false);
      els.rendered.innerHTML = `<div class="empty">Could not open the vault.<small>${escapeHtml(String(err))}</small></div>`;
    }
    refreshIcons();
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();



