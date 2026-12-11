#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use base64::Engine;
use serde::Serialize;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{Emitter, Manager, State};

struct AppState {
    vault: Mutex<Option<PathBuf>>,
    startup_file: Mutex<Option<PathBuf>>,
}

#[derive(Serialize, Clone)]
struct NoteMeta {
    path: String,
    title: String,
    excerpt: String,
    tags: Vec<String>,
    modified: u64,
    folder: String,
}

#[derive(Serialize)]
struct VaultInfo {
    path: String,
    name: String,
    notes: Vec<NoteMeta>,
    folders: Vec<String>,
}

#[derive(Serialize, Clone)]
struct ExternalNote {
    path: String,
    title: String,
    tags: Vec<String>,
    modified: u64,
    content: String,
}

#[derive(Serialize)]
struct AppInfo {
    version: String,
    build_unix: u64,
    release_date: String,
    repository: String,
}

#[derive(Serialize, Clone)]
struct BackupMeta {
    id: String,
    modified: u64,
    size: u64,
}

#[derive(Serialize)]
struct Backlink {
    path: String,
    title: String,
    excerpt: String,
}

fn to_slash(path: &Path) -> String {
    let mut value = path.to_string_lossy().replace('\\', "/");
    if let Some(rest) = value.strip_prefix("//?/UNC/") {
        value = format!("//{rest}");
    } else if let Some(rest) = value.strip_prefix("//?/") {
        value = rest.to_string();
    }
    value
}

fn is_safe_relative(rel: &str) -> bool {
    let p = Path::new(rel);
    if p.is_absolute() {
        return false;
    }
    !p.components().any(|c| matches!(c, Component::ParentDir | Component::RootDir | Component::Prefix(_)))
}

fn safe_path(vault: &Path, rel: &str) -> Result<PathBuf, String> {
    if !is_safe_relative(rel) {
        return Err("Invalid path".into());
    }
    let target = vault.join(rel);
    let canon = target
        .canonicalize()
        .map_err(|_| "File does not exist".to_string())?;
    if !canon.starts_with(vault) {
        return Err("Path escapes the vault".into());
    }
    Ok(canon)
}

fn validate_existing_ancestors(vault: &Path, path: &Path) -> Result<(), String> {
    let mut current = vault.to_path_buf();
    let rel = path.strip_prefix(vault).map_err(|_| "Path escapes the vault")?;
    for component in rel.components() {
        match component {
            Component::Normal(name) => {
                current.push(name);
                if current.exists() {
                    let canon = current.canonicalize().map_err(|e| e.to_string())?;
                    if !canon.starts_with(vault) {
                        return Err("Path escapes the vault".into());
                    }
                }
            }
            Component::CurDir => {}
            _ => return Err("Invalid path".into()),
        }
    }
    Ok(())
}

fn safe_target(vault: &Path, rel: &str) -> Result<PathBuf, String> {
    if !is_safe_relative(rel) {
        return Err("Invalid path".into());
    }
    let target = vault.join(rel);
    let parent = target.parent().ok_or("Invalid path")?;
    validate_existing_ancestors(vault, parent)?;
    fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    let parent = parent.canonicalize().map_err(|e| e.to_string())?;
    if !parent.starts_with(vault) {
        return Err("Path escapes the vault".into());
    }
    let target = parent.join(target.file_name().ok_or("Invalid file name")?);
    if target.exists() {
        let canon = target.canonicalize().map_err(|e| e.to_string())?;
        if !canon.starts_with(vault) {
            return Err("Path escapes the vault".into());
        }
    }
    Ok(target)
}

fn parse_frontmatter(content: &str) -> (Vec<String>, String) {
    let mut tags = Vec::new();
    let mut body = content;
    if content.starts_with("---") {
        if let Some(end) = content[3..].find("\n---") {
            let fm = &content[3..3 + end];
            for line in fm.lines() {
                let line = line.trim();
                if let Some(rest) = line.strip_prefix("tags:") {
                    let rest = rest.trim().trim_start_matches('[').trim_end_matches(']');
                    for tag in rest.split(',') {
                        let tag = tag.trim().trim_matches('"').trim_matches('\'').trim_start_matches('#');
                        if !tag.is_empty() {
                            tags.push(tag.to_string());
                        }
                    }
                }
            }
            body = &content[3 + end + 4..];
        }
    }
    (tags, body.to_string())
}

fn first_heading(body: &str, fallback: &str) -> String {
    for line in body.lines() {
        if let Some(rest) = line.strip_prefix("# ") {
            let title = rest.trim();
            if !title.is_empty() {
                return title.to_string();
            }
        }
    }
    fallback.to_string()
}

fn excerpt(body: &str) -> String {
    for line in body.lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') || line.starts_with("![") || line.starts_with("```") {
            continue;
        }
        let clean = line
            .trim_start_matches('>')
            .trim()
            .trim_matches('*')
            .trim_matches('_')
            .trim_matches('`')
            .to_string();
        if !clean.is_empty() {
            return clean.chars().take(120).collect();
        }
    }
    String::new()
}

fn note_meta(vault: &Path, path: &Path, content: &str) -> NoteMeta {
    let rel = path.strip_prefix(vault).unwrap_or(path);
    let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("Untitled");
    let (tags, body) = parse_frontmatter(content);
    let title = first_heading(&body, stem);
    let folder = rel.parent().map(to_slash).unwrap_or_default();
    let modified = fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0);
    NoteMeta {
        path: to_slash(rel),
        title,
        excerpt: excerpt(&body),
        tags,
        modified,
        folder,
    }
}

