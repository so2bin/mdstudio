# Mdedit：渲染模式原地编辑的研究方案

> 状态：研究完成，暂未在 v0.1.6 启用。
>
> 目标不是再做一个 Markdown 源码编辑器，而是在 Rendered 视图里直接点击段落、标题、列表进行编辑，同时保持现有本地 Markdown 文件为唯一真相源。

## 1. 现有约束

- 前端无 bundler，使用原生 ES5/ES2017 脚本，库以 UMD/IIFE 形式放在 `app/ui/vendor/`。
- Rendered 视图由 `marked` 生成 HTML，经 `DOMPurify` 清洗，再挂 Mermaid / Viz.js 图。
- 源码视图使用 CodeMirror 5，文档保存由 Rust `save_note` 完成。
- 文档是普通 `.md` 文件，必须能被外部编辑器、Git、S3/OSS 同步直接读取。
- 不能为了 WYSIWYG 引入私有 JSON 作为主存储，否则会破坏 local-first 和可移植性。

## 2. 候选方案

### A. contenteditable 逐块编辑 + HTML→Markdown

做法：给 `.rendered` 下每个块加 `contenteditable`，失焦时用 Turndown 把该块 HTML 转回 Markdown，替换源码中对应区间。

优点：

- 不需要新框架，能最快做出“点段落就能改”的演示。
- 对纯段落、标题、粗体/斜体/链接足够。

问题：

- 块与源码区间的稳定映射很难；列表、表格、嵌套引用、代码块一改就错位。
- 浏览器会生成任意 HTML，Turndown 往返可能丢失标记、改变空行、破坏 frontmatter。
- 撤销/重做、IME（中文输入）、跨块选择、粘贴清洗都要自己处理。
- 容易出现“看起来保存了，源码却变了形”的数据风险。

结论：只适合原型，不适合作为正式模式。

### B. ProseMirror / TipTap + Markdown schema

做法：用 ProseMirror 文档模型作为编辑时状态，自定义 Markdown serializer/parser；渲染模式替换为 ProseMirror 编辑器。

优点：

- 撤销、选区、IME、粘贴、协作扩展成熟。
- 节点视图可以嵌入代码块、Mermaid、Graphviz。
- 可通过 remark/mdast 做 Markdown 往返。

问题：

- 需要 bundler（Vite/esbuild）才能舒适地使用 ESM 依赖；要改当前“无构建”结构。
- 需要自己定义 Markdown schema 与 serializer，表格、嵌套列表、HTML 片段都要覆盖。
- 初次加载体积明显增加。

结论：工程上正确，但改造量最大。

### C. Milkdown（ProseMirror + remark）

做法：Milkdown 以 Markdown 为原生输入输出，底层是 ProseMirror + remark；使用 Crepe 或自定义插件。

优点：

- Markdown 往返是核心能力，不需要自己写完整 parser/serializer。
- 有现成的列表、表格、代码块、协作、历史记录插件。
- 相比裸 ProseMirror，集成成本低。

问题：

- 仍是 ESM 依赖，需要打包；不能继续纯 `<script>` 加载。
- 代码块、Mermaid、Graphviz 需要自定义 node view 或锁定为只读块。
- 主题需要重做一套排版 token，确保与 Paper/Sepia/Night 一致。

结论：**推荐作为正式实现的基础**。

### D. CodeMirror 6 Live Preview

做法：保留源码编辑器，用装饰器把 Markdown 标记隐藏，做成“类 Obsidian 即时预览”。

优点：

- 不需要第二套文档模型；源码始终是唯一状态。
- 光标、撤销、保存逻辑不需要重写。
- 可以逐步增强，风险最低。

问题：

- 不是用户所说的“渲染模式原地编辑”，本质仍是源码编辑。
- 复杂块（表格、图、图片）需要大量 widget/decoration 工作。

结论：适合作为过渡方案，但不作为最终 Mdedit。

## 3. 推荐架构

**Milkdown/ProseMirror 编辑内核 + 现有 Markdown 文件 + 现有 Rust 保存命令。**

