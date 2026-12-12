# MD Studio Android Preview

This is a **phone experience build** of the current MD Studio web UI, packaged as a lightweight Android WebView APK.

It is intentionally a preview, not the final native Android port:

- It bundles the same `app/ui` assets as the desktop app.
- It uses the app's built-in browser mock vault, so you can try:
  - Rendered reading
  - Source editing
  - Mdedit
  - Markmap / Mermaid / Graphviz
  - Search, outline, themes, settings
- It does **not** yet access the Android filesystem, register as a Markdown handler, or connect to the desktop vault/share service.
- Cloud share creation requires a configured share endpoint; the preview starts with the sample vault.

## APK

The built artifact is:

```text
dist/MD-Studio-Android-Preview-0.4.7-release.apk
```

Install it on Android 6.0+ (API 23+). The release-signed APK is signed with a local release key. Android will still ask you to allow installs from the file manager/browser you use.

## HarmonyOS / Huawei note

HarmonyOS NEXT devices (for example recent Huawei flagships) do **not** run Android APKs at all. If the phone reports that this type of app is unsupported, use the browser preview instead:

- Web preview: https://so2bin.github.io/mdstudio/
- The APK remains useful on HarmonyOS/EMUI versions that still support Android packages, after enabling installation from unknown sources / disabling Pure Mode.

## Web preview storage

The browser preview now saves locally per browser/device:

- Markdown text and note metadata: `localStorage` key `mdstudio.preview.state.v1`
- Pasted/dropped images: IndexedDB database `mdstudio-preview-assets`, store `assets`
- Nothing is sent to a server by the editor.
- Clearing site data / browser storage deletes these edits.
- This is local-only preview storage, not the desktop vault and not cloud sync.

## Mobile layout

`mobile.css` adapts the desktop workspace:

- no desktop titlebar/window controls
- compact top bar
- library becomes a slide-in drawer
- reading view, Mdedit, and split mode stack vertically
- narrower paper margins
- mobile modals/settings/search
- safe-area padding for notched phones

`mobile.js` adds the drawer backdrop and closes the drawer after selecting a note.

## Build

Build tools are not committed. The APK was produced manually with:

- JDK 17
- Android SDK Platform 35 (`android.jar`)
- Android Build Tools 35 (`aapt2`, `d8`, `zipalign`, `apksigner`)
- Android assets copied from `../app/ui` plus `mobile.css` / `mobile.js`

The APK uses `com.mdstudio.preview` and version `0.4.7-android-preview`.

## Limitations / next step

The next Android milestone should be a real Tauri Android build (or a WebView bridge) with:

- SAF document picker / file access
- Markdown intent filters
- local vault persistence
- share-service upload
- Android share sheet

This preview is for evaluating the visual and interaction direction on a real phone.