fn walk_notes(vault: &Path, dir: &Path, out: &mut Vec<NoteMeta>) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(ft) = entry.file_type() else { continue };
        if ft.is_dir() {
            let name = entry.file_name();
            let name = name.to_string_lossy();
            if name.starts_with('.') || name == "node_modules" || name == "target" {
                continue;
            }
            walk_notes(vault, &path, out);
        } else if ft.is_file()
            && path.extension().and_then(|e| e.to_str()).map(|e| e.eq_ignore_ascii_case("md")).unwrap_or(false)
        {
            if let Ok(content) = fs::read_to_string(&path) {
                out.push(note_meta(vault, &path, &content));
            }
        }
    }
}

fn walk_folders(vault: &Path, dir: &Path, out: &mut Vec<String>) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let Ok(ft) = entry.file_type() else { continue };
        if !ft.is_dir() {
            continue;
        }
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if name.starts_with('.') || name == "assets" || name == "node_modules" || name == "target" {
            continue;
        }
        let path = entry.path();
        if let Ok(rel) = path.strip_prefix(vault) {
            out.push(to_slash(rel));
        }
        walk_folders(vault, &path, out);
    }
}

fn vault_info(vault: &Path) -> Result<VaultInfo, String> {
    let canon = vault.canonicalize().map_err(|e| e.to_string())?;
    let mut notes = Vec::new();
    walk_notes(&canon, &canon, &mut notes);
    notes.sort_by(|a, b| b.modified.cmp(&a.modified));
    let mut folders = Vec::new();
    walk_folders(&canon, &canon, &mut folders);
    folders.sort();
    let name = canon
        .file_name()
        .and_then(|s| s.to_str())
        .filter(|s| !s.is_empty())
        .unwrap_or("Personal")
        .to_string();
    Ok(VaultInfo { path: to_slash(&canon), name, notes, folders })
}

fn write_if_missing(path: &Path, content: &str) {
    if !path.exists() {
        if let Some(parent) = path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        let _ = fs::write(path, content.as_bytes());
    }
}

fn write_bytes_if_missing(path: &Path, content: &[u8]) {
    if !path.exists() {
        if let Some(parent) = path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        let _ = fs::write(path, content);
    }
}

fn ensure_sample_vault(vault: &Path) {
    let _ = fs::create_dir_all(vault);
    let _ = fs::create_dir_all(vault.join("essays"));
    let _ = fs::create_dir_all(vault.join("architecture"));
    let _ = fs::create_dir_all(vault.join("reading-log"));
    let _ = fs::create_dir_all(vault.join("daily"));
    let _ = fs::create_dir_all(vault.join("assets"));
    write_bytes_if_missing(&vault.join("assets/desk.jpg"), include_bytes!("../../ui/assets/desk.jpg"));

    write_if_missing(
        &vault.join("essays/quiet-web.md"),
        r#"---
title: Field notes: the quiet web
tags: essays, small-web
date: Dec 6, 2026
---
# Field notes: the quiet web

A personal folder of plain-text notes ages better than any hosted workspace. When your essays live as ordinary Markdown files on disk, reading feels unhurried again—free from notification badges, algorithmic feeds, and proprietary lock-in.

```mermaid
flowchart LR
  A[Local .md] --> B[Diff Queue]
  B --> C[S3 Bucket]
  C --> D((Mobile))
```

![Morning desk notes drafted offline before syncing the personal vault.](assets/desk.jpg)

## 1. Why plain text endures

A file you can open in ten years is a better archive than a database you rent by the month. Markdown keeps the words portable while leaving room for diagrams, images, and the occasional table.

## 2. Sync without a server

The vault is the source of truth. Sync is a background courtesy: immutable revisions travel to S3 or OSS, and conflicts become visible copies instead of silent overwrites.

```toml
[vault]
path = "~/Notes/Personal"
remote = "s3://quiet-web-vault"
conflict_policy = "keep-both-with-timestamp"
```

## 3. Quiet tools

A writing tool should feel like a desk, not a control panel. The best interface is the one that disappears while the sentence is being made.
"#,
    );

    write_if_missing(
        &vault.join("architecture/sync-topology.md"),
        r#"---
title: Sync topology & graph notes
tags: architecture, mermaid
date: Dec 5, 2026
---
# Sync topology & graph notes

Notes stay readable as plain files on disk. When online, only changed SHA-256 chunks replicate to S3.

```mermaid
sequenceDiagram
  participant Disk as Local Vault
  participant S3 as S3 Bucket
  Disk->>S3: PUT diff/quiet-web.md
  S3-->>Disk: 200 ETag "9f2a"
```

Below is the dependency graph for the Markdown parser:

```dot
digraph Parser {
  rankdir=LR;
  node [shape=box, style=rounded];
  Source -> AST -> Mermaid;
  AST -> Graphviz;
  AST -> HTML;
}
```

The queue is deliberately boring: one writer per device, content-addressed revisions, and a tombstone that outlives the deleted note.
"#,
    );

    write_if_missing(
        &vault.join("essays/graphviz-for-writers.md"),
        r##"---
title: Graphviz for writers
tags: diagrams, graphviz
date: Dec 3, 2026
---
# Graphviz for writers

Using DOT digraphs to map essay arguments before drafting prose.

```dot
digraph Essay {
  rankdir=LR;
  node [shape=box, style="rounded,filled", fillcolor="#FEFCF8", color="#C9C6BE"];
  Claim -> Evidence;
  Evidence -> Objection;
  Objection -> Revision;
  Revision -> Claim;
}
```

The graph is not decoration. It is a way to notice which claim is carrying too much weight.

See also [[quiet-web]].
"##,
    );

    write_if_missing(
        &vault.join("essays/mind-map-outline.md"),
        r#"---
title: Mapping an essay as a mind map
tags: essays, markmap
date: Dec 2, 2026
---
# Mapping an essay as a mind map

Drafting starts with the shape of the argument, not the first sentence. A mind map keeps the branches visible while the prose is still provisional.

```markmap
# The quiet web
## Why plain text
- Portable in ten years
- Diffable in git
- Readable without an app
## Where sync fits
- Immutable revisions
- S3 or OSS as a destination
- Conflicts stay visible
## What to leave out
- Accounts
- Feeds
- Analytics
```

The map is a sketch, not an outline. Once a branch carries too many children, it is usually two essays wearing one title.
"#,
    );

    write_if_missing(
        &vault.join("reading-log/autumn-reading-list.md"),
        r#"---
title: Autumn reading list
tags: reading, books
date: Nov 28, 2026
---
# Autumn reading list

Notes on Stewart Brand, Robin Sloan, and vernacular software tools.

- *How Buildings Learn* — Stewart Brand
- *The Maintenance Race* — Stewart Brand
- *Goodreads* — Robin Sloan

The through-line is maintenance: the quiet work that keeps a system legible after the launch post is forgotten.
"#,
    );

    write_if_missing(
        &vault.join("essays/plain-text-longevity.md"),
        r#"---
title: Plain-text longevity
tags: essays, plain-text
date: Nov 19, 2026
---
# Plain-text longevity

Why UTF-8 files outlast every proprietary note database.

A note is a small promise to your future self. The format should be boring enough to keep that promise.

See [[quiet-web]] for the longer version.
"#,
    );

    write_if_missing(
        &vault.join("architecture/local-first.md"),
        r#"---
title: Local-first, by default
tags: architecture, sync
date: Nov 12, 2026
---
# Local-first, by default

The app opens a folder, not an account. Network storage is a destination, not a gate.

1. The vault is a folder of `.md` files.
2. The index is rebuildable.
3. Sync is optional and observable.
4. Conflicts are never silent.

See [[quiet-web]] and [[sync-topology]].
"#,
    );
}