```
.md file
  │  read_note
  ▼
Markdown text ── remark parse ──► ProseMirror doc
  │                                  │
  │                                  ├─ paragraph / heading / list / quote
  │                                  ├─ code_block (只读源码 + 语言选择)
  │                                  ├─ mermaid / dot node view (复用现有渲染器)
  │                                  └─ image node (复用 resolveImages)
  │
  └──────── save_note ◄── remark serialize ◄── editor doc
```

关键决策：

1. **Markdown 是唯一持久化格式**，不引入 `.json` 文档。
2. **Rendered 与 Mdedit 共用同一套块渲染器**；Mermaid/DOT 在 Mdedit 中默认只读，双击可打开全屏图查看器。
3. **源码模式仍保留**，作为逃生舱和精确编辑入口。
4. 切换模式时先保存，再重建编辑器，避免双状态冲突。
5. 所有粘贴内容经过 DOMPurify/ProseMirror schema 清洗。
6. 自动保存继续走 700ms debounce + `save_note`，失败时阻止模式切换和笔记切换（复用现有 `ensureSaved`）。

## 4. 分阶段落地

### Phase 0：技术验证（0.5–1 天）

- 建一个独立 `mdedit-proto/` Vite 页面，加载 Milkdown Crepe。
- 用 quiet-web.md 做 Markdown→编辑→Markdown 往返，检查 frontmatter、中文、列表、表格、代码块。
- 验证 WebView2 下 IME 和撤销。

### Phase 1：只读块 + 点击编辑（MVP）

- 在 Rendered 视图中，段落/标题/列表项点击后变为局部编辑框；代码块、图、表格先只读。
- 保存时只替换对应源码区间。
- 优点：不引入新依赖，能快速验证交互；缺点：仍是方案 A 的风险，只作为实验开关。

### Phase 2：正式 Milkdown 模式

- 增加 `Mdedit` 视图按钮，位置在 Source / Rendered / Split 之后。
- 打包产物 `mdedit.js` 按需加载（`import()`），不拖慢当前首屏。
- 自定义 Mermaid/DOT/代码块 node view；复用 `decorateDiagrams` 的渲染逻辑。
- 字体、字号、宽度、主题继续走现有 CSS 变量。

### Phase 3：体验收口

- 斜杠菜单（标题、列表、引用、代码、图）。
- 拖拽图片、粘贴图片到 `assets/`。
- 目录/大纲与光标同步。
- 无障碍：Tab 进入块、Escape 退出块、屏幕阅读器标签。
- 端到端测试：Markdown 往返、保存失败、模式切换、中文输入、长文档。

## 5. 风险与验收

| 风险 | 处理 |
| --- | --- |
| Markdown 往返丢格式 | 建立 fixture 集，逐项对比 parse→serialize 结果；frontmatter 原样保留 |
| 保存失败丢内容 | 复用 `ensureSaved`，失败禁止切换；保留 dirty 状态 |
| 图表块被误编辑 | Mermaid/DOT 默认只读 node view，源码编辑走 Source |
| 首屏变慢 | Mdedit 代码按需加载，Rendered 不加载编辑器内核 |
| 主题不一致 | 复用 Paper/Sepia/Night token 与阅读字体变量 |

验收标准：

- 打开、编辑、保存一篇含中文、列表、表格、代码块、Mermaid、图片的笔记，源文件在外部编辑器中仍然完全可读。
- 编辑过程中不出现源码与渲染双状态互相覆盖。
- 中文输入法组合输入不丢字、不跳光标。
- 保存失败时内容仍留在编辑器内，并明确提示。

## 6. 本版结论

v0.1.6 先交付不依赖新框架的高价值能力：图表全屏/缩放/拖动、侧栏折叠、引用底色、设置入口、目录右键菜单。Mdedit 采用 **Milkdown/ProseMirror 方案**，先完成 Phase 0 技术验证后再替换 Rendered 视图，避免用 contenteditable 半成品破坏 Markdown 文件。
