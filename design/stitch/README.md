# MD Studio — Stitch 设计稿 v0.1

- **Stitch 项目**：https://stitch.google.com/projects/10257465379827850609?pli=1
- **生成日期**：2026-12-06
- **设计方向**：Warm paper / Ink / Teal-olive / Amber；Cormorant + Lato + Red Hat Mono；无紫色渐变、无 glassmorphism。

## 画面

| # | 文件 | 内容 |
|---|---|---|
| 01 | `desktop-library.png` | Desktop · Library + WYSIWYG Editor（1440×1024） |
| 02 | `desktop-split.png` | Desktop · Source + Preview Split（1440×1024） |
| 03 | `android-library-clean.png` | Android · Library（390×844） |
| 04 | `android-editor-clean.png` | Android · Editor（390×844） |
| 05 | `design-system.png` / `design-system-cropped.png` | Design system tokens + components |
| — | `overview.png` | 汇总设计板（1600×1420） |

## 可编辑源

Stitch 导出的自包含 HTML 在 `stitch_md_studio_markdown_editor/`：

- `desktop_library_wysiwyg_editor/code.html`
- `desktop_source_preview_split/code.html`
- `android_library/code.html`
- `android_editor/code.html`
- `md_studio_design_system_frame/code.html`
- `md_studio_design_system.md`（设计系统 token / typography / spacing / motion）

> 导出的 HTML 依赖 Tailwind CDN 和 Google Fonts；离线打开时需联网加载样式与字体。

## 设计系统摘要

- Paper `#F7F3EA`，Ink `#1E1C19`，Teal-Olive `#2F6F62`，Amber `#C98B3A`
- Cormorant：标题与长文阅读
- Lato：UI、导航、元数据
- Red Hat Mono：Markdown 源码、代码块、图表源码
- 1px hairline rules、4/8px spacing rhythm、4–8px radii、无大圆角卡片
- Sync 状态文案：Saved locally / Synced to S3 / Offline · Saved

## 下一步可迭代

1. 增加 S3 同步冲突弹窗（桌面 + Android）。
2. 增加“源码模式”在桌面三栏中的完整状态（当前已有 split）。
3. 增加设置页：S3/OSS 连接、密钥、同步策略。
4. 把 Stitch 设计 token 映射到 `DESIGN.md` 的组件规范。
5. 基于 HTML 导出做 React + Tailwind 的实现（先做桌面 workspace）。

## 备注

- 设计稿中的照片为 Stitch 生成的示意图片，正式产品需替换为有版权的素材或用户自己的图片。
- 当前版本只覆盖 Android（v1 移动端范围），iOS/鸿蒙暂缓。