#[tauri::command]
fn bootstrap(state: State<'_, AppState>, app: tauri::AppHandle) -> Result<VaultInfo, String> {
    let mut guard = state.vault.lock().map_err(|_| "State lock failed")?;
    let vault = if let Some(existing) = guard.clone() {
        existing
    } else {
        let dir = if let Some(custom) = std::env::var_os("MDSTUDIO_VAULT") {
            PathBuf::from(custom)
        } else {
            app.path()
                .document_dir()
                .map(|d| d.join("MD Studio").join("Personal"))
                .or_else(|_| app.path().app_data_dir().map(|d| d.join("Personal")))
                .map_err(|e| format!("vault directory: {e}"))?
        };
        eprintln!("MD Studio vault: {}", dir.display());
        ensure_sample_vault(&dir);
        dir
    };
    ensure_sample_vault(&vault);
    *guard = Some(vault.clone());
    vault_info(&vault).map_err(|e| format!("{}: {e}", vault.display()))
}

#[tauri::command]
async fn pick_vault(state: State<'_, AppState>) -> Result<Option<VaultInfo>, String> {
    let picked = tauri::async_runtime::spawn_blocking(|| {
        rfd::FileDialog::new()
            .set_title("Open a Markdown vault")
            .pick_folder()
    })
    .await
    .map_err(|e| e.to_string())?;
    let Some(path) = picked else { return Ok(None) };
    let info = vault_info(&path)?;
    let mut guard = state.vault.lock().map_err(|_| "State lock failed")?;
    *guard = Some(path);
    Ok(Some(info))
}

#[tauri::command]
fn open_vault(state: State<'_, AppState>, path: String) -> Result<VaultInfo, String> {
    let dir = PathBuf::from(path);
    if !dir.is_dir() {
        return Err("That folder does not exist".into());
    }
    let info = vault_info(&dir)?;
    let mut guard = state.vault.lock().map_err(|_| "State lock failed")?;
    *guard = Some(dir);
    Ok(info)
}

#[tauri::command]
fn search_notes(state: State<'_, AppState>, query: String) -> Result<Vec<NoteMeta>, String> {
    let needle = query.trim().to_lowercase();
    if needle.is_empty() {
        return Ok(Vec::new());
    }
    let guard = state.vault.lock().map_err(|_| "State lock failed")?;
    let vault = guard.as_ref().ok_or("No vault open")?.canonicalize().map_err(|e| e.to_string())?;
    let mut notes = Vec::new();
    walk_notes(&vault, &vault, &mut notes);
    let mut matches = Vec::new();
    for note in notes {
        let Ok(path) = safe_path(&vault, &note.path) else { continue };
        let Ok(content) = fs::read_to_string(path) else { continue };
        let haystack = format!(
            "{} {} {} {}",
            note.title,
            note.tags.join(" "),
            note.excerpt,
            content
        ).to_lowercase();
        if haystack.contains(&needle) {
            matches.push(note);
        }
    }
    matches.sort_by(|a, b| b.modified.cmp(&a.modified));
    Ok(matches)
}

#[tauri::command]
fn get_vault(state: State<'_, AppState>) -> Result<VaultInfo, String> {
    let guard = state.vault.lock().map_err(|_| "State lock failed")?;
    let vault = guard.as_ref().ok_or("No vault open")?.clone();
    vault_info(&vault)
}

#[tauri::command]
fn create_folder(state: State<'_, AppState>, folder: String) -> Result<(), String> {
    let guard = state.vault.lock().map_err(|_| "State lock failed")?;
    let vault = guard.as_ref().ok_or("No vault open")?.canonicalize().map_err(|e| e.to_string())?;
    let rel = folder.trim().trim_matches('/');
    if rel.is_empty() || !is_safe_relative(rel) {
        return Err("Enter a folder name without slashes or '..'".into());
    }
    let target = vault.join(rel);
    validate_existing_ancestors(&vault, &target)?;
    fs::create_dir_all(&target).map_err(|e| e.to_string())?;
    let canon = target.canonicalize().map_err(|e| e.to_string())?;
    if !canon.starts_with(&vault) {
        return Err("Folder escapes the vault".into());
    }
    Ok(())
}

#[tauri::command]
fn rename_folder(state: State<'_, AppState>, path: String, new_name: String) -> Result<String, String> {
    let guard = state.vault.lock().map_err(|_| "State lock failed")?;
    let vault = guard.as_ref().ok_or("No vault open")?.canonicalize().map_err(|e| e.to_string())?;
    let src = safe_path(&vault, &path)?;
    if !src.is_dir() {
        return Err("That path is not a folder".into());
    }
    let new_name = new_name.trim();
    if new_name.is_empty()
        || new_name.contains('/')
        || new_name.contains('\\')
        || new_name == "."
        || new_name == ".."
        || !is_safe_relative(new_name)
    {
        return Err("Enter a folder name without slashes or '..'".into());
    }
    let parent = src.parent().ok_or("Invalid folder path")?;
    let dest = parent.join(new_name);
    if dest.exists() {
        return Err("A file or folder with that name already exists".into());
    }
    fs::rename(&src, &dest).map_err(|e| e.to_string())?;
    let rel = dest.strip_prefix(&vault).map_err(|_| "Path escapes the vault")?;
    Ok(to_slash(rel))
}

#[tauri::command]
fn delete_folder(state: State<'_, AppState>, path: String) -> Result<(), String> {
    let guard = state.vault.lock().map_err(|_| "State lock failed")?;
    let vault = guard.as_ref().ok_or("No vault open")?.canonicalize().map_err(|e| e.to_string())?;
    let target = safe_path(&vault, &path)?;
    if !target.is_dir() {
        return Err("That path is not a folder".into());
    }
    if target == vault {
        return Err("The vault root cannot be deleted".into());
    }
    let has_children = fs::read_dir(&target)
        .map_err(|e| e.to_string())?
        .next()
        .is_some();
    if has_children {
        return Err("Folder is not empty".into());
    }
    fs::remove_dir(&target).map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_note(state: State<'_, AppState>, path: String) -> Result<(), String> {
    let guard = state.vault.lock().map_err(|_| "State lock failed")?;
    let vault = guard.as_ref().ok_or("No vault open")?.canonicalize().map_err(|e| e.to_string())?;
    let target = safe_path(&vault, &path)?;
    if target.extension().and_then(|e| e.to_str()).map(|e| e.eq_ignore_ascii_case("md")).unwrap_or(false) {
        fs::remove_file(target).map_err(|e| e.to_string())
    } else {
        Err("Only Markdown notes can be deleted here".into())
    }
}

#[tauri::command]
fn move_note(state: State<'_, AppState>, path: String, folder: String) -> Result<NoteMeta, String> {
    let guard = state.vault.lock().map_err(|_| "State lock failed")?;
    let vault = guard.as_ref().ok_or("No vault open")?.canonicalize().map_err(|e| e.to_string())?;
    let src = safe_path(&vault, &path)?;
    let folder = folder.trim().trim_matches('/');
    if folder.is_empty() || !is_safe_relative(folder) {
        return Err("Invalid target folder".into());
    }
    let dest_dir = vault.join(folder);
    let dest_dir = dest_dir.canonicalize().map_err(|_| "Target folder does not exist")?;
    if !dest_dir.starts_with(&vault) || !dest_dir.is_dir() {
        return Err("Target folder is outside the vault".into());
    }
    if src.parent() == Some(dest_dir.as_path()) {
        let content = fs::read_to_string(&src).map_err(|e| e.to_string())?;
        return Ok(note_meta(&vault, &src, &content));
    }
    let stem = src.file_stem().and_then(|s| s.to_str()).unwrap_or("untitled");
    let mut dest = dest_dir.join(src.file_name().ok_or("Invalid file name")?);
    let mut n = 2;
    while dest.exists() {
        dest = dest_dir.join(format!("{stem}-{n}.md"));
        n += 1;
    }
    fs::rename(&src, &dest).map_err(|e| e.to_string())?;
    let content = fs::read_to_string(&dest).map_err(|e| e.to_string())?;
    Ok(note_meta(&vault, &dest, &content))
}

#[tauri::command]
fn read_note(state: State<'_, AppState>, path: String) -> Result<String, String> {
    let guard = state.vault.lock().map_err(|_| "State lock failed")?;
    let vault = guard.as_ref().ok_or("No vault open")?.canonicalize().map_err(|e| e.to_string())?;
    let p = safe_path(&vault, &path)?;
    fs::read_to_string(p).map_err(|e| e.to_string())
}

fn backup_dir(vault: &Path, target: &Path) -> Result<PathBuf, String> {
    let rel = target.strip_prefix(vault).map_err(|_| "Path escapes the vault")?;
    let parent = rel.parent().unwrap_or(Path::new(""));
    let stem = target.file_stem().and_then(|s| s.to_str()).unwrap_or("note");
    Ok(vault.join(".mdstudio").join("backups").join(parent).join(stem))
}

fn prune_backups(dir: &Path) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    let mut files: Vec<PathBuf> = entries
        .flatten()
        .filter(|e| e.file_type().map(|t| t.is_file()).unwrap_or(false))
        .map(|e| e.path())
        .filter(|p| {
            p.file_name()
                .and_then(|n| n.to_str())
                .map(|n| n.starts_with("backup-") && n.ends_with(".md"))
                .unwrap_or(false)
        })
        .collect();
    files.sort();
    while files.len() > 10 {
        let oldest = files.remove(0);
        let _ = fs::remove_file(oldest);
    }
}

fn backup_current(vault: &Path, target: &Path) -> Result<(), String> {
    if !target.is_file() {
        return Ok(());
    }
    let bytes = fs::read(target).map_err(|e| e.to_string())?;
    let dir = backup_dir(vault, target)?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let millis = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis();
    let mut path = dir.join(format!("backup-{millis}.md"));
    let mut suffix = 2;
    while path.exists() {
        path = dir.join(format!("backup-{millis}-{suffix}.md"));
        suffix += 1;
    }
    fs::write(&path, bytes).map_err(|e| e.to_string())?;
    prune_backups(&dir);
    Ok(())
}

#[tauri::command]
fn app_info() -> AppInfo {
    AppInfo {
        version: env!("CARGO_PKG_VERSION").to_string(),
        build_unix: option_env!("MDSTUDIO_BUILD_UNIX")
            .and_then(|value| value.parse().ok())
            .unwrap_or(0),
        release_date: "2026-12-11".to_string(),
        repository: "https://github.com/so2bin/mdstudio".to_string(),
    }
}

#[tauri::command]
fn open_vault_folder(state: State<'_, AppState>) -> Result<(), String> {
    let guard = state.vault.lock().map_err(|_| "State lock failed")?;
    let vault = guard.as_ref().ok_or("No vault open")?.canonicalize().map_err(|e| e.to_string())?;
    #[cfg(target_os = "windows")]
    let result = std::process::Command::new("explorer.exe").arg(&vault).spawn();
    #[cfg(target_os = "macos")]
    let result = std::process::Command::new("open").arg(&vault).spawn();
    #[cfg(all(unix, not(target_os = "macos")))]
    let result = std::process::Command::new("xdg-open").arg(&vault).spawn();
    result.map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
fn reveal_note(state: State<'_, AppState>, path: String) -> Result<(), String> {
    let guard = state.vault.lock().map_err(|_| "State lock failed")?;
    let vault = guard.as_ref().ok_or("No vault open")?.canonicalize().map_err(|e| e.to_string())?;
    let target = safe_path(&vault, &path)?;
    #[cfg(target_os = "windows")]
    let result = std::process::Command::new("explorer.exe")
        .arg(format!("/select,{}", target.to_string_lossy()))
        .spawn();
    #[cfg(target_os = "macos")]
    let result = std::process::Command::new("open").arg("-R").arg(&target).spawn();
    #[cfg(all(unix, not(target_os = "macos")))]
    let result = std::process::Command::new("xdg-open")
        .arg(target.parent().unwrap_or(&target))
        .spawn();
    result.map(|_| ()).map_err(|e| e.to_string())
}

fn external_path(path: &str) -> Result<PathBuf, String> {
    let path = PathBuf::from(path);
    let canonical = path.canonicalize().map_err(|_| "File does not exist".to_string())?;
    if !canonical.is_file() {
        return Err("Not a file".into());
    }
    let ext = canonical.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
    if ext != "md" && ext != "markdown" {
        return Err("Only Markdown files can be opened".into());
    }
    Ok(canonical)
}

fn read_external(path: &Path) -> Result<ExternalNote, String> {
    let metadata = fs::metadata(path).map_err(|e| e.to_string())?;
    if metadata.len() > 5 * 1024 * 1024 {
        return Err("Markdown file is too large (max 5 MB)".into());
    }
    let content = fs::read_to_string(path).map_err(|e| e.to_string())?;
    let content = content.strip_prefix('\u{feff}').unwrap_or(&content).to_string();
    let (tags, body) = parse_frontmatter(&content);
    let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("Untitled");
    let title = first_heading(&body, stem);
    let modified = metadata
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0);
    Ok(ExternalNote {
        path: path.to_string_lossy().replace('\\', "/"),
        title,
        tags,
        modified,
        content,
    })
}

#[tauri::command]
fn read_external_note(path: String) -> Result<ExternalNote, String> {
    let path = external_path(&path)?;
    read_external(&path)
}

#[tauri::command]
fn save_external_note(path: String, content: String) -> Result<ExternalNote, String> {
    let path = external_path(&path)?;
    fs::write(&path, content.as_bytes()).map_err(|e| e.to_string())?;
    read_external(&path)
}

#[tauri::command]
fn take_startup_file(state: State<'_, AppState>) -> Option<String> {
    let mut slot = state.startup_file.lock().ok()?;
    slot.take().map(|path| path.to_string_lossy().replace('\\', "/"))
}

fn reg_add(key: &str, name: Option<&str>, data: &str, kind: Option<&str>) -> Result<(), String> {
    let mut command = std::process::Command::new("reg.exe");
    command.args(["add", key]);
    if let Some(name) = name {
        command.args(["/v", name]);
    } else {
        command.arg("/ve");
    }
    command.args(["/d", data, "/f"]);
    if let Some(kind) = kind {
        command.args(["/t", kind]);
    }
    let output = command.output().map_err(|e| e.to_string())?;
    if output.status.success() {
        Ok(())
    } else {
        Err(String::from_utf8_lossy(&output.stderr).trim().to_string())
    }
}

fn reg_delete(key: &str) -> Result<(), String> {
    let output = std::process::Command::new("reg.exe")
        .args(["delete", key, "/f"])
        .output()
        .map_err(|e| e.to_string())?;
    if output.status.success() {
        Ok(())
    } else {
        Err(String::from_utf8_lossy(&output.stderr).trim().to_string())
    }
}

#[tauri::command]
fn register_file_associations() -> Result<String, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let exe_text = exe.to_string_lossy().to_string();
    let command = format!("\"{exe_text}\" \"%1\"");
    let classes = "HKCU\\Software\\Classes";
    let prog = format!("{classes}\\MDStudio.md");
    let app = format!("{classes}\\Applications\\MD Studio.exe");

    reg_add(&format!("{classes}\\.md\\OpenWithProgids"), Some("MDStudio.md"), "", Some("REG_NONE"))?;
    reg_add(&format!("{classes}\\.markdown\\OpenWithProgids"), Some("MDStudio.md"), "", Some("REG_NONE"))?;
    reg_add(&prog, None, "Markdown Document", None)?;
    reg_add(&format!("{prog}\\DefaultIcon"), None, &format!("\"{exe_text}\",0"), None)?;
    reg_add(&format!("{prog}\\shell\\open\\command"), None, &command, None)?;
    reg_add(&app, None, "MD Studio", None)?;
    reg_add(&format!("{app}\\FriendlyAppName"), None, "MD Studio", None)?;
    reg_add(&format!("{app}\\shell\\open\\command"), None, &command, None)?;
    reg_add(&format!("{app}\\SupportedTypes"), None, "", None)?;
    reg_add(&format!("{app}\\SupportedTypes"), Some(".md"), "", None)?;
    reg_add(&format!("{app}\\SupportedTypes"), Some(".markdown"), "", None)?;

    for ext in [".md", ".markdown"] {
        let menu = format!("{classes}\\SystemFileAssociations\\{ext}\\shell\\Open with MD Studio");
        reg_add(&menu, None, "Open with MD Studio", None)?;
        reg_add(&format!("{menu}\\command"), None, &command, None)?;
    }
    Ok(exe_text)
}

#[tauri::command]
fn unregister_file_associations() -> Result<(), String> {
    let classes = "HKCU\\Software\\Classes";
    let _ = reg_delete(&format!("{classes}\\MDStudio.md"));
    let _ = reg_delete(&format!("{classes}\\Applications\\MD Studio.exe"));
    for ext in [".md", ".markdown"] {
        let _ = reg_delete(&format!("{classes}\\SystemFileAssociations\\{ext}\\shell\\Open with MD Studio"));
        let _ = std::process::Command::new("reg.exe")
            .args(["delete", &format!("{classes}\\{ext}\\OpenWithProgids"), "/v", "MDStudio.md", "/f"])
            .output();
    }
    Ok(())
}

#[tauri::command]
fn open_external(url: String) -> Result<(), String> {
    let url = url.trim();
    if !(url.starts_with("http://") || url.starts_with("https://")) {
        return Err("Only http(s) links can be opened".into());
    }
    if url.chars().any(|c| c == '\n' || c == '\r' || c == '\0') {
        return Err("Invalid URL".into());
    }
    #[cfg(target_os = "windows")]
    let result = std::process::Command::new("rundll32.exe")
        .arg("url.dll,FileProtocolHandler")
        .arg(url)
        .spawn();
    #[cfg(target_os = "macos")]
    let result = std::process::Command::new("open").arg(url).spawn();
    #[cfg(all(unix, not(target_os = "macos")))]
    let result = std::process::Command::new("xdg-open").arg(url).spawn();
    result.map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
fn save_note(state: State<'_, AppState>, path: String, content: String) -> Result<NoteMeta, String> {
    let guard = state.vault.lock().map_err(|_| "State lock failed")?;
    let vault = guard.as_ref().ok_or("No vault open")?.canonicalize().map_err(|e| e.to_string())?;
    let target = safe_target(&vault, &path)?;
    let _ = backup_current(&vault, &target);
    fs::write(&target, content.as_bytes()).map_err(|e| e.to_string())?;
    Ok(note_meta(&vault, &target, &content))
}

#[tauri::command]
fn list_backups(state: State<'_, AppState>, path: String) -> Result<Vec<BackupMeta>, String> {
    let guard = state.vault.lock().map_err(|_| "State lock failed")?;
    let vault = guard.as_ref().ok_or("No vault open")?.canonicalize().map_err(|e| e.to_string())?;
    let target = safe_path(&vault, &path)?;
    let dir = backup_dir(&vault, &target)?;
    let Ok(entries) = fs::read_dir(&dir) else { return Ok(Vec::new()); };
    let mut backups: Vec<BackupMeta> = entries
        .flatten()
        .filter(|e| e.file_type().map(|t| t.is_file()).unwrap_or(false))
        .filter_map(|e| {
            let file_name = e.file_name().to_string_lossy().to_string();
            if !file_name.starts_with("backup-") || !file_name.ends_with(".md") {
                return None;
            }
            let meta = e.metadata().ok()?;
            let modified = meta.modified().ok()?.duration_since(UNIX_EPOCH).ok()?.as_secs();
            Some(BackupMeta { id: file_name, modified, size: meta.len() })
        })
        .collect();
    backups.sort_by(|a, b| b.modified.cmp(&a.modified).then_with(|| b.id.cmp(&a.id)));
    backups.truncate(10);
    Ok(backups)
}

#[tauri::command]
fn restore_backup(state: State<'_, AppState>, path: String, id: String) -> Result<NoteMeta, String> {
    if id.contains('/') || id.contains('\\') || !id.starts_with("backup-") || !id.ends_with(".md") {
        return Err("Invalid backup id".into());
    }
    let guard = state.vault.lock().map_err(|_| "State lock failed")?;
    let vault = guard.as_ref().ok_or("No vault open")?.canonicalize().map_err(|e| e.to_string())?;
    let target = safe_path(&vault, &path)?;
    let source = backup_dir(&vault, &target)?.join(&id);
    let content = fs::read_to_string(&source).map_err(|e| e.to_string())?;
    let _ = backup_current(&vault, &target);
    fs::write(&target, content.as_bytes()).map_err(|e| e.to_string())?;
    Ok(note_meta(&vault, &target, &content))
}

#[tauri::command]
fn create_note(state: State<'_, AppState>, folder: String, title: String) -> Result<NoteMeta, String> {
    let guard = state.vault.lock().map_err(|_| "State lock failed")?;
    let vault = guard.as_ref().ok_or("No vault open")?.canonicalize().map_err(|e| e.to_string())?;
    let folder = folder.trim_matches('/').to_string();
    let mut slug = String::new();
    for ch in title.to_lowercase().chars() {
        if ch.is_alphanumeric() {
            slug.push(ch);
        } else if ch.is_whitespace() || ch == '-' || ch == '_' {
            if !slug.ends_with('-') {
                slug.push('-');
            }
        }
    }
    let slug = slug.trim_matches('-');
    let slug = if slug.is_empty() { "untitled" } else { slug };
    let mut rel = if folder.is_empty() {
        format!("{slug}.md")
    } else {
        format!("{folder}/{slug}.md")
    };
    let mut n = 2;
    while vault.join(&rel).exists() {
        rel = if folder.is_empty() {
            format!("{slug}-{n}.md")
        } else {
            format!("{folder}/{slug}-{n}.md")
        };
        n += 1;
    }
    let target = safe_target(&vault, &rel)?;
    let content = format!("---\ntitle: {title}\ntags: \ndate: \n---\n\n# {title}\n\n");
    fs::write(&target, content.as_bytes()).map_err(|e| e.to_string())?;
    Ok(note_meta(&vault, &target, &content))
}

#[tauri::command]
fn backlinks(state: State<'_, AppState>, path: String) -> Result<Vec<Backlink>, String> {
    let guard = state.vault.lock().map_err(|_| "State lock failed")?;
    let vault = guard.as_ref().ok_or("No vault open")?.canonicalize().map_err(|e| e.to_string())?;
    let current = safe_path(&vault, &path)?;
    let stem = current
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_lowercase();
    let (_, body) = fs::read_to_string(&current)
        .map(|c| parse_frontmatter(&c))
        .unwrap_or((Vec::new(), String::new()));
    let title = first_heading(&body, &stem).to_lowercase();
    let mut notes = Vec::new();
    walk_notes(&vault, &vault, &mut notes);
    let mut out = Vec::new();
    for note in notes {
        if note.path == path {
            continue;
        }
        let Ok(p) = safe_path(&vault, &note.path) else { continue };
        let Ok(text) = fs::read_to_string(p) else { continue };
        let lower = text.to_lowercase();
        let hit = if !stem.is_empty() && lower.contains(&format!("[[{stem}]]")) {
            true
        } else {
            !title.is_empty() && lower.contains(&format!("[[{title}]]"))
        };
        if hit {
            out.push(Backlink {
                path: note.path,
                title: note.title,
                excerpt: note.excerpt,
            });
        }
    }
    Ok(out)
}

#[tauri::command]
fn save_asset(state: State<'_, AppState>, name: String, data: String) -> Result<String, String> {
    let guard = state.vault.lock().map_err(|_| "State lock failed")?;
    let vault = guard.as_ref().ok_or("No vault open")?.canonicalize().map_err(|e| e.to_string())?;
    let raw = name.rsplit(['/', '\\']).next().unwrap_or("image.png");
    let ext = Path::new(raw)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("png")
        .to_ascii_lowercase();
    if !["png", "jpg", "jpeg", "gif", "webp", "svg"].contains(&ext.as_str()) {
        return Err("Unsupported image type".into());
    }
    let stem = Path::new(raw)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("image")
        .chars()
        .map(|c| if c.is_alphanumeric() || c == '-' || c == '_' { c } else { '-' })
        .collect::<String>();
    let stem = if stem.trim().is_empty() { "image".to_string() } else { stem };
    let encoded = data.rsplit(',').next().unwrap_or(&data);
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(encoded)
        .map_err(|_| "Invalid image data")?;
    if bytes.len() > 25 * 1024 * 1024 {
        return Err("Image is larger than 25 MB".into());
    }
    let assets = vault.join("assets");
    fs::create_dir_all(&assets).map_err(|e| e.to_string())?;
    let mut candidate = assets.join(format!("{stem}.{ext}"));
    let mut index = 2;
    while candidate.exists() {
        candidate = assets.join(format!("{stem}-{index}.{ext}"));
        index += 1;
    }
    fs::write(&candidate, bytes).map_err(|e| e.to_string())?;
    let relative = candidate.strip_prefix(&vault).map_err(|_| "Path escapes the vault")?;
    Ok(to_slash(relative))
}

#[tauri::command]
fn read_asset(state: State<'_, AppState>, path: String) -> Result<String, String> {
    let guard = state.vault.lock().map_err(|_| "State lock failed")?;
    let vault = guard.as_ref().ok_or("No vault open")?.canonicalize().map_err(|e| e.to_string())?;
    let p = safe_path(&vault, &path)?;
    let bytes = fs::read(&p).map_err(|e| e.to_string())?;
    let mime = match p.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase().as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        _ => "application/octet-stream",
    };
    let encoded = base64::engine::general_purpose::STANDARD.encode(bytes);
    Ok(format!("data:{mime};base64,{encoded}"))
}

#[tauri::command]
fn set_window_theme(window: tauri::WebviewWindow, theme: String) -> Result<(), String> {
    let dark = theme == "night";
    let tauri_theme = if dark { tauri::Theme::Dark } else { tauri::Theme::Light };
    let _ = window.set_theme(Some(tauri_theme));

    #[cfg(windows)]
    {
        use std::ffi::c_void;
        use windows::Win32::Graphics::Dwm::{
            DwmSetWindowAttribute, DWMWA_BORDER_COLOR, DWMWA_CAPTION_COLOR, DWMWA_TEXT_COLOR,
            DWMWA_USE_IMMERSIVE_DARK_MODE,
        };
        let (caption, text, border) = match theme.as_str() {
            "night" => (0x00171A1Cu32, 0x00E2EDF3u32, 0x0039342Cu32),
            "sepia" => (0x00CCE3F1u32, 0x001D2A35u32, 0x00B19DC5u32),
            _ => (0x00EAF3F7u32, 0x00191C1Eu32, 0x00BEC6C9u32),
        };
        let hwnd = window.hwnd().map_err(|e| e.to_string())?;
        let immersive: u32 = if dark { 1 } else { 0 };
        unsafe {
            let _ = DwmSetWindowAttribute(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, &immersive as *const _ as *const c_void, 4);
            let _ = DwmSetWindowAttribute(hwnd, DWMWA_CAPTION_COLOR, &caption as *const _ as *const c_void, 4);
            let _ = DwmSetWindowAttribute(hwnd, DWMWA_TEXT_COLOR, &text as *const _ as *const c_void, 4);
            let _ = DwmSetWindowAttribute(hwnd, DWMWA_BORDER_COLOR, &border as *const _ as *const c_void, 4);
        }
    }
    Ok(())
}

fn main() {
    let startup_file = std::env::args().skip(1).find_map(|arg| {
        let path = PathBuf::from(arg);
        let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
        (path.is_file() && (ext == "md" || ext == "markdown")).then_some(path)
    });
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            let path = argv.iter().skip(1).find(|arg| {
                let value = Path::new(arg);
                value
                    .extension()
                    .and_then(|e| e.to_str())
                    .map(|e| e.eq_ignore_ascii_case("md") || e.eq_ignore_ascii_case("markdown"))
                    .unwrap_or(false)
            });
            if let Some(path) = path {
                let _ = app.emit("open-external-file", path.clone());
            }
        }))
        .manage(AppState { vault: Mutex::new(None), startup_file: Mutex::new(startup_file) })
        .invoke_handler(tauri::generate_handler![
            bootstrap,
            set_window_theme,
            pick_vault,
            open_vault,
            get_vault,
            search_notes,
            create_folder,
            rename_folder,
            delete_folder,
            delete_note,
            move_note,
            read_note,
            save_note,
            create_note,
            backlinks,
            read_asset,
            save_asset,
            list_backups,
            restore_backup,
            open_external,
            app_info,
            open_vault_folder,
            reveal_note,
            read_external_note,
            save_external_note,
            take_startup_file,
            register_file_associations,
            unregister_file_associations
        ])
        .run(tauri::generate_context!())
        .expect("error while running MD Studio");
}
