# MD Studio 设计文档

> 双端 Markdown 阅读与编辑器 · 方案调研与系统设计  
> 版本：v0.1（2026-12-06） · 状态：待评审  
> 工作名：MD Studio（正式名称待定）

**阅读路径**：决策看 §0 与 §15；技术方案看 §2–§7；交付计划看 §13。

> **2026-12-06 范围变更**：v1 移动端**只做 Android**；iOS 与 HarmonyOS 暂缓。下文所有 iOS 设计保留为未来参考，不纳入当前交付、CI 与排期。  
> 注意：**HarmonyOS NEXT（5/6）不运行 Android APK**；Android-only 不代表支持鸿蒙。详见 [HARMONYOS.md](HARMONYOS.md)。

---

## 0. 结论摘要

### 0.1 一页结论

**可以做，但必须先接受一个产品约束：Tauri 2 在手机端不能像桌面端一样“打开任意文件夹并持续读写”。**

官方 `fs` 插件在 Android/iOS 默认只能访问应用沙箱，`dialog` 插件在移动端没有文件夹选择器；Android SAF、iOS security-scoped bookmark 都需要自写 Kotlin/Swift 插件。因此本方案把移动端定义为：

> **应用内资料库（sandbox vault）+ 单文件导入/导出 + 系统“用其他应用打开”/分享入口。**

桌面端仍然是完整的“本地文件夹 + 实时文件监听”。如果“手机也必须直接编辑某个外部文件夹”是硬需求，需要追加一个原生 SAF/bookmark 插件，周期与风险都会上升（见 §9.2、§15）。

**iOS 与 HarmonyOS 暂缓**：v1 移动端只做 Android；iOS 保留设计作为未来参考，鸿蒙只保留调研（Tauri OHOS 分支停更/无 ETA，且 HarmonyOS NEXT 不运行 Android APK）。详见 [HARMONYOS.md](HARMONYOS.md)。

### 0.2 关键决策

| # | 决策 | 选择 | 理由 |
|---|---|---|---|
| D1 | 跨端框架 | **Tauri 2.13**，桌面 + **Android** 单代码库 | v1 移动端仅 Android；iOS 暂缓。复用 Web 编辑器与 Rust I/O/网络层 |
| D2 | 移动端文件模型 | **沙箱资料库 + 导入/导出**；外部目录作为 P2 | 官方能力边界；避免把桌面假设带进移动端 |
| D3 | 编辑模型 | **Markdown 是唯一真源**；CodeMirror 6 源码模式 + Milkdown 渲染编辑；模式切换，不做双编辑器实时同步 | 避免两套文档模型/撤销栈互相打架；未知语法可回退源码 |
| D4 | 图表渲染 | **Mermaid 12 主线程队列 + Graphviz WASM Worker** | Mermaid 依赖 DOM，不能直接进普通 Worker；Graphviz 是纯 WASM，适合 Worker |
| D5 | 本地存储 | 桌面 **plain `.md` 文件夹 + 文件监听**；移动 **应用私有 vault**；SQLite 只做索引 | 本地文件可被其他工具直接使用；索引可重建 |
| D6 | 网络存储 | **OpenDAL 0.59** 统一 S3 / 阿里云 OSS；OSS 走原生 service，不依赖 S3 兼容层 | 一套 trait 覆盖多后端；OSS 的 S3 兼容有条件写/寻址差异 |
| D7 | 同步 | **不可变 revision + 每设备 manifest 分片 + HLC**；不依赖 OSS 条件写 | OSS 没有可靠的 If-Match CAS；分片是单写者，天然避免单 manifest 丢更新 |
| D8 | 密钥 | **Stronghold + 系统钥匙串**；AK/SK 永不下发到 WebView | 前端 XSS 不应能直接偷云凭证 |
| D9 | 分发 | 桌面三平台安装包；**Android APK/AAB**；iOS 暂缓 | v1 不做 iOS 签名/审核；移动端不做 OTA 自更新 |
| D10 | 鸿蒙支持 | **暂缓，不纳入 v1** | HarmonyOS NEXT 不运行 Android APK；Tauri OHOS 分支停更/无 ETA；保留 [HARMONYOS.md](HARMONYOS.md) 作为未来方案 |

### 0.3 平台基线（重要）

Tauri 本身支持更低的系统版本，但**本项目的 JS 渲染栈把基线抬高了**：

- **Mermaid 12.4.1 的官方 bundle 目标为 ES2024，官方要求 Safari 17.4+ / Chromium 121+**（[Mermaid Usage](https://mermaid.js.org/config/usage.html)）。因此建议产品基线：
  - **Android 10+，且 Android System WebView ≥ 121**（v1 唯一移动端）
  - **iOS 17.4+**（暂缓，未来参考）
  - **HarmonyOS 6.0+（API 20+，ArkWeb M132）**（暂缓，未来参考；5.x M114 不支持 Mermaid 12）
- 低于基线时：应用仍可打开，但图表降级为源码块，并提示升级系统 WebView；不要让整个编辑器白屏。
- 若未来支持 iOS 15/16 或 HarmonyOS 5：把 Mermaid 固定到 11.x（ES2020 时代）并做降级测试，或改为服务端/预渲染图表。

### 0.4 推荐落地顺序

1. **Phase 0（2–3 周）**：Tauri 2.13 桌面 + Android 空壳 + Milkdown/CM6 中文 IME + Mermaid/Graphviz 真机 + OpenDAL 连 MinIO/OSS。达不到门槛就调整移动端编辑深度。
2. **Phase 1（4–5 周）**：桌面 MVP：本地 vault、源码/渲染编辑、图表、搜索、HTML 导出。
3. **Phase 2（3–4 周）**：S3/OSS 连接、密钥、同步、冲突处理、离线队列。
4. **Phase 3（3–4 周）**：Android 响应式、沙箱资料库、导入/导出、文件关联、分享、生命周期。
5. **Phase 4（2–3 周）**：安全加固、打包签名、CI、Beta。
6. **Phase H（暂缓）**：iOS 与 HarmonyOS 不进 v1；保留设计/调研作为未来参考。

---

## 1. 背景与目标

### 1.1 产品定位

**本地优先、跨设备、可离线的 Markdown 阅读器与编辑器。**

- 桌面：面向需要长时间写作、整理文件夹、使用 Git/本地工具的用户。
- 手机：面向“随时读、快速改、收集素材、把文件发给别人”的场景，不追求与桌面 100% 功能对等。
- 数据归属：默认只存本地；用户可绑定自己的 S3/OSS，不经过厂商中转服务器。
- 图表：文档内的 Mermaid / Graphviz(DOT) 在客户端离线渲染，可导出。

### 1.2 核心用户故事

1. 我在电脑上有一个 `notes/` 文件夹，直接选它作为 vault，所有 `.md` 保持原样，VS Code/Git 仍可使用。
2. 我在手机上从微信/文件管理器用“其他应用打开”一个 `.md`，读一遍、改两行，自动保存；回到电脑继续编辑。
3. 我把 vault 绑定到自己的 S3/OSS；换电脑或手机后，输入同一组配置即可拉取，不需要注册账号。
4. 我在文档里写 ` ```mermaid ` 或 ` ```dot `，不联网也能看到图；图错了就在旁边改源码。
5. 两台设备离线各改同一篇，重新联网后应用不会静默覆盖，而是给出冲突副本/合并选择。

**需求映射**

| 用户要求 | 设计落点 |
|---|---|
| 手机 + PC 同时使用 | Tauri 2.13 单代码库；桌面三平台 + **Android**（v1）；iOS 暂缓（§2.1、§3、§9） |
| Markdown 源码编辑 | CodeMirror 6（§5.3） |
| Markdown 渲染在线编辑 | Milkdown / ProseMirror（§5.4–§5.5） |
| dot / graphviz / mermaid 在线渲染 | Mermaid 主线程 + Graphviz WASM Worker（§6） |
| 本地存储 | 桌面 plain `.md` 文件夹；移动沙箱 vault；SQLite 索引（§7.1） |
| S3 / 阿里云 OSS 存储桶 | OpenDAL 统一抽象；原生 OSS service（§7.2） |
| 双端同步/不丢数据 | 不可变 revision + 设备分片 + HLC + 冲突副本（§7.4） |
| 鸿蒙支持（新增） | **暂缓**；仅保留调研（[HARMONYOS.md](HARMONYOS.md)） |
| 可安装、可发布 | 桌面安装包、Android APK/AAB（v1）；iOS 暂缓（§12） |

### 1.3 目标（Goals）

| 编号 | 目标 | 可验收信号 |
|---|---|---|
| G1 | 双端可用、离线优先 | 无网络可打开/编辑/保存；冷启动桌面 < 2s、手机 < 3s |
| G2 | 源码 + 渲染编辑 | 同一文档可在两种模式间切换；常见 GFM 语法往返不丢 |
| G3 | 三类图表 | `mermaid`、`dot`、`graphviz` 围栏块可渲染、可编辑、可缓存、可降级 |
| G4 | 三种存储 | 本地文件夹、S3 兼容、阿里云 OSS；连接测试与错误提示清晰 |
| G5 | 不丢数据 | 原子写、崩溃恢复、冲突副本、删除 tombstone |
| G6 | 安全 | Markdown/SVG 注入被拦截；AK/SK 不出 Rust 层；CSP 收紧 |

### 1.4 非目标（Non-goals，v1 明确不做）

- 实时多人协作、评论、CRDT 协同编辑。
- 账号体系、厂商云同步、Web 端在线编辑器。
- 移动端任意外部文件夹的持续读写（P2 可选，需原生插件）。
- 插件市场、主题市场、任意 HTML/JS 小工具执行。
- DOCX/PDF 的反向编辑；PDF 仅导出。
- 全量 Obsidian 插件兼容、双链图谱可视化。
- 服务端渲染图表；图表全部在客户端完成。

### 1.5 成功指标

| 指标 | 目标 |
|---|---|
| 编辑崩溃/数据丢失 | 0（以 1 万次随机编辑 + 断电模拟测试） |
| 100KB 文档打开 | 桌面 < 300ms，手机 < 800ms |
| 1MB 文档打开 | 桌面 < 1.5s（源码模式），手机 < 3s |
| 输入延迟 | P95 < 50ms（正常文档），不出现整页重排 |
| 图表渲染 | 常见图 < 1s（桌面）/ < 2s（手机）；超时 5s 降级 |
| 同步冲突 | 100% 产生可见冲突副本，不静默覆盖 |
| 安全 | XSS/SVG 测试集 0 成功；日志 0 明文密钥 |

---

## 2. 调研结论

> 调研时间：2026-12-06。版本以当日 npm/crates.io 为准；官方文档优先。标注【判断】的为工程推断，不是官方承诺。

### 2.1 Tauri 2 双端可行性

**版本事实**

- 最新稳定版 **Tauri 2.13.0**（2026-11-28，[crates.io](https://crates.io/crates/tauri)）。
- 官方插件当前要求 **Rust ≥ 1.94**（例如 [File System 插件](https://tauri.app/plugin/file-system/)），而 Tauri core 的 MSRV 更低；以插件要求为准。
- 移动端从 Tauri 2.0 起是一等目标；文件关联、移动端多窗口、移动端插件开发均有官方文档。

**能力边界**

| 能力 | 桌面 | Android | iOS | 设计影响 |
|---|---|---|---|---|
| 任意本地文件夹 | ✅ 原生 | ❌ 默认沙箱 | ❌ 默认沙箱 | 移动端改为 sandbox vault |
| 文件夹选择器 | ✅ | ❌ 官方 dialog 不支持 | ❌ 官方 dialog 不支持 | 移动端只做文件导入/导出 |
| 文件关联（.md） | ✅ | ✅ intent filter | ✅ CFBundleDocumentTypes | 移动端可“用其他应用打开” |
| 分享入口 | OS 集成 | ✅ ACTION_SEND（需原生/插件） | ⚠️ 需 Share Extension | iOS 分享扩展 P1 |
| 多窗口 | ✅ | ⚠️ Activity Embedding，手机上是返回栈 | ⚠️ UIScene，iPhone 常替换当前 UI | 按单窗口设计 |
| 托盘/全局快捷键 | ✅ | ❌ | ❌ | 平台能力隔离，不渗透业务层 |
| 自动更新 | ✅ | ⚠️ 商店/APK 策略 | ⚠️ App Store 规则 | 桌面 updater；移动走商店 |
| 后台同步 | ✅ | ⚠️ WorkManager 可选 | ⚠️ 系统限制 | 前台同步为主 |

来源：[移动端文件关联](https://tauri.app/learn/mobile-file-associations/)、[File System](https://tauri.app/plugin/file-system/)、[Dialog](https://tauri.app/plugin/dialog/)、[移动端多窗口](https://tauri.app/learn/mobile-multiwindow/)、[Updater](https://tauri.app/plugin/updater/)。iOS 列保留为未来参考，不纳入 v1。

> **HarmonyOS 暂缓，不在 v1 范围。** Tauri mainline 没有 HarmonyOS target，`feat/open-harmony` 分支停在 2.11.5、官方无 ETA。**HarmonyOS NEXT 不能运行 Android APK**；Android-only 不等于支持鸿蒙。未来若做，建议 ArkTS `UIAbility` + ArkWeb，详见 [HARMONYOS.md](HARMONYOS.md)。

**结论**

- 桌面端强推荐：Tauri 的 Rust 后端、文件系统、安装包体积都合适。
- **v1 移动端只做 Android**；iOS 保留设计、暂缓交付。
- Android **可用但必须改产品模型**：手机是“自带资料库的编辑器”，不是“文件管理器替代品”。
- 如果手机端还要“直接打开 `Documents/notes` 并持续同步”，需要：
  - Android：SAF tree URI + `tauri-plugin-android-fs`（社区，31.0.1，活跃）或自研 Kotlin 插件；
  - iOS：UIDocumentPicker + security-scoped bookmark + Swift 插件；
  - 这部分不作为 v1 承诺，放在 P2，并在 Phase 0 做技术验证。

**为什么仍然选 Tauri，而不是替代方案**

| 方案 | 优点 | 不选的原因 |
|---|---|---|
| Electron + React Native | 桌面生态成熟 | 两套 UI/两套进程模型，包体大，维护成本高 |
| Flutter | 单代码库、移动体验好 | Markdown WYSIWYG/ProseMirror 生态弱；桌面文件集成要重写 |
| Capacitor | 移动成熟、Web 复用 | 桌面端弱；仍要两套壳 |
| Tauri 桌面 + PWA 手机 | 零签名、更新即时 | 无文件关联/分享入口，iOS 文件访问更受限，离线缓存不可控 |
| Tauri 桌面 + Tauri 手机 | **一套 Rust + 一套 Web UI** | 移动端文件模型有约束，但可通过产品设计规避 |
| Tauri 主端 + 鸿蒙 ArkTS 壳 | 桌面/Android 复用 Tauri，鸿蒙复用 Web UI | 两套壳，但避免 Tauri OHOS 停更分支；鸿蒙只重写原生薄层（当前暂缓） |

### 2.2 编辑器选型

**源码编辑器：CodeMirror 6**

- 模块化、移动端触摸/IME 表现好、包体远小于 Monaco。
- `@codemirror/lang-markdown` 6.5.3 提供 Markdown Lezer 语法；代码围栏语言可按需加载。
- Monaco 偏桌面/IDE，移动端触摸选择、软键盘、包体都不合适，排除。

**渲染编辑：Milkdown**

- 7.23.1，MIT；核心使用 `remark-parse` / `remark-stringify`，Markdown 优先，而不是“富文本再导出 Markdown”。
- 基于 ProseMirror，可用 NodeView 自定义 `diagram_block`；GFM preset 依赖 `remark-gfm`，并带 `prosemirror-safari-ime-span`，对 iOS 中文输入是加分项。
- `@milkdown/crepe` 7.23.1 已包含表格、代码块（CodeMirror）、数学（KaTeX）、图片块等，可作为交互参考；正式产品建议用 `@milkdown/core` + 选定插件，自建移动工具栏，避免被 Crepe 的固定 UI 绑死。

**候选对比**

| 方案 | Markdown 往返保真 | 自定义块 | 移动 IME | 包体/复杂度 | 结论 |
|---|---|---|---|---|---|
| **Milkdown 7.23.1** | 高（remark AST） | 高（ProseMirror NodeView） | 好（含 Safari IME 插件） | 中（Crepe 约 454KB gzip） | **首选** |
| Vditor 4.0.1 | 高（Markdown 存储） | 中（自带 IR/WYSIWYG，深度定制难） | 好（中文场景成熟） | 解包大（23.6MB），入口 gzip 约 69KB；单体、定制难 | 快速 MVP 备选 |
| TipTap 3.35 | 中（官方 Markdown 扩展较新，复杂语法往返风险高） | 高 | 好 | 中 | 不满足“Markdown 真源” |
| Lexical 0.54 | 中（`@lexical/markdown` 覆盖子集，无 footnote/math） | 高 | 好 | 中 | 同上 |
| ProseMirror 自组 | 高 | 最高 | 取决实现 | 高 | 工作量过大 |

**包体与移动端证据**

- CodeMirror 6 基础包约 **116KB gzip**；Monaco 完整 `min/vs` 约 **17MB**，且没有移动端触摸选择/长按菜单承诺。CM6 在 2026 年仍在修 iOS 选择手柄、Chrome Android 光标滚动、三星输入法 `EditContext` 兼容。
- Milkdown 7.23.1（2026-11-28，MIT）与 Crepe 同版；Crepe 约 **454KB gzip**。Milkdown 的 `preset-gfm` 带 `prosemirror-safari-ime-span`，对 iOS 输入是实际加分项。
- **两个已知缺口**：
  1. Milkdown 没有官方 footnote 包；脚注只能自写 remark 插件 + NodeView，或放到 P1。
  2. `@milkdown/plugin-math` 停在 7.5.9（2024-12），不要直接依赖；数学用 `remark-math` + KaTeX 自定义节点，或复用 Crepe 的 latex feature。
- Vditor 4.0.1（2026-10-18，MIT）入口 gzip 很小，但它是单体 contenteditable 编辑器；wysiwyg 内嵌自定义交互节点只能靠 preview 钩子，做不到 Milkdown 的 NodeView 级控制。它是“两周上线、移动端最稳”的备选，不是长期架构首选。

**结论**：**CodeMirror 6 + Milkdown**。Vditor 仅作为 Phase 0 的对照实现；如果 Milkdown 在目标 Android WebView 上出现无法修复的 IME/选区问题，再考虑切换到 Vditor 的 IR 模式。

### 2.3 图表渲染选型

| 维度 | Mermaid 12.4.1 | Graphviz（@hpcc-js/wasm-graphviz 1.32.0） |
|---|---|---|
| 语言 | Mermaid | DOT |
| 渲染位置 | **主线程**（依赖 DOM） | **Web Worker**（纯 WASM） |
| 包体 | 主包约 5.6MB；ESM 按图类型拆 218 chunk，ELK 单 chunk 3.68MB | 单文件约 **811KB**（wasm 内联，gzip ~627KB） |
| 移动端风险 | 主线程卡顿、内存、ES2024 基线 | Worker 内存、超大图超时 |
| 安全 | `securityLevel:'strict'` + DOMPurify | DOT 属性白名单 + SVG 清洗 |
| 结论 | 主线程队列 + 懒加载 + 缓存 | Worker + 超时 + 降级 |

**关键事实：Mermaid 不能直接放进普通 Web Worker。** 官方 API 的 `mermaid.render` 以 `document.querySelector`/`element.innerHTML` 为宿主（[Mermaid Usage](https://mermaid.js.org/config/usage.html)），并依赖 `getBBox`、内联 `<style>`、DOMPurify；官方 mermaid-cli 都跑 Puppeteer。在 Worker 里没有 DOM，会直接失败。因此：

- Mermaid：主线程、一次只渲染一个、可见区域优先、缓存 SVG、限制节点/边数。
- Graphviz：官方 README 明确支持 browser 和 worker；Worker 内 `Graphviz.load()` + `gv.dot(dot)`（或 `layout()` 指定 engine），不碰 DOM，适合卸载 CPU。
- 如果后续必须把 Mermaid 也移出主线程：使用隐藏的同源 iframe（有 DOM）或等待 Mermaid v13/第三方 Rust 渲染器；v1 不做。

### 2.4 存储与同步选型

**统一对象存储：Apache OpenDAL 0.59.5**

- 原生支持 `services-s3`、`services-oss`、`services-fs`、`services-webdav` 等；一套 `Operator` API 覆盖 stat/read/write/list/delete/presign。
- OSS service 能力：stat/read/write/delete/list/copy/presign，**没有 create_dir/rename**；校验和是 CRC64-ECMA；支持 SSE、STS/AssumeRole/OIDC。
- 纯 Rust + rustls，移动端交叉编译比 `aws-sdk-s3`（默认 aws-lc-rs，Android 需 NDK/CMake）更省事。
- 结论：**S3 兼容走 `services-s3`；阿里云 OSS 走原生 `services-oss`；不要用 `oss-s3` 兼容层做生产上传。**

**OSS 与 S3 的关键差异（必须写进实现）**

| 项 | S3 | 阿里云 OSS | 影响 |
|---|---|---|---|
| 寻址 | path-style / virtual-hosted | **仅 virtual-hosted** | S3 兼容客户端要强制 virtual-hosted |
| ETag | 小写；分片算法不同 | **大写**；分片算法不同 | 不能把 ETag 当内容 hash |
| 条件写 | If-Match / If-None-Match | 兼容清单未列 If-Match；原生 `x-oss-forbid-overwrite` 是 create-only | **同步不能依赖 CAS** |
| 分片 | ≥5MiB/片 | ≥100KB/片，规则不同 | 大附件分片参数要按后端区分 |
| 区域 | 跨区可重定向 | 必须同 region | endpoint/region 必须匹配 |

来源：[OSS S3 兼容性](https://www.alibabacloud.com/help/zh/oss/developer-reference/compatibility-with-amazon-s3)、[OSS 简单上传/forbid-overwrite](https://help.aliyun.com/zh/oss/user-guide/simple-upload-3)、[S3 条件写](https://docs.amazonaws.cn/zh_cn/AmazonS3/latest/userguide/conditional-writes.html)、[OpenDAL OSS](https://opendal.apache.org/docs/rust/opendal/services/struct.Oss.html)。

**同步结论**

- 不把“单一 `manifest.json` + If-Match”作为正确性前提；OSS 上会退化成 LWW。
- 采用：**不可变 revision 对象 + 每设备 manifest 分片 + HLC 合并 + 冲突副本**。
- 条件写如果有，只作为优化；没有也能工作。详见 §7.4。

### 2.5 调研边界

本轮是**文档、版本与 API 级调研**，不是完整产品原型：

- 未在 Android 真机（以及未来 iOS）上跑完整编辑器；IME、选区、内存、启动时间必须由 Phase 0 验证。
- 包体/性能数字来自 npm 包、官方文档或公开构建结果；实际 Vite 打包后可能不同。
- OSS 条件写“未列 If-Match”来自官方兼容性文档；真实 bucket 的行为仍需集成测试确认。
- iOS 审核结论来自 Apple 指南与 Tauri 社区经验（iOS 暂缓，仅未来参考）。

因此本文档的“结论”是**可执行的方案假设**，Phase 0 的 Go/No-Go 才是最终证据。

### 2.6 五条关键结论

1. **移动端产品模型必须先改**：沙箱资料库 + 导入/导出，否则 Tauri 官方能力无法满足“任意文件夹”。
2. **Markdown 必须是唯一真源**：渲染编辑只是视图；未知语法要有 raw fallback，不能“解析不了就丢”。
3. **Mermaid 和 Graphviz 的运行时模型不同**：一个主线程、一个 Worker；不要为了统一而把 Mermaid 塞进 Worker。
4. **OSS 不是 S3**：寻址、ETag、条件写、分片都不同；用 OpenDAL 原生 OSS service，不要赌兼容层。
5. **同步的难点不是上传，是冲突和删除**：先设计 revision/tombstone/冲突副本，再写 UI。

---

## 3. 总体架构

### 3.1 架构图

```mermaid
flowchart LR
  subgraph WebView["WebView（React + TypeScript）"]
    UI["App Shell / 路由 / 主题"]
    SRC["CodeMirror 6<br/>源码模式"]
    WYS["Milkdown / ProseMirror<br/>渲染编辑"]
    PREVIEW["只读预览 / 导出<br/>unified + rehype"]
    DIA["图表节点<br/>Mermaid / Graphviz"]
    CACHE["IndexedDB<br/>SVG 缓存 / UI 状态"]
    UI --> SRC
    UI --> WYS
    UI --> PREVIEW
    SRC --> DIA
    WYS --> DIA
    PREVIEW --> DIA
    DIA --> CACHE
  end

  subgraph Rust["Tauri Core（Rust）"]
    CMD["命令层<br/>invoke handlers"]
    VAULT["Vault<br/>本地文件 / 监听 / 原子写"]
    INDEX["Index<br/>SQLite / FTS5"]
    SYNC["Sync Engine<br/>planner / merge / outbox"]
    STORE["Storage<br/>OpenDAL Operator"]
    SECRET["SecretStore<br/>Stronghold / Keychain"]
    CMD --> VAULT
    CMD --> INDEX
    CMD --> SYNC
    CMD --> SECRET
    SYNC --> STORE
    SYNC --> INDEX
    VAULT --> INDEX
  end

  SRC -->|invoke| CMD
  WYS -->|invoke| CMD
  STORE -->|HTTPS| CLOUD["S3 / OSS / MinIO"]
  VAULT -->|std::fs| DISK["本地文件夹 / 沙箱"]
```

### 3.2 进程与线程模型

| 层 | 运行位置 | 说明 |
|---|---|---|
| UI / 编辑器 | WebView 主线程 | ProseMirror/CM6 的 DOM 与输入事件必须在主线程 |
| Mermaid | WebView 主线程 | 依赖 DOM；用队列与可见性调度，避免长任务 |
| Graphviz | Web Worker | 纯 WASM；可终止，隔离大图 CPU |
| Rust 命令 | Tauri async runtime | 所有 I/O、网络、加密、SQLite 在此层 |
| SQLite | 专用阻塞线程 / `spawn_blocking` | 不用 async SQLite 也可以；避免阻塞 UI |
| 文件监听 | 独立线程（`notify`） | 只发事件，不做重活 |
| 同步 | 后台任务 + 前台触发器 | 单实例串行，避免同一 vault 并发同步 |

### 3.3 模块职责

```
src/
  app/                 壳、路由、主题、i18n、快捷键
  features/editor/     CM6 源码、Milkdown schema、模式切换、自动保存
  features/preview/    unified/rehype 只读渲染、TOC、打印样式
  features/diagrams/   mermaid/Graphviz 渲染器、Worker、缓存、清洗
  features/vault/      文件树、搜索、标签、模板
  features/sync/       连接配置、状态、冲突 UI
  features/export/     HTML/PNG/PDF/zip
  lib/tauri/           typed invoke 封装（tauri-specta 生成）
src-tauri/src/
  commands/            vault/doc/sync/storage/secret/export
  core/                model、hlc、hash、path、error
  vault/               local fs、watcher、atomic replace、trash
  index/               SQLite schema、migrations、FTS
  storage/             opendal s3/oss、profile、capability probe
  sync/                device manifest、planner、merge、outbox
  secret/              stronghold + keyring
  export/              html/zip
```

### 3.4 关键数据流

**打开文档**

1. 前端 `open_doc(doc_id)`。
2. Rust 从本地 vault 读文件（必要时从远端缓存物化），校验 hash，返回 `{content, rev, hash, mtime}`。
3. 前端按当前模式加载 CM6 或 Milkdown；图表节点进入可见性队列。
4. Rust 记录 `opened_at`，更新最近文件；不触碰 `last_seen` 之类的网络状态。

**保存文档**

1. 编辑器空闲 400ms / 失焦 / 页面隐藏 / `Ctrl+S` 触发保存。
2. 前端把 Markdown + `base_rev` 发给 Rust。
3. Rust：hash → 若未变化则跳过；否则写临时文件 → fsync → 原子替换 → 更新 SQLite → 生成新 `rev` → 入 outbox。
4. 返回新 `rev/hash`；前端更新状态；同步器稍后上传。

**同步**

1. 触发器：启动、保存后 5s、前台每 60s、手动、网络恢复。
2. 拉取所有 `devices/*.json`，按 HLC 合并。
3. 对比本地索引：远端新 → 下载；本地新 → 上传；双方都变 → 冲突处理。
4. 上传不可变 revision / asset → 写自己的 device shard。
5. 更新本地 `base_rev` / `last_sync`，发事件给 UI。

---

## 4. 技术栈

| 层 | 选型 | 版本/说明 |
|---|---|---|
| 桌面/移动壳 | Tauri | **2.13.x**；Rust ≥ 1.94（插件要求） |
| 前端 | React + TypeScript + Vite | Node 22 LTS；React 19；Vite 当前稳定；`pnpm` |
| 样式 | Tailwind CSS + Radix Primitives | 无头组件保证可访问性；设计 token 用 CSS 变量 |
| 源码编辑 | CodeMirror 6 | `@codemirror/lang-markdown` 6.5.3；基础包约 116KB gzip；Monaco 不采用 |
| 渲染编辑 | Milkdown | 7.23.1；`@milkdown/kit` + `preset-commonmark` + `preset-gfm` + 自定义节点；Crepe 约 454KB gzip |
| 预览/导出管线 | unified / rehype | remark-parse 11、remark-gfm 4.0.1、remark-math 6、remark-frontmatter 5、rehype-katex 7、rehype-sanitize 6 |
| 代码高亮 | Shiki + rehype-pretty-code | P1；只用于只读预览/导出，按语言懒加载，不进首屏 |
| 数学 | KaTeX | 0.19；Milkdown 官方 math 插件停更，需 `remark-math` + 自定义节点 |
| Mermaid | mermaid | 12.4.1；懒加载；主包约 5.6MB，按图类型拆 chunk |
| Graphviz | @hpcc-js/wasm-graphviz | 1.32.0；单文件约 811KB（gzip ~627KB）；Worker |
| SVG 清洗 | DOMPurify | 3.5.x；SVG profile + 自定义 allowlist hook |
| 本地索引 | SQLite + rusqlite | bundled；WAL；FTS5（构建时验证） |
| 对象存储 | OpenDAL | 0.59.5；`services-s3`、`services-oss`、rustls |
| 密钥 | Stronghold + OS keychain | 五端可用；移动端钥匙串可后补 |
| 状态 | Zustand | UI/session 状态；不把文档全文塞进全局 store |
| 类型桥 | tauri-specta（可选） | Rust → TS 类型生成，减少手写 invoke；若版本不兼容则手写类型 |
| 测试 | Vitest + Playwright + cargo test | 同步引擎用 proptest；移动端真机/云真机 |

**版本策略**

- 所有 JS 依赖锁 `pnpm-lock.yaml`，Rust 锁 `Cargo.lock`；升级走 PR + 回归。
- Tauri 2.13 与插件版本分开升级；插件升级前跑三端冒烟。
- Mermaid 升级必须重跑 ES 基线/真机测试（12.x 已要求 Safari 17.4+）。

## 5. 编辑器设计

### 5.1 三种模式

| 模式 | 桌面 | 手机 | 用途 |
|---|---|---|---|
| **源码** | 左栏 / 全屏 | 全屏切换 | 精确控制 Markdown、批量修改、处理未知语法 |
| **渲染编辑（WYSIWYG）** | 主区域 | 默认 | 日常写作、表格、图片、图表 |
| **预览 / 分栏** | 源码 + 只读渲染 | 全屏预览 | 校对、阅读、演示；分栏仅桌面 |

**Markdown 是唯一真源。** 渲染编辑不是“另一份富文本文件”，而是 Markdown 的一个可编辑视图：

```mermaid
flowchart LR
  MD[(".md 文件<br/>唯一真源")] --> SRC["CodeMirror 6<br/>源码"]
  MD --> P["remark 解析"]
  P --> PM["ProseMirror 文档"]
  PM --> V["Milkdown 渲染编辑"]
  PM --> SER["remark-stringify"]
  SER --> MD
  V --> SER
```

这个环只在**模式切换 / 保存**时走，不做“两个编辑器实时互相更新”。原因：

- 两套撤销栈无法自然合并；
- 光标/选区在两种文档模型间映射成本高；
- 任一方解析失败都可能把用户内容写坏；
- 实时同步会放大移动端 IME 的竞态。

**为什么不用“单一 ProseMirror 文档 + 序列化”作为真源**

`prosemirror-markdown` 的 schema 是 CommonMark 子集，无法原生表达 HTML 块、脚注、自定义容器、frontmatter 等。如果以 PM 文档为真源，第一次进入 WYSIWYG 就可能把这些内容永久丢掉。正确做法是：

- **Markdown 文本是权威副本**；
- PM 文档只是当前视图，解析不了的块进 `raw_block`；
- 切回源码时以“原文 + 已编辑块”做 3-way merge，而不是整篇重新序列化覆盖；
- 这样最坏情况是“某个块没被渲染”，而不是“文件被改坏”。

### 5.2 文档模型与会话状态

```ts
interface DocumentSession {
  docId: string;
  path: string;
  markdown: string;          // 最后一次落盘/加载的规范文本
  mode: 'source' | 'wysiwyg' | 'preview';
  rev: string;               // ULID，保存时更新
  baseRev: string;           // 上次同步到的远端 rev
  dirty: boolean;
  composing: boolean;        // IME 组合输入中
  lastSavedAt: number;
  history: { source: unknown; wysiwyg: unknown }; // 分模式保存，不跨模式应用
}
```

**Frontmatter 单独处理。** YAML frontmatter 在进入 ProseMirror 前切出，保存时原样拼回；渲染编辑中通过“文档信息”面板编辑常用字段（title/tags/date），未知字段保留原文。这样不会被 Markdown 序列化器重排。

**未知语法隔离。** 解析器遇到 schema 不认识的节点（自定义容器、复杂 HTML、非标准表格）时，不丢弃，转为 `raw_block` 节点：

- 渲染编辑中显示为只读源码块，带“在源码中编辑”按钮；
- 序列化时原样输出；
- 文档顶部提示“有 N 个块以源码保留”，避免用户误以为格式丢了。

### 5.3 源码模式（CodeMirror 6）

**扩展清单**

| 扩展 | 说明 |
|---|---|
| `markdown({ base: markdownLanguage, codeLanguages: languages })` | GFM/Markdown 语法；代码围栏语言按需加载 |
| `history()` + `keymap` | 撤销/重做、常用快捷键 |
| `search()` | 查找/替换 |
| `EditorView.lineWrapping` | 软换行 |
| 自定义主题 | 与阅读主题共用 CSS 变量；代码字体独立 |
| `drawSelection` / `dropCursor` | 选择与拖放 |
| `vim()`（可选） | 默认关闭，设置里开启 |

**移动端策略**

- 默认隐藏行号，减少横向空间；设置可开。
- 字号 ≥ 16px，行高 1.65；点击行尾不强行跳转。
- 键盘上方提供 Markdown 快捷键条：`#`、`**`、`` ` ``、`[]()`、` ``` `、`-`、`>`。
- 图表围栏块在源码模式不内联渲染（v1）；用户可切预览/分栏查看。P1 可加 CodeMirror Widget 的“预览”按钮。

### 5.4 渲染编辑（Milkdown）

**核心配置**

```ts
Editor.make()
  .config((ctx) => {
    ctx.set(rootCtx, root);
    ctx.set(defaultValueCtx, markdown);
    ctx.update(prosePluginsCtx, (plugins) => [
      ...plugins,
      history(),
      keymap({ ... }),
    ]);
  })
  .use(commonmark)
  .use(gfm)
  .use(listener)
  .use(customDiagramPlugin)
  .use(customRawBlockPlugin)
  .create();
```

> 上面是集成示意，具体 API 以 Milkdown 7.23 文档为准。正式实现用 `@milkdown/core` + 选定插件，不直接把 Crepe 的完整 UI 嵌进产品。

**Schema 范围（P0）**

- 块级：paragraph、heading 1–6、blockquote、bullet/ordered list、list item、code fence、table、hr、image、math block、diagram block、raw block。
- 行内：text、emphasis、strong、inline code、link、strikethrough、hard break、math inline。
- GFM：table、task list、strikethrough、autolink。
- 扩展：`diagram_block`、`raw_block`、`frontmatter`（外部）、`callout`（P1）。
- **脚注放 P1**：Milkdown 没有官方 footnote 包，需要自写 remark 插件 + NodeView；P0 遇到脚注先作为 `raw_block` 保留，不丢内容。
- **数学**：不要依赖 `@milkdown/plugin-math`（停在 7.5.9 / 2024-12）；用 `remark-math` + KaTeX 自定义节点，或复用 Crepe 的 latex feature。P0 至少支持行内/块级公式的渲染与源码往返。

**自定义 `diagram_block`**

> 以下是 Milkdown 自定义节点伪代码；`$node`/`parseMarkdown`/`toMarkdown` 的具体签名以 7.23 文档为准。

```ts
const diagramBlock = $node('diagram_block', () => ({
  group: 'block',
  atom: true,
  selectable: true,
  draggable: false,
  attrs: {
    lang: { default: 'mermaid' },   // mermaid | dot | graphviz
    code: { default: '' },
    engine: { default: 'dot' },     // graphviz layout
  },
  parseDOM: [{ tag: 'div[data-diagram]' }],
  toDOM: (node) => ['div', { 'data-diagram': node.attrs.lang }],
  parseMarkdown: {
    match: ({ type, lang }) =>
      type === 'code' && ['mermaid', 'dot', 'graphviz', 'gv'].includes(lang),
    runner: (state, node, type) => {
      state.addNode(type, {
        lang: node.lang === 'gv' ? 'graphviz' : node.lang,
        code: node.value,
        engine: parseEngine(node.meta),
      });
    },
  },
  toMarkdown: {
    match: (node) => node.type.name === 'diagram_block',
    runner: (state, node) => {
      state.addNode('code', undefined, node.attrs.code, {
        lang: node.attrs.lang === 'graphviz' ? 'dot' : node.attrs.lang,
        meta: node.attrs.engine !== 'dot' ? `engine=${node.attrs.engine}` : undefined,
      });
    },
  },
  toView: () => new DiagramNodeView(),
}));
```

`DiagramNodeView` 的职责：

- `contentEditable=false`，保留 ProseMirror 的选中/复制/删除行为；
- 渲染 `<Diagram />`，内部只读展示 SVG；
- 双击/点击“编辑”打开图表编辑弹层（CodeMirror + 实时预览）；
- 复制时导出原始围栏代码，不复制 SVG；
- 图表失败时显示错误 + “编辑源码”，不阻断文档。

**表格**

- 桌面：单元格 Tab/Shift+Tab、行列操作、列宽拖拽。
- 手机：表格横向滚动；点击单元格进入编辑；工具栏提供“加行/加列/删行/删列”；避免在窄屏做复杂拖拽。

**图片**

- 粘贴/拖入：Rust 写入 `assets/<yyyy>/<mm>/<hash>-<name>.<ext>`，返回相对路径，插入 `![alt](assets/...)`。
- 渲染：自定义 `mdasset://` 协议（见 §8.2），只允许 vault 内路径；不用宽泛的 `asset:` scope。
- 远程图片：默认不自动加载，显示“加载远程图片”占位；用户点击后才请求，降低隐私泄漏与离线失败。

### 5.5 模式切换：必须做“往返保护”

**源码 → 渲染编辑**

1. 取当前 CM6 文本；若 IME 正在组合，先等 `compositionend`。
2. `remark-parse` → Milkdown 文档；解析失败：留在源码模式，显示错误行。
3. 解析成功但存在未知节点：转 `raw_block`，顶部提示。
4. 挂载 Milkdown，光标用 **block id + 块内偏移** 双锚恢复；没有 block id 的旧文档按标题/段落近似，不强行精确映射。

**渲染编辑 → 源码**

1. 先 flush 自动保存（避免丢最后一次输入）。
2. **按脏区块序列化**：只把本次编辑过的 block 重新 stringify，替换原文对应区间；未编辑的块保持原字节。这样不会因为一次编辑把全文的 `*` 改成 `-`、给表格补空格、重排脚注。
3. 若结构变化跨块（例如把一个段落拆成列表），该区域标记为“脏区”，对脏区做块级重写；无法安全替换时退回全文序列化。
4. **往返检查**：`parse(serialize(doc))` 与当前文档做语义比较（忽略空白/属性顺序）。
5. 若不等价：弹出“格式可能变化”对话框，选项：
   - 取消，留在渲染模式；
   - 另存副本后切换；
   - 仍然切换（高级用户）。
6. 若编辑期间外部文件发生变化：用 `base（打开时原文）↔ 本地渲染结果 ↔ 外部文件` 做 3-way merge；冲突则提示，不直接覆盖。
7. 切换后清空目标模式的撤销栈（不把 A 模式的历史应用到 B 模式），但保留文档级快照。

**规范化配置（减少无意义 diff）**

```ts
const stringifyOptions = {
  bullet: '-',
  emphasis: '*',
  strong: '*',
  fence: '`',
  listItemIndent: 'one',
  rule: '-',
  tightDefinitions: true,
};
```

**验收基线**：CommonMark 0.31 规范用例 + GFM 规范用例 + 20 篇真实文档，语义往返 100%；未知块 0 丢失。字节级不要求完全一致（用户可能本来就想要格式化）。

### 5.6 自动保存、撤销与恢复

| 机制 | 行为 |
|---|---|
| 自动保存 | 停止输入 400ms；失焦/页面隐藏/`Ctrl+S` 立即保存 |
| 保存去抖 | 内容 hash 未变则跳过，不产生空 revision |
| 原子写 | 临时文件 → fsync → 原子替换；Windows 用 `ReplaceFileW`，POSIX 用 `rename` |
| 本地历史 | 每次保存保留上一版到 `.mdstudio/history/<doc_id>/<rev>.md`，默认保留 50 版 |
| 崩溃恢复 | 编辑中的草稿每 2s 写入 `drafts` 表；启动时检测未落盘草稿 |
| 文档快照 | 每 5 分钟或 50 次编辑生成轻量快照，支持“恢复到 10 分钟前” |
| 撤销 | 源码/渲染各自历史；模式切换不跨用；文档级恢复独立 |
| 外部变更 | watcher 检测到文件变化：未 dirty 则重载；dirty 则提示“文件已被外部修改”，可对比/覆盖/另存 |

**为什么不在每次按键时序列化**：Milkdown/remark 序列化 100KB 文档约几毫秒到几十毫秒，逐键会挤占输入帧；400ms 去抖 + 页面隐藏强制保存足够。

### 5.7 移动端编辑体验

**布局**

- 资料库列表 → 编辑器全屏 → 底部工具栏；返回手势/按钮回列表。
- 顶部：文件名、保存状态、更多菜单（源码模式、预览、导出、历史）。
- 底部：格式条 + 键盘；格式条在键盘上方，用 `visualViewport` 计算高度，避免被遮挡。
- 安全区：`padding-bottom: env(safe-area-inset-bottom)`；横屏时隐藏底部大工具栏。

**输入**

- 中文/日文/韩文 IME：监听 `compositionstart/end`；组合期间不序列化、不弹自动补全、不移动光标。
- 选区工具栏：加粗/斜体/删除线/行内代码/链接；点击后保持键盘不收起。
- 移动端不做“斜杠命令优先”：`/` 与中文输入冲突；用底部“插入”面板（标题、列表、引用、代码、表格、图片、图表）。
- 表格：单元格点击编辑，工具栏操作行列；不实现桌面级拖拽。

**性能阈值**

- WYSIWYG 默认限制：文档 ≤ 300KB 且块数 ≤ 2,000；超过则建议源码模式。
- 图片懒加载；图表只渲染视口 ±1 屏。
- 长列表（文件树/搜索结果）虚拟滚动。

### 5.8 阅读 / 预览模式

**只读预览不要开第二个 Milkdown 实例。** WYSIWYG 用 Milkdown，预览/导出用独立的 unified 管线：

```text
remark-parse
  → remark-gfm
  → remark-math
  → remark-frontmatter
  → remark-rehype
  → rehype-katex
  → rehype-pretty-code（P1，Shiki）
  → rehype-sanitize
  → rehype-stringify
```

- 图表：在 `remark-rehype` 阶段把 `mermaid`/`dot` 代码块转成占位节点，由 React 组件按可见性异步渲染，和 WYSIWYG 共用同一个 `renderDiagram()`/缓存，避免两套渲染逻辑。
- 代码高亮：P1 接 Shiki；P0 代码块用 `<pre><code>` 或复用 CM6 只读视图。不要在首屏加载全部语言。
- 安全：`rehype-sanitize` 在 stringify 前执行；图表 SVG 再由 DOMPurify 清洗。若启用 Shiki，sanitize schema 要放行 `code/span` 的 class 与受控 style，否则高亮会被洗掉；不要为了高亮关闭 sanitize。
- 离线：KaTeX CSS/字体、Mermaid 运行时代码都随包内置，不走 CDN；Mermaid 图内字体用系统字体。
- 导出 HTML 复用同一管线，输出静态 HTML + 内联 CSS/SVG；不把编辑器运行时打进导出文件。

**阅读体验**

- 阅读宽度 42–52rem，可调；衬线/无衬线切换；字号 14–22px。
- 目录（TOC）从标题生成；当前标题高亮；点击滚动。
- 阅读进度条；记住每篇滚动位置。
- 代码块只读高亮；图表可点击放大/导出 SVG。
- 打印样式：隐藏工具栏、展开链接 URL、图表内联、分页避免切断图表。
- 远程图片占位；点击加载；`referrerpolicy="no-referrer"`。

### 5.9 功能优先级

| 优先级 | 功能 |
|---|---|
| **P0** | 源码/渲染编辑、GFM、表格、图片、Mermaid/DOT、自动保存、本地 vault、文件树、搜索、HTML 导出 |
| **P1** | 分栏预览、目录、标签、模板、本地历史、冲突 UI、PDF/PNG 导出、分享、文件关联 |
| **P2** | 双链/反链、插件、Vim、移动端 SAF 外部目录、协作、E2EE |

---

## 6. 图表渲染

### 6.1 语法与节点

支持以下围栏语言：

| 围栏 | 渲染器 | 说明 |
|---|---|---|
| ` ```mermaid ` | Mermaid | 流程图、时序图、类图、状态图、甘特图等 |
| ` ```dot ` | Graphviz | DOT 语言，默认 `dot` 布局 |
| ` ```graphviz ` | Graphviz | 同 `dot`，别名 |
| ` ```gv ` | Graphviz | 同 `dot`，别名 |

Graphviz 布局引擎通过 fence meta 指定：

````md
```dot engine=neato
digraph G {
  a -> b;
}
```
````

允许的 engine：`dot`、`neato`、`fdp`、`sfdp`、`twopi`、`circo`、`osage`、`patchwork`。未知 engine 回退 `dot` 并提示。

**节点规则**

- 一个围栏块 = 一个 `diagram_block` 原子节点。
- 源码模式看到原始围栏；渲染模式看到图。
- 复制/剪切保留源码；导出 HTML 时内联 SVG。
- 图表块不参与拼写检查；`contentEditable=false`。

### 6.2 Mermaid 渲染管线

**为什么在主线程**

Mermaid 12 的 `render` 需要创建/查询 DOM 节点（官方 API 示例直接操作 `document.querySelector` 和 `element.innerHTML`）。它不是纯函数，不能直接搬到普通 Worker。把它放进隐藏 iframe 可以隔离 DOM，但跨 frame 通信、字体、主题同步会显著增加复杂度；v1 不做。

**包体与布局**

- 主包约 5.6MB，ESM 按图类型拆成 218 个 chunk；ELK 是 12.x 默认布局，单 chunk 3.68MB。
- 因此必须 `await import('mermaid')` 懒加载；文档没有 Mermaid 块时**不要加载**。
- 移动端 `maxEdges` 降到 150–200；复杂图优先缓存，不反复渲染。
- ELK 布局质量好但开销大；不要对所有简单流程图强制复杂布局。若后续需要更小包，可评估 `@mermaid-js/tiny`（不含 ELK/KaTeX/mindmap）。

**初始化（全局一次）**

```ts
import mermaid from 'mermaid';

mermaid.initialize({
  startOnLoad: false,
  securityLevel: 'strict',       // 不可信文档可进一步用 'sandbox'
  htmlLabels: false,             // 避免 foreignObject + PNG 导出空白
  theme: 'base',
  themeVariables: appThemeVariables,
  fontFamily: appFontFamily,
  maxTextSize: 50_000,
  maxEdges: isMobile ? 180 : 500,
  suppressErrorRendering: true,
  deterministicIds: true,
  secure: ['secure', 'securityLevel', 'startOnLoad', 'maxTextSize', 'maxEdges'],
});
```

> `secure` 数组防止文档里的 `%%{init: ...}%%` 指令覆盖安全配置。`securityLevel:'sandbox'` 会把图放进 sandbox iframe，最严格，但需要放宽 CSP `frame-src` 并限制交互/字体；默认不启用，避免与 `frame-src 'none'` 冲突。

**单图渲染**

```ts
const id = `mmd-${hash8(code + themeKey)}`;
const { svg } = await mermaid.render(id, code);
const clean = sanitizeSvg(svg);
container.innerHTML = clean;
```

**调度**

- 用 `IntersectionObserver` 只渲染进入视口 ±1 屏的图。
- 一个全局串行队列，一次只 `render` 一个；每个图之间让出一帧（`await new Promise(requestAnimationFrame)`）。
- 同一图的重复请求合并（in-flight map）。
- 组件卸载时标记取消；已开始的渲染无法中断，但结果丢弃。
- 文档关闭/切换时清空队列。

**错误处理**

- 渲染前 `await mermaid.parse(code)`；语法错误直接显示错误信息，不进入 `render`。
- 渲染失败时清理 Mermaid 可能留下的临时节点（`#d${id}`、`#${id}`）。
- 错误块显示：错误摘要 + 行号（若能拿到）+ “编辑源码” + “复制错误”。
- 超过 `maxTextSize`/`maxEdges`：不渲染，提示“图表过大”，给出源码。

**Mermaid 主题**

- 用 `theme:'base'` + `themeVariables` 映射 App 的颜色 token，避免 light/dark 切换时图内颜色不匹配。
- 主题变化时清空缓存并重渲染可见图。
- 字体使用系统字体，避免加载 CJK 网络字体导致标签越界（Mermaid 官方也提示动态字体需等待加载）。

**ES2024 基线**

Mermaid 12 的官方 bundle 目标 ES2024，要求 Safari 17.4+/Chromium 121+。因此：

- iOS < 17.4 或旧 Android WebView：`import('mermaid')` 可能语法错误；用 `try/catch` 捕获，降级为源码块。
- 构建目标不要低于 `safari17.4`；否则 esbuild 可能报无法转译的语法。
- 若产品必须支持旧系统，固定 Mermaid 11.x（需重新验证 API/配置差异）。

### 6.3 Graphviz 渲染管线

**Worker**

```ts
// graphviz.worker.ts
import { Graphviz } from '@hpcc-js/wasm-graphviz';

let graphviz: Awaited<ReturnType<typeof Graphviz.load>> | null = null;

self.onmessage = async (e: MessageEvent) => {
  const { id, code, engine } = e.data;
  try {
    graphviz ??= await Graphviz.load();
    // gv.dot(code) 等价于默认 dot 布局；指定 engine 用 layout()
    const svg = graphviz.layout(code, 'svg', engine);
    self.postMessage({ id, ok: true, svg });
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err) });
  }
};
```

**Worker 注意**

- 官方 README 明确支持 browser 和 worker；Worker 内文本测量依赖 `OffscreenCanvas`/`measureText`。
- 字体必须在 Worker 可见的字体集里；如果标签宽度异常，优先检查字体加载，而不是布局算法。
- `Graphviz.load()` 是单例；闲置 60s 可 `terminate()` Worker 释放 WASM 内存，下次重建。

**主线程**

- 懒创建 Worker；同一时间一个任务；任务队列 + 5s 超时。
- 超时/崩溃：`worker.terminate()`，重建；该图显示错误。
- 渲染结果按 `hash(code|engine|theme|version)` 缓存。
- 大图限制：DOT 源码 ≤ 100KB；节点/边数无法直接统计，渲染超时兜底；移动端超时 8s。

**为什么用 WASM 而不是系统 Graphviz**

- 不需要为 Windows/macOS/Linux/Android/iOS 分别打包 `dot` 二进制；
- 不受移动端沙箱/执行权限限制；
- 离线可用，版本一致；
- 代价是首次加载单文件约 811KB（gzip ~627KB，wasm 内联）和单线程性能；可接受。

### 6.4 缓存与调度

| 层 | 内容 | 容量 |
|---|---|---|
| 内存 LRU | 最近渲染的 SVG 字符串 | 30 张 / 20MB |
| IndexedDB | 持久 SVG 缓存 | 200 张 / 50MB，LRU 淘汰 |
| 源码 hash | `sha256(kind|engine|theme|code|rendererVersion)` | 键 |
| 失败缓存 | 同一错误 30s 内不重试 | 防抖 |

- 主题、渲染器版本、字体变化 → 缓存键变化。
- 导出时优先用缓存；缓存缺失则同步渲染（导出流程可等待）。
- 缓存只存 SVG，不存用户文档内容；清缓存不影响文档。

### 6.5 安全：图也是不可信输入

**Mermaid**

- `securityLevel: 'strict'`：HTML 标签编码、点击禁用；打开来源不可信的文档时可选 `'sandbox'`（iframe 渲染，最严格）。
- `htmlLabels: false`：避免 `foreignObject` 带来的 HTML 注入面。
- `suppressErrorRendering: true`：错误信息不直接插 DOM。
- DOMPurify 二次清洗：
  - 允许 SVG 图形/文本/样式；
  - 禁止 `script`、`foreignObject`、`iframe`、`object`、`embed`；
  - 禁止 `on*` 事件属性；
  - 禁止外部 `href`/`xlink:href`；允许 `data:image/png;base64` 的小图标（可选）；
  - 清理 `style` 中的 `url(`、`@import`、`expression(`。

**Graphviz / DOT**

DOT 不是“安全语言”，以下属性可能造成信息泄漏或注入：

| 属性 | 风险 | 处理 |
|---|---|---|
| `image=` / `shapefile=` | 读取本地文件/外部图片 | WASM 无文件系统，但仍从 SVG 删除 `<image>`；禁止外部 URL |
| `href=` / `URL=` | 生成 `<a>`，`javascript:` 可直接 XSS | 删除 `<a>` 与 `href` |
| `fontpath=` / `stylesheet=` | 拉取外部字体/样式 | 直接禁止这两个属性 |
| `charset=` / `layer=` | 编码/图层异常 | 禁止或白名单 |
| HTML-like label `<IMG SRC=...>` | 外部图片/HTML | 只允许文本/表格标签；删除 `IMG`/`IFRAME`/`SCRIPT` |
| `fontname` | 字体探测/异常 | 白名单系统字体；非法值回退 |
| 超大图 | DoS | 源码 ≤100KB、超时、移动端更低上限 |

- **属性级 allowlist + 值级检查**：硬拒 `image|shapefile|href|URL|target|fontpath|stylesheet|charset|layer`；值里出现 `://`、`javascript:`、`<` 直接拒绝或转义，不要只依赖输出清洗。
- 输出 SVG 统一走 `sanitizeSvg`，与 Mermaid 共用同一套 allowlist。
- 不允许用户在图表中执行 JS；没有 `click` 事件绑定。

### 6.6 错误与降级

| 场景 | 行为 |
|---|---|
| 语法错误 | 图表位置显示错误卡片；保留源码；可一键在源码模式定位 |
| 渲染超时 | 终止 Worker（Graphviz）或丢弃结果（Mermaid）；显示“图表过大/超时” |
| 浏览器不支持 | 显示源码块 + “当前系统 WebView 过旧”提示 |
| 内存不足 | 清空 SVG 缓存；只渲染当前视口；提示切换源码 |
| 导出时失败 | 该图导出为源码块，不让整个导出失败 |

### 6.7 导出

- **HTML**：把清洗后的 SVG 内联进导出文件；CSS 内联；图片转 data URI（可选）或复制 `assets/`。
- **PNG**：SVG → Blob → `Image` → Canvas → PNG。**必须确保 Mermaid `htmlLabels:false`**；否则 `foreignObject` 会污染 Canvas，导出空白。同时把字体/`<style>` 内联进 SVG、补全 `viewBox`，否则文字可能缺失或裁切。
- **PDF**：v1 用系统打印（桌面打开导出 HTML / 移动端分享 HTML）；P1 再做原生 PDF。
- **Markdown**：永远保留原始围栏代码，不把 SVG 写回 Markdown。

### 6.8 已知限制

- Mermaid 12 不支持旧 WebView；这是产品基线问题，不是代码 bug。
- Mermaid 复杂图（ELK 布局、大图）在手机上可能 >2s；用缓存/降级，不承诺全部秒开。
- Graphviz WASM 首次加载有 1–2s 延迟；用预加载/骨架屏缓解。
- 图表内的交互（点击节点跳转）v1 不做；安全与跨端一致性优先。

## 7. 存储设计

### 7.1 本地存储

#### 桌面：plain Markdown 文件夹

用户选择一个文件夹作为 **vault**；应用不把笔记包成私有数据库，而是直接读写 `.md`：

```
<vault>/
  notes/
    2026-12-06-设计文档.md
    project/
      spec.md
  assets/
    2026/12/<blake3前8位>-diagram.png
  .mdstudio/                 # 可删除，不影响 .md
    history/<doc_id>/<rev>.md
    trash/<timestamp>/
    vault.json               # vault 级配置（可选）
```

原则：

- **`.md` 是用户资产**，任何 Markdown 工具都能打开；不做私有格式。
- `.mdstudio/` 只放历史/回收站/缓存元数据，**不参与远端同步**。
- 图片用相对路径 `assets/...`；移动/重命名文档时同步移动引用（P1）。
- 允许用户把 vault 放进 Git/iCloud/Dropbox 文件夹；应用只做文件监听，不和这些工具争用锁。

**原子写**

1. 同目录写临时文件 `.foo.md.tmp-<random>`。
2. `write_all` + `sync_all`。
3. 原子替换：
   - Windows：目标已存在用 `ReplaceFileW`（保留 ACL/属性；`std::fs::rename` 在目标存在时会失败）；目标不存在直接 `rename`。
   - macOS/Linux：`rename(2)`。
4. `fsync` 目录（POSIX）。
5. 失败时保留临时文件并报错；不要“先删目标再改名”。

**文件监听**

- 使用 `notify` crate；递归监听 vault（忽略 `.mdstudio/`、`.git/`、`node_modules/`）。
- 300ms 去抖；事件合并。
- 外部变更：
  - 当前文档未 dirty：重载，光标尽量保持；
  - dirty：弹“文件已被外部修改”，提供对比/覆盖/另存；
  - 新增/删除：更新文件树与索引。
- 监听器只做“发现变化”，不直接在回调里写数据库；通过 channel 交给索引任务。

**回收站与历史**

- 删除 → 移到 `.mdstudio/trash/<timestamp>/<relative_path>`；30 天后清理。
- 每次保存前，把旧版本复制/硬链接到 `.mdstudio/history/<doc_id>/<rev>.md`；默认保留 50 版。
- 历史是本地功能，不上传；需要跨设备历史时从远端 revision 拉取。

#### 移动端：应用私有 vault

```
<app_data>/
  vault/
    notes/...
    assets/...
  index.db
  secrets.hold
  logs/
```

- 不依赖外部存储权限；卸载应用会删除（除非用户导出）。
- 导入：系统文件选择器 → 复制到 `vault/notes/`；同名文件提示重命名/覆盖/跳过。
- 导出/分享：单文件或 zip 写到 cache，再调系统分享。
- iOS 可选：`UIFileSharingEnabled` + `LSSupportsOpeningDocumentsInPlace`，让 `Documents/` 出现在“文件”App；这是 P1，且要让用户明确“这是应用资料库，不是任意文件夹”。
- Android：应用私有目录对用户不可见；通过 SAF 导入/导出，不申请 `MANAGE_EXTERNAL_STORAGE`（上架风险高）。
- 外部目录（SAF tree / iOS bookmark）作为 P2：需要原生插件，单独评估。

#### SQLite 索引

索引放在 `app_data/index.db`，**不放 vault**：

- 可重建：删掉后扫描 `.md` 重建；
- 不污染用户文件夹；
- 不同 vault 用不同 DB（`index-<vault_hash>.db`），避免路径冲突；
- WAL 模式；写入串行化；
- 迁移用 `PRAGMA user_version`。

### 7.2 网络存储

#### 连接配置（StorageProfile）

```ts
interface StorageProfile {
  id: string;
  name: string;
  kind: 's3' | 'oss';
  endpoint: string;
  region?: string;          // S3 必填；OSS 可用 endpoint 推断
  bucket: string;
  prefix: string;           // 例如 mdstudio/v1/ws/<ws_id>
  pathStyle: boolean;       // MinIO/B2 常用 true；AWS 用 false
  accessKeyIdRef: string;   // 只存引用，不存明文
  secretRef: string;
  createdAt: string;
}
```

> AK/SK 只在“保存连接”时作为一次性入参从 UI 传给 Rust；Rust 写入 Stronghold 后只返回 `accessKeyIdRef`/`secretRef`，之后读取/同步/测试都不再把明文传回 WebView。

**支持的预设**

| 预设 | kind | 说明 |
|---|---|---|
| Amazon S3 | s3 | region + virtual-hosted |
| Cloudflare R2 | s3 | endpoint `https://<account>.r2.cloudflarestorage.com`，region `auto` |
| MinIO | s3 | path-style，自签证书需显式信任 |
| Backblaze B2 | s3 | region + endpoint |
| 阿里云 OSS | oss | **原生 OSS service**；virtual-hosted |
| 自定义 S3 | s3 | 允许任意 endpoint/region |

**OpenDAL 构造（示意）**

```rust
use opendal::{Operator, services::{S3, Oss}};

fn s3_operator(cfg: &Profile, ak: &str, sk: &str) -> opendal::Result<Operator> {
    let mut b = S3::default()
        .bucket(&cfg.bucket)
        .endpoint(&cfg.endpoint)
        .region(cfg.region.as_deref().unwrap_or("us-east-1"))
        .access_key_id(ak)
        .secret_access_key(sk)
        .disable_config_load();
    if !cfg.path_style {
        // OpenDAL S3 默认 path-style；AWS/R2 需要显式开启 virtual-hosted
        b = b.enable_virtual_host_style(true);
    }
    Ok(Operator::new(b)?.finish())
}

fn oss_operator(cfg: &Profile, ak: &str, sk: &str) -> opendal::Result<Operator> {
    let b = Oss::default()
        .bucket(&cfg.bucket)
        .endpoint(&cfg.endpoint)       // https://oss-cn-hangzhou.aliyuncs.com
        .access_key_id(ak)
        .access_key_secret(sk)
        .disable_config_load();
    Ok(Operator::new(b)?.finish())
}
```

> `enable_virtual_host_style(true)` 的具体签名以 OpenDAL 0.59 文档为准；如果版本不支持，用 `endpoint`/`addressing_style` 配置，Phase 0 验证。关键是：**OpenDAL S3 默认 path-style；AWS/R2 需要显式 virtual-hosted；MinIO 保持 path-style；OSS 原生 service 只支持 virtual-hosted。**

**连接测试**

不要只 `list` 桶根（可能无权限）。测试流程：

1. `write` 一个 `_mdstudio_probe/<uuid>.txt`；
2. `read` 校验内容；
3. `delete`；
4. `list` 指定 prefix（不是桶根）；
5. 记录 capability：是否支持 `write`、`list`、`delete`、`presign`、条件写（如果 OpenDAL 暴露）。

失败提示要具体：401/403（AK/权限/时钟）、404（bucket/region）、`RequestTimeTooSkewed`（本机时间）、TLS（证书/代理）、endpoint 寻址。

#### 远端目录布局

```
mdstudio/v1/ws/<workspace_id>/
  meta.json                         # 工作区名、schema、创建时间（写一次）
  devices/<device_id>.json          # 每设备 manifest 分片（单写者）
  docs/<doc_id>/<rev>.md            # 不可变 revision
  assets/<blake3>.<ext>             # 不可变，内容寻址
```

- `workspace_id`：ULID，本地首次创建 vault 时生成；同一 vault 的所有设备共享。
- `device_id`：随机 UUID，不包含硬件信息；每台设备一个。
- `doc_id`：ULID；文档重命名不变。
- `rev`：ULID；每次内容变化生成，单调可排序。
- `assets`：按内容 hash 去重；扩展名只用于 MIME/下载，不参与 key 唯一性。
- 不在远端存 SQLite、历史、回收站、草稿。

**为什么远端不是“直接可读的 Markdown 目录”**

- 冲突时需要保留多个 revision；
- 删除需要 tombstone；
- 资产需要去重；
- 直接覆盖 `notes/foo.md` 会在并发时静默丢内容。

**P2 可选 Mirror 模式**：额外写一份 `mirror/notes/foo.md`（最新内容，非权威），方便用户在桶里直接浏览；代价是双写和一致性，不作为 v1。

### 7.3 凭据与密钥

**威胁模型**：WebView 里的 XSS 不能直接读到 AK/SK；拿到数据库/日志的人不能还原密钥；设备丢失时密钥不随明文备份泄漏。

**原则**

1. AK/SK **只存在 Rust 层**；前端只持有 `profile_id`。
2. 所有网络请求在 Rust 发起；不使用浏览器 `fetch` 直连对象存储（也避免 CORS）。
3. 日志、错误、遥测一律脱敏：不打印 Authorization、签名 query、presign URL、AK/SK。
4. 移动端优先 STS 临时凭证；静态 AK 是“高级/自担风险”选项。

**SecretStore 设计**

```rust
#[async_trait]
pub trait SecretStore: Send + Sync {
    async fn put(&self, key: &str, value: &[u8]) -> Result<()>;
    async fn get(&self, key: &str) -> Result<Option<Vec<u8>>>;
    async fn delete(&self, key: &str) -> Result<()>;
}
```

| 平台 | 实现 |
|---|---|
| Windows | Credential Manager（`keyring` 4.x） |
| macOS | Keychain（`keyring`） |
| Linux | Secret Service（`keyring`；无桌面密钥环时提示） |
| iOS | Keychain（`keyring-core` + Apple store，或自写 Swift 插件） |
| Android | Keystore + EncryptedSharedPreferences（`keyring-core` + Android store，或自写 Kotlin 插件） |

**Stronghold 的角色**

- 用一个 Stronghold vault 统一存多个 profile 的 AK/SK、STS refresh token。
- Stronghold 本身是“口令加密容器”，**不能替代系统钥匙串**：主密钥/解锁口令仍要放 Keychain/Keystore，或每次启动让用户输入。
- 五端都支持（[Stronghold 插件](https://tauri.app/plugin/stronghold/)），适合 v1 统一实现。

**v1 落地顺序**

1. 桌面：Stronghold + `keyring` 保存随机主密钥；首次创建 vault 时生成。
2. 移动：先做“应用解锁口令”（用户输入），Stronghold 解锁；P1 再接 Keychain/Keystore 免密。
3. 如果用户不信任本地存储：提供“每次启动输入口令”，不落盘。

**静态 AK vs STS**

| 方式 | 优点 | 缺点 | 建议 |
|---|---|---|---|
| 静态 AK/SK | 无需服务端，配置简单 | 长期凭证，泄漏后果大 | 仅限个人桶 + 最小权限 RAM 子账号；UI 明确警告 |
| STS 临时凭证 | 短有效期，可收窄 prefix | 需要可信的 token 交换端点 | P1；移动端优先 |
| 预签名 URL | 单对象、短时 | 不能 list/同步；易泄漏 | 仅用于分享单文件，不作为同步通道 |

**桶策略（概念示例）**

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
      "Resource": "arn:aws:s3:::my-notes/mdstudio/v1/ws/<ws_id>/*"
    },
    {
      "Effect": "Allow",
      "Action": ["s3:ListBucket"],
      "Resource": "arn:aws:s3:::my-notes",
      "Condition": {
        "StringLike": { "s3:prefix": ["mdstudio/v1/ws/<ws_id>/*"] }
      }
    }
  ]
}
```

OSS 的 RAM policy 语法不同，但原则相同：**只授一个 workspace 前缀的 Get/Put/List/Delete；不给桶管理权限。**

### 7.4 同步协议

#### 设计原则

1. **本地优先**：没有远端也能完整工作；同步是后台能力。
2. **内容不可变**：revision 一旦上传就不覆盖；冲突时两个 revision 都保留。
3. **单写者分片**：每台设备只写自己的 `devices/<device_id>.json`，不需要 CAS/锁。
4. **确定性合并**：HLC + device_id tie-break；所有设备看到相同顺序。
5. **冲突可见**：文本冲突不静默 LWW；生成冲突副本或让用户选择。
6. **幂等**：重复上传/重复同步不产生副作用。
7. **删除有墓碑**：防止旧设备把已删除文档“复活”。

#### 数据模型

```ts
type Hlc = string; // "physical_ms-counter-device_id"，可按字典序比较

interface Entry {
  kind: 'doc' | 'asset';
  docId?: string;       // doc
  path: string;         // vault 相对路径
  rev: string;          // doc revision ULID；asset 用 hash
  hash: string;         // blake3:...
  size: number;
  hlc: Hlc;
  deleted: boolean;
  deletedAt?: string;
}

interface DeviceShard {
  schema: 1;
  deviceId: string;
  workspaceId: string;
  updatedAt: string;
  entries: Record<string, Entry>; // key: "doc:<doc_id>" / "asset:<path>"
}

// 本地索引记录比远端 Entry 多两个字段；远端不需要 baseRev
interface LocalEntry extends Entry {
  baseRev?: string;   // 上次同步到的远端 rev
  dirty: boolean;     // documents.rev != baseRev，或 outbox 有待处理操作
}
```

**定义清楚**

- `l.baseRev` 是**本设备上次看到的远端 rev**；不是本地最新 rev。
- `local_dirty(l)`：`l.rev != l.baseRev`，或 outbox 中存在该 doc 的未完成操作。
- `remote` 条目没有 `baseRev`；不要从远端 shard 读取这个字段。
- `hash` 用 **BLAKE3**，不用 ETag：OSS ETag 大写/分片算法不同，S3 SSE-KMS 也可能变。
- `hlc` 用 `uhlc` crate 或 30 行实现；收到远端 HLC 时推进本地时钟，处理时钟回拨。
- `rev` 用 ULID；同一毫秒内单调。
- `path` 是展示/落盘位置，不是主键；`doc_id` 才是身份，重命名只改 `path`。

#### 设备分片示例

```json
{
  "schema": 1,
  "deviceId": "01J8Z3K6V9YQ4B7N2R5T8W1X0C",
  "workspaceId": "01J8Z3K6V9YQ4B7N2R5T8W1X0D",
  "updatedAt": "2026-12-06T07:30:12.345Z",
  "entries": {
    "doc:01J8Z4A2M3N4P5Q6R7S8T9V0W1": {
      "kind": "doc",
      "docId": "01J8Z4A2M3N4P5Q6R7S8T9V0W1",
      "path": "notes/design.md",
      "rev": "01J8Z5B3N4P5Q6R7S8T9V0W1X2",
      "hash": "blake3:9f2c...",
      "size": 18342,
      "hlc": "0000019b1c2d3e4f-0003-01J8Z3K6",
      "deleted": false
    },
    "asset:assets/2026/12/9f2c-diagram.png": {
      "kind": "asset",
      "path": "assets/2026/12/9f2c-diagram.png",
      "rev": "blake3:9f2c...",
      "hash": "blake3:9f2c...",
      "size": 88213,
      "hlc": "0000019b1c2d3e50-0001-01J8Z3K6",
      "deleted": false
    }
  }
}
```

**分片里放什么？**

- 只放“最后一次修改由本设备负责”的条目，以及本设备创建的 tombstone。
- 不是全量目录；全量由所有设备分片合并得到。
- 这样分片不会无限膨胀；一台设备长期不编辑，分片很小。
- 新设备第一次同步：读所有分片 + 合并；不需要“主 manifest”。

**代价**：同步时要 list/read 所有设备分片。个人应用设备数通常 2–5 台，完全可接受；上百台设备才需要再加 `manifest.json` 缓存（P2）。

#### 同步算法

```text
sync(profile):
  ensure_remote_layout()
  shards = list("devices/") -> read each JSON
  remote = merge_by_hlc(shards)
  local = index.all_entries()

  for key in union(local, remote):
    l: LocalEntry = local.get(key); r = remote.get(key)

    if !l && r && !r.deleted:
      download(r)                       # 新设备首次拉取
    else if !l && r && r.deleted:
      record_tombstone(r)               # 本地没有，但远端已删除；记下，避免再上传
    else if l && !r:
      upload(l)                         # 本地新建/远端从未有
    else if l.deleted && !r.deleted:
      if l.hlc > r.hlc: upload_tombstone(l)
      else: undelete_local(r)           # 远端更新过，以远端为准
    else if !l.deleted && r.deleted:
      if local_dirty(l): conflict_delete(l, r)
      else: delete_local(l)
    else if l.deleted && r.deleted:
      update_base_rev(l, r.rev)         # 双方都已删除
    else if l.hash == r.hash:
      update_base_rev(l, r.rev)         # 已一致
    else if !local_dirty(l):
      download(r)                       # 本地没改，快进
    else if r.rev == l.baseRev:
      upload(l)                         # 远端没变，本地新版本
    else:
      conflict(l, r)                    # 双方都改

  upload all pending docs/assets (idempotent)
  write_own_shard(entries owned by this device + tombstones)
  update last_sync
```

**关键点**

- **先读后写**：拉取远端分片后再决定；不要拿本地状态直接覆盖。
- **baseRev 只在成功对齐后更新**：下载/上传成功后写 `baseRev = r.rev`；不要在开始上传时就更新，否则失败会被误判为“远端没变”。
- **revision 先传，分片后写**：分片指向的 blob 必须已经存在；否则其他设备 404。
- **失败重试**：分片写失败不影响已上传的 revision；下次重写。
- **单写者**：本设备分片只由本设备写；即使两个线程同时同步，也用进程内 mutex 串行。

#### 冲突处理

**检测**

- 本地 `dirty` 且 `remote.rev != local.base_rev` 且 `remote.hash != local.hash`。
- 删除冲突单独处理（见上）。

**三方合并**

```
base   = 本地保存的 base_rev 对应内容
ours   = 当前本地内容
theirs = 远端 revision 内容
```

- 文本：按行做 diff3（Rust 侧可用 `diffy` 或 `similar` 实现）；无冲突 → 生成合并 revision，保存并上传；有冲突 → 冲突副本。
- 表格/代码块按普通文本处理；不做结构化合并。
- 二进制/资产：不合并，保留双方，冲突副本引用本地版本。
- 合并结果必须重新计算 hash；如果与 ours 相同，只更新 base_rev。

**冲突副本命名**

```
<stem> (conflict <device_name> <yyyy-MM-dd HHmm>).md
```

- 放在同目录；避免覆盖已有文件（追加序号）。
- 原文件保留“本地版本”或“远端版本”（由用户选择；默认保留本地，远端另存副本）。
- 冲突记录写入 `conflicts` 表；UI 顶部 banner 常驻，直到用户处理。

**用户选项**

| 选项 | 行为 |
|---|---|
| 保留本地 | 本地为准，远端版本另存冲突副本；更新 base_rev 后下次上传 |
| 使用远端 | 覆盖本地；本地版本先存历史 |
| 合并 | 打开三方合并视图；无冲突自动合并 |
| 两者都保留 | 原文件保留本地，远端另存副本 |
| 稍后处理 | 不阻塞其他文件同步；banner 常驻 |

#### 删除与 GC

- 删除产生 tombstone（`deleted:true`），保留 **180 天**；防止离线设备复活。
- 180 天后从设备分片清除；同时清理无引用 revision/assets（可选，按成本策略）。
- 本地回收站 30 天；历史 50 版。
- 远端 revision 保留 90 天（用于冲突/恢复），之后可 GC；被分片引用的不能删。
- 桶建议开启版本控制 + 生命周期；应用不假设版本控制一定开启。

#### 离线队列与重试

```sql
CREATE TABLE outbox (
  id INTEGER PRIMARY KEY,
  doc_id TEXT NOT NULL,
  rev TEXT NOT NULL,
  base_rev TEXT,
  hash TEXT NOT NULL,
  op TEXT NOT NULL,              -- put | delete
  attempts INTEGER NOT NULL DEFAULT 0,
  next_at INTEGER NOT NULL,
  last_error TEXT
);
```

- 保存成功即入队；上传成功删除。
- 退避：1s、2s、4s、8s… 上限 5min，加 ±20% jitter。
- 401：刷新 STS/重新解锁一次；仍失败则暂停并提示。
- 403：不重试，提示权限/策略。
- 404（bucket/prefix）：不重试，提示配置。
- 409/412：进入冲突流程。
- 5xx/网络：重试。
- 同一文档的多个 outbox 记录合并为最新 rev；旧 rev 可不传（但历史会缺，按需保留）。

#### 同步触发与并发

- 启动后 3s（等 UI 就绪）。
- 保存后 5s 去抖。
- 前台每 60s；窗口重新聚焦时。
- 手动“立即同步”。
- 网络恢复（`online` 事件 + 失败后探测）。
- 同一 profile 同时只有一个 sync task；用 `Mutex<HashSet<ProfileId>>`。
- 切换 vault/退出前 flush 本地保存；不强制等待上传。

### 7.5 SQLite 索引

```sql
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE documents (
  doc_id      TEXT PRIMARY KEY,
  path        TEXT NOT NULL UNIQUE,
  rev         TEXT NOT NULL,
  base_rev    TEXT,
  hash        TEXT NOT NULL,
  size        INTEGER NOT NULL,
  mtime_ms    INTEGER NOT NULL,
  hlc         TEXT NOT NULL,
  deleted     INTEGER NOT NULL DEFAULT 0,
  updated_at  TEXT NOT NULL
);

CREATE TABLE revisions (
  doc_id   TEXT NOT NULL,
  rev      TEXT NOT NULL,
  hash     TEXT NOT NULL,
  size     INTEGER NOT NULL,
  content  BLOB,                 -- 可选；大文件不存，靠 history 文件
  created_at TEXT NOT NULL,
  PRIMARY KEY (doc_id, rev)
);

CREATE TABLE assets (
  path     TEXT PRIMARY KEY,
  hash     TEXT NOT NULL,
  size     INTEGER NOT NULL,
  mime     TEXT,
  hlc      TEXT NOT NULL
);

CREATE TABLE conflicts (
  id          INTEGER PRIMARY KEY,
  doc_id      TEXT NOT NULL,
  local_rev   TEXT NOT NULL,
  remote_rev  TEXT NOT NULL,
  remote_hash TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  resolved_at TEXT
);

CREATE TABLE drafts (
  doc_id     TEXT PRIMARY KEY,
  content    TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE sync_state (
  profile_id TEXT PRIMARY KEY,
  last_sync  TEXT,
  last_error TEXT
);

CREATE VIRTUAL TABLE docs_fts USING fts5(
  path, body,
  tokenize = 'trigram'
);
```

**FTS5 注意**

- `trigram` 对中文子串搜索友好，但索引更大；1–2 个字符的查询用 `LIKE` 兜底。
- `rusqlite` 的 `bundled` 是否启用 FTS5 取决于构建；启动时执行 `PRAGMA compile_options` 检查 `ENABLE_FTS5`。若没有，启用 `bundled-full` 或改用应用层搜索。
- `libsqlite3-sys` 的 bundled 交叉编译要在 Android 真机验证；失败则改用系统 SQLite，或退回 `tauri-plugin-sql`。iOS 暂缓，未来再验证。
- 索引在保存后增量更新；启动时对缺失文档做一次全量扫描。
- 搜索只索引正文纯文本，不索引 SVG/二进制。

**迁移**

- `PRAGMA user_version`；每个版本一个 SQL migration。
- 迁移失败：备份 DB，重建索引（文档仍在 vault，不丢）。

### 7.6 命令接口（Rust ↔ 前端）

```rust
// 前端只传 doc_id / 相对路径；系统对话框在 Rust 内打开
#[tauri::command] async fn vault_pick() -> Result<VaultInfo>;       // 内部弹文件夹选择器
#[tauri::command] async fn doc_read(doc_id: String) -> Result<DocPayload>;
#[tauri::command] async fn doc_save(doc_id: String, markdown: String, base_rev: String) -> Result<SaveResult>;
#[tauri::command] async fn doc_rename(doc_id: String, new_path: String) -> Result<()>;
#[tauri::command] async fn doc_delete(doc_id: String) -> Result<()>;
#[tauri::command] async fn doc_import() -> Result<Vec<ImportResult>>; // 内部弹文件选择器
#[tauri::command] async fn search(query: String, limit: usize) -> Result<Vec<SearchHit>>;

#[tauri::command] async fn storage_profile_save(profile: StorageProfileInput) -> Result<String>;
#[tauri::command] async fn storage_profile_test(id: String) -> Result<CapabilityReport>;
#[tauri::command] async fn sync_now(profile_id: String) -> Result<SyncReport>;
#[tauri::command] async fn sync_status() -> Result<SyncStatus>;

#[tauri::command] async fn export_html(doc_id: String, options: ExportOptions) -> Result<ExportResult>;
#[tauri::command] async fn export_zip(doc_ids: Vec<String>) -> Result<ExportResult>;
```

**路径安全**

- 前端永远不传绝对路径；Rust 用 `doc_id` 查索引得到路径。
- **打开/导入/导出对话框在 Rust 内弹**，路径只存在于 Rust；前端拿不到、也不能伪造 `vault_open("/")`。
- 自定义 asset 协议只接受 `doc_id + 相对路径`，canonicalize 后必须仍在 vault 内；拒绝 `..`、符号链接逃逸、Windows UNC/device path。
- 移动端导入的 `content://`/security-scoped URL 先复制进沙箱，再走 `doc_import` 的后续流程；不把原始 URI 当普通路径用。

### 7.7 容量、成本与性能

| 项 | 目标/策略 |
|---|---|
| 文档数 | 10,000 篇 / vault |
| 单文档 | 默认 5MB 上限；超过提示源码模式/拆分 |
| 资产 | 5GB 软上限；本地 LRU 缓存 2GB |
| 首次同步 | 1,000 篇 / 500MB 在 10Mbps 下 < 10 分钟（并发 4） |
| 增量同步 | 只传变化 blob；分片小；目标 < 2s |
| PUT 成本 | 不做逐键上传；400ms 去抖 + 5s 同步去抖 |
| LIST 成本 | 每次同步 list `devices/`（少量对象）；不分页扫全桶 |
| 分片上传 | >16MB 才分片；按 S3/OSS 不同参数；未完成分片 lifecycle 7 天清理 |
| 版本保留 | revision 90 天；tombstone 180 天；本地历史 50 版 |

**不要做的事**

- 不要每次保存都上传（请求成本和冲突窗口都大）。
- 不要把 SQLite/索引上传到桶里（多设备会打架）。
- 不要用 ETag 作为内容 hash。
- 不要在 OSS 上依赖 `If-Match`。

## 8. 安全与隐私

### 8.1 威胁模型

**信任边界**

- **可信**：应用二进制、Rust 后端、打包进应用的 JS/WASM。
- **不可信**：用户打开的 Markdown、图表源码、远程图片、同步下来的文档、桶里的对象、网络。
- **半可信**：本机其他进程、用户自己的桶配置。

| 威胁 | 入口 | 影响 | 对策 |
|---|---|---|---|
| XSS | Markdown 内嵌 HTML、链接、图片 | 读取本地数据/调用 IPC | 默认禁用原始 HTML；DOMPurify；CSP；IPC 最小权限 |
| SVG 注入 | Mermaid/Graphviz 输出 | 脚本执行、外链请求 | SVG allowlist 清洗；禁 `script/foreignObject/on*` |
| 路径穿越 | 自定义协议、导入、相对图片 | 读写 vault 外文件 | canonicalize + 前缀校验；拒绝 `..`/symlink 逃逸 |
| 云凭证泄漏 | 前端 XSS、日志、崩溃报告 | 桶被读写 | 密钥只在 Rust；Stronghold；日志脱敏；最小权限 |
| 恶意桶/中间人 | 自定义 endpoint、HTTP | 数据被篡改 | 默认 HTTPS；证书校验；可配置自签证书指纹（高级） |
| 供应链 | npm/crate 依赖 | 任意代码执行 | 锁文件、审计、Dependabot、签名发布、SBOM |
| 设备丢失 | 本地明文 | 笔记泄漏 | 依赖系统全盘加密；可选应用锁；P2 E2EE |
| 同步投毒 | 桶内恶意 shard | 覆盖/删除本地 | 校验 schema/hash；拒绝超限；冲突可见；备份 |

### 8.2 Markdown 与图表清洗

**原始 HTML 策略**

| 模式 | 行为 | 默认 |
|---|---|---|
| 安全模式 | 原始 HTML 转义为文本；只允许 `br/sub/sup/kbd/mark` 等安全行内标签 | ✅ |
| 兼容模式 | 原始 HTML 经 DOMPurify 清洗后渲染 | 用户显式开启（按 vault） |

- 即使兼容模式，也禁止 `script/iframe/object/embed/form/style`、`on*`、`javascript:`、`data:text/html`。
- 链接只允许 `http(s):`、`mailto:`、相对路径、`#anchor`；外链点击前确认，使用系统浏览器打开。
- 图片只允许 `https:`（点击后加载）、`data:image/*`（限大小）、vault 内相对路径；禁止 `file:`。
- Frontmatter 用安全 YAML schema 解析；限制 64KB；不执行自定义 tag。

**统一 SVG 清洗**

```ts
const ALLOWED_TAGS = [
  'svg','g','path','rect','circle','ellipse','line','polyline','polygon',
  'text','tspan','defs','marker','linearGradient','radialGradient','stop',
  'clipPath','mask','pattern','title','desc','style'
];
const ALLOWED_ATTR = [
  'd','x','y','x1','y1','x2','y2','cx','cy','r','rx','ry','width','height',
  'viewBox','preserveAspectRatio','transform','fill','fill-opacity','stroke',
  'stroke-width','stroke-opacity','stroke-dasharray','stroke-linecap',
  'stroke-linejoin','opacity','font-family','font-size','font-weight',
  'text-anchor','dominant-baseline','class','style','id','marker-end',
  'marker-start','clip-path','mask','points','offset','stop-color','stop-opacity'
];
```

- 用 DOMPurify 的 `USE_PROFILES: { svg: true, svgFilters: true }` 打底，再用 hook 做 allowlist。
- 禁止 `foreignObject`（Mermaid 已用 `htmlLabels:false` 规避）。
- 禁止 `href`/`xlink:href` 指向外部；允许同文档 `#id` 引用。
- `style` 属性中禁止 `url(`、`@import`、`expression(`、`behavior:`；只允许颜色/字体/描边等安全属性。
- 对 `<style>` 元素的文本也做 CSS 清洗（Mermaid 会输出内联样式）；不要只清洗属性。
- 清洗后再插入 DOM；清洗失败则显示源码块。

**自定义 asset 协议**

```rust
// 伪代码：mdasset://<doc_id>/<relative_path>
tauri::Builder::default()
    .register_uri_scheme_protocol("mdasset", |_app, request| {
        match serve_mdasset(request) {
            Ok(resp) => resp,
            Err(status) => http::Response::builder()
                .status(status)
                .body(Vec::new())
                .expect("static response"),
        }
    })

fn serve_mdasset(request: http::Request<Vec<u8>>) -> Result<http::Response<Vec<u8>>, u16> {
    let (doc_id, rel) = parse_mdasset_url(request.uri()).map_err(|_| 400)?;
    let doc = index.get(doc_id).map_err(|_| 404)?;
    let base = vault.root().join(doc.parent_dir());
    let path = base.join(rel).canonicalize().map_err(|_| 404)?;
    if !path.starts_with(vault.root()) { return Err(403); }
    let mime = mime_guess::from_path(&path).first_or_octet_stream();
    // 只允许图片/字体等白名单 MIME；不列目录
    Ok(http::Response::builder()
        .header("Content-Type", mime.as_ref())
        .header("Cache-Control", "private, max-age=3600")
        .header("X-Content-Type-Options", "nosniff")
        .body(std::fs::read(path).map_err(|_| 500)?)
        .expect("valid response"))
}
```

- 不用 Tauri `asset:` 的宽泛 scope；避免一次配置整个磁盘。
- 不返回目录列表；不跟随 symlink 到 vault 外。
- 响应加 `X-Content-Type-Options: nosniff`。

### 8.3 CSP

生产环境建议（Tauri `app.security.csp`）：

```json
{
  "default-src": "'self' ipc: http://ipc.localhost",
  "script-src": "'self' 'wasm-unsafe-eval'",
  "style-src": "'self' 'unsafe-inline'",
  "img-src": "'self' data: blob: mdasset: https:",
  "font-src": "'self' data:",
  "media-src": "'self' mdasset:",
  "connect-src": "'self' ipc: http://ipc.localhost",
  "worker-src": "'self' blob:",
  "frame-src": "'none'",
  "object-src": "'none'",
  "base-uri": "'none'",
  "form-action": "'none'"
}
```

说明：

- `'wasm-unsafe-eval'` 是 Graphviz WASM 需要；不要为了省事加 `'unsafe-eval'`。
- `style-src 'unsafe-inline'` 是 Mermaid/KaTeX 内联样式需要；配合 SVG 清洗，不把用户 HTML 直接插入主文档。
- `img-src https:` 允许远程图片；默认 UI 仍点击后加载，CSP 只是兜底。
- `connect-src` 不放开 `https:`：所有云请求走 Rust IPC，前端不需要直连。
- 默认 `frame-src 'none'`。如果启用 Mermaid `securityLevel:'sandbox'`，需要单独放宽（并做安全评审），不要为了一个可选项全局放开 iframe。
- 开发环境单独 CSP，允许 Vite HMR 的 `ws://localhost:*`；不要把 dev CSP 带到生产。
- 上线前用 `cargo tauri build` + 真实 WebView 检查 CSP violation，不要只看 dev。

### 8.4 密钥、日志与隐私

- **不记录**：文档正文、AK/SK、Authorization header、签名 query、presign URL、完整本地路径（可记录 vault 内相对路径）。
- **错误上报**：默认关闭；用户开启后只发匿名崩溃栈 + 版本/平台，不发文档内容。
- **本地日志**：滚动文件，7 天；用户可一键清空；导出诊断时自动脱敏。
- **剪贴板**：粘贴图片写入 assets；粘贴大文本不自动上传。
- **远程图片**：默认点击加载；`referrerpolicy="no-referrer"`；不自动请求，避免打开文档就泄露 IP。
- **E2EE**：v1 不做。远端依赖 TLS + 桶 SSE + 私有桶；如果用户要求“云厂商也看不到内容”，P2 加每 vault 口令 + XChaCha20-Poly1305，代价是去重/搜索/预览失效、密钥恢复困难。这个取舍必须在产品上明确，不能默认开启。

### 8.5 Tauri 能力最小化

- 前端只申请必要插件权限：`opener`（打开外链）、`os`（平台信息）；文件对话框、文件读写、网络、密钥全部走 Rust 内部。
- 不使用 `shell` 插件、不执行任意命令。
- Capability 分平台：
  - `desktop.json`：opener、updater、window-state；
  - `mobile.json`：opener、os；
  - `dialog` 与文件系统权限不授予前端（Rust 内部调用；Rust 直接 `std::fs`）。
- 自定义 command 只接受 `doc_id`/相对路径，不接受任意绝对路径。
- 敏感命令（保存存储连接、删除 vault、导出到外部路径）要求应用处于解锁状态，或触发一次系统确认；XSS 不能静默改存储配置/外传文件。
- 生产关闭 devtools；发布包不包含 source map（或仅上传私有符号表）。

### 8.6 供应链

- `pnpm-lock.yaml` + `Cargo.lock` 必须提交；CI 使用 `--frozen-lockfile` / `--locked`。
- CI：`cargo audit`、`cargo deny`（license/advisory）、`pnpm audit`；Dependabot 每周。
- 发布：GitHub Actions OIDC 签名/NOTES；Windows/macOS 代码签名；校验和 + SBOM（CycloneDX）。
- 第三方许可证：Mermaid MIT、Milkdown MIT、CodeMirror MIT、OpenDAL Apache-2.0、Tauri MIT/Apache-2.0、Graphviz EPL-1.0（WASM 分发需保留 NOTICE/source offer）。生成 `THIRD_PARTY_NOTICES.md`。

---

## 9. 跨端与平台适配

### 9.1 能力矩阵

| 能力 | Windows | macOS | Linux | Android | iOS |
|---|---|---|---|---|---|
| 任意文件夹 vault | ✅ | ✅ | ✅ | ❌ | ❌ |
| 文件选择/导入 | ✅ | ✅ | ✅ | ✅ 单文件 | ✅ 单文件 |
| 文件夹选择 | ✅ | ✅ | ✅ | ❌ 官方 | ❌ 官方 |
| `.md` 文件关联 | ✅ | ✅ | ✅ | ✅ | ✅ |
| 分享出去 | 系统菜单 | 系统菜单 | 系统菜单 | ✅ ACTION_SEND | ⚠️ 扩展 |
| 后台同步 | ✅ | ✅ | ✅ | ⚠️ 可选 | ⚠️ 受限 |
| 多窗口 | ✅ | ✅ | ✅ | ⚠️ 返回栈 | ⚠️ iPad |
| 托盘/全局快捷键 | ✅ | ✅ | ✅ | ❌ | ❌ |
| 自动更新 | ✅ | ✅ | ✅ | 商店/APK | App Store |
| 文件监听 | ✅ | ✅ | ✅ | 仅沙箱 | 仅沙箱 |

> iOS 列暂缓，仅保留未来参考；v1 只交付 Android 列。

### 9.2 移动端文件模型

> v1 只实现 Android；iOS 相关段落保留为未来参考。

**v1：沙箱资料库**

- 所有笔记在应用私有目录；文件树由 SQLite 索引 + 实际文件共同维护。
- 导入：
  1. `dialog.open` 选文件（Android 返回 `content://`，iOS 返回 security-scoped URL）；
  2. Rust 通过原生插件/平台 API 读取并复制到 `vault/notes/`；
  3. 同名冲突提示；
  4. 导入后建立索引。
- 导出：
  1. 选文档/文件夹；
  2. 写到 cache；
  3. 调系统分享/保存面板。
- “用其他应用打开”：`RunEvent::Opened` 收到 URL；Android 的 `content://` 先复制进沙箱再打开，不能直接 `std::fs::read`。

**P2：外部目录**

- Android：`tauri-plugin-android-fs` 31.x 提供 SAF tree/URI、持久权限、content 协议；集成前要验证：
  - 树形遍历性能；
  - 文件监听（SAF 没有 inotify，只能轮询/手动刷新）；
  - 重命名/删除的原子性；
  - Android 11+ 的分区存储限制。
- iOS：UIDocumentPicker + security-scoped bookmark（社区 `tauri-plugin-ios-bookmark` 0.1.x 或自写 Swift；前者采用度低，需自行维护/验证）；要处理 bookmark 失效、iCloud 占位文件下载、后台访问。
- 鸿蒙 ArkTS 壳：API 12+ 的 `DocumentSelectMode` 可选文件夹，配合 `fileShare.persistPermission` 做持久授权；但重启/升级/撤销授权都要验证，仍作为 Phase H 的 P1 项。
- 结论：外部目录不是“加个路径”那么简单，单独作为 P2 项目，不阻塞 v1。

### 9.3 文件关联与分享

**tauri.conf.json**

```json
{
  "bundle": {
    "fileAssociations": [
      {
        "ext": ["md", "markdown", "mdown"],
        "mimeType": "text/markdown",
        "role": "Editor",
        "rank": "Default",
        "name": "Markdown Document"
      }
    ]
  }
}
```

- Android 会生成 intent filter（默认 Send/SendMultiple/View）；iOS 生成 `CFBundleDocumentTypes`。
- 启动/运行中通过 `RunEvent::Opened { urls }` 接收；先存入 `OpenedUrls` state，前端启动后 `take_opened_urls()`，运行中发事件。
- 多文件打开：v1 只打开第一个，其余进最近列表/提示。

**分享**

- Android：`Intent.ACTION_SEND`，`type=text/markdown`，`EXTRA_STREAM` 用 `FileProvider` 暴露 cache 文件；微信/QQ 是否接受 `.md` 取决于对方，失败时提示“复制内容/导出 PDF”。
- iOS：`UIActivityViewController` 分享文件 URL；自定义 Share Extension 作为 P1（需要额外 target、App Group、签名）。
- 桌面：系统“在文件夹中显示/用默认应用打开”；不做系统分享菜单。

### 9.4 生命周期与后台

- **保存优先**：`WindowEvent::Focused(false)`、`RunEvent::Resumed`、页面 `visibilitychange`、移动端 `pause` 都触发 flush。
- **同步**：前台启动/恢复时同步；移动端不承诺后台定时同步。Android 可选 WorkManager（P2）；iOS 用 BGTaskScheduler 受限，不作为承诺。
- **文件监听**：桌面常驻；移动端只在应用前台监听沙箱（如果有必要），外部目录用刷新。
- **崩溃恢复**：启动时检查 `drafts` 和临时文件；提示恢复。

### 9.5 响应式 UI

| 断点 | 布局 |
|---|---|
| ≥ 1280px | 三栏：文件树 / 编辑器 / 大纲；可折叠 |
| 768–1279px | 两栏：文件树 / 编辑器；大纲抽屉 |
| < 768px | 单栏：资料库 ↔ 编辑器；底部工具栏；全屏预览 |

- 桌面保留标签页/最近文件；移动用列表 + 返回栈。
- 触控目标 ≥ 44×44px；hover 仅作为增强，不作为唯一发现方式。
- 移动键盘：`visualViewport` 监听高度变化；底部工具栏 `position: sticky` + `padding-bottom`；不要用 `100vh`。
- 横屏手机：隐藏底部大工具栏，保留紧凑格式条。

### 9.6 桌面集成

- 单实例：第二次打开文件时聚焦已有窗口并打开文档（Windows `FindWindowW`/mutex；macOS `RunEvent::Opened`；Linux 单实例插件）。
- 窗口状态：记住大小/位置/最大化；多显示器越界修正。
- 最近文件：系统 Jump List/Recent Documents（P2）。
- 菜单：File/Edit/View/Help；快捷键与命令面板一致。
- 自动更新：`tauri-plugin-updater` + 签名 manifest；Beta 通道。
- 托盘：v1 不做；P2 可加“快速新建/剪藏”。

### 9.7 快捷键（桌面）

| 快捷键 | 动作 |
|---|---|
| `Ctrl/Cmd+N` | 新建 |
| `Ctrl/Cmd+O` | 打开文件/vault |
| `Ctrl/Cmd+S` | 立即保存 |
| `Ctrl/Cmd+Shift+S` | 另存为 |
| `Ctrl/Cmd+P` | 命令面板 / 快速打开 |
| `Ctrl/Cmd+Shift+F` | 全局搜索 |
| `Ctrl/Cmd+F` | 当前文档查找 |
| `Ctrl/Cmd+B/I` | 加粗/斜体 |
| `Ctrl/Cmd+K` | 插入链接 |
| `Ctrl/Cmd+Shift+V` | 粘贴为纯文本 |
| `Ctrl/Cmd+\\` | 切换源码/渲染 |
| `F11` / `Ctrl+Cmd+F` | 全屏/专注模式 |

移动端不绑定物理快捷键；外接键盘可选支持。

### 9.8 HarmonyOS（暂缓）

| 项 | 结论 |
|---|---|
| 当前决策 | **暂缓，不纳入 v1**；移动端只做 Android |
| 原因 | **HarmonyOS NEXT 不运行 Android APK**；Tauri `feat/open-harmony` 停在 2.11.5、官方无 ETA；HAP 签名/上架是独立工程 |
| 未来方案 | 若重启，建议 ArkTS `UIAbility` + ArkWeb 复用 Web 编辑器；基线 HarmonyOS 6.0+（M132） |
| 调研 | 完整版本、文件、存储、Phase H 清单见 [HARMONYOS.md](HARMONYOS.md) |

> “鸿蒙能跑 Android”只适用于 HarmonyOS 4.x 及更早的 AOSP 兼容版本；HarmonyOS NEXT（5/6）不运行 APK。第三方兼容层（如卓易通）不属于官方支持，不作为产品方案。

---

## 10. 性能与可靠性

### 10.1 性能预算

| 指标 | 桌面目标 | 手机目标 | 备注 |
|---|---|---|---|
| 冷启动到可交互 | < 2.0s | < 3.0s | 不含首次索引 |
| 打开 100KB 文档 | < 300ms | < 800ms | 源码模式 |
| 打开 1MB 文档 | < 1.5s | < 3.0s | 默认源码模式 |
| 按键到绘制 | < 50ms P95 | < 80ms P95 | 不含 IME 组合 |
| 保存 100KB | < 100ms | < 250ms | 含 fsync |
| 搜索 10k 文档 | < 100ms | < 250ms | FTS5 |
| 图表渲染（常见） | < 1s | < 2s | 缓存命中 < 50ms |
| 增量同步 | < 2s | < 5s | 1 个文档变化 |
| 内存占用 | < 300MB | < 200MB | 10 篇中型文档 |
| 安装包 | 15–25MB | 20–30MB | 含 Mermaid/Graphviz/KaTeX 运行时，不含用户数据 |

### 10.2 大文档策略

- 源码模式：CM6 虚拟滚动，1MB 可接受；超过 5MB 提示拆分。
- 渲染模式：默认阈值 300KB / 2,000 块；超过提示“使用源码模式”或“只读预览”。
- 图片：懒加载 + 缩略图（P1）；不要一次性解码所有图片。
- 图表：只渲染视口；缓存；移动端降低 maxEdges。
- 文件树：虚拟列表；不要递归渲染整棵树。
- 搜索：FTS5 增量索引；启动不阻塞首屏。

### 10.3 可靠性

| 风险 | 措施 |
|---|---|
| 写到一半崩溃 | 临时文件 + fsync + 原子替换；启动恢复临时文件 |
| 数据库损坏 | WAL；定期 `VACUUM INTO` 备份；可从 vault 重建 |
| 同步中断 | revision 不可变；分片最后写；重试幂等 |
| 下载损坏 | 校验 BLAKE3；不匹配则重试/报错，不落盘 |
| 冲突覆盖 | 三方合并 + 冲突副本；绝不静默 LWW 正文 |
| 桶被误删 | 建议开启版本控制；本地保留历史；导出备份 |
| 移动端被杀 | 保存去抖 + 页面隐藏 flush；草稿表 |
| 磁盘满 | 保存前检查空间；失败提示；不删旧版本 |

### 10.4 可观测性

- 本地性能标记：启动、打开、保存、渲染、同步耗时；只存本地。
- 同步诊断面板：最近错误、重试次数、远端 shard 列表、capability 报告；导出时脱敏。
- 崩溃日志：Rust `tracing` + 前端 `window.onerror`；滚动文件。
- 不做默认遥测；用户可选匿名统计。

---

## 11. 测试与验收

### 11.1 测试金字塔

| 层 | 内容 | 工具 |
|---|---|---|
| 单元 | Markdown 解析/序列化、HLC、路径校验、hash、冲突合并 | Vitest / cargo test |
| 组件 | 编辑器模式切换、图表节点、错误卡片、工具栏 | Vitest + Testing Library |
| 集成 | Rust 命令 + SQLite + 本地 vault；OpenDAL + MinIO | cargo test + testcontainers/MinIO |
| E2E | 桌面打开/编辑/保存/搜索/同步；移动导入/分享 | Playwright（Web）/ Tauri WebDriver / Appium |
| 安全 | XSS/SVG/DOT 样本、CSP、密钥泄漏 | 自建 corpus + Playwright |
| 性能 | 1MB 文档、100 图、10k 文件、同步 | criterion / Playwright trace |
| 兼容 | WKWebView、Android WebView、WebKitGTK | 真机/云真机 |

### 11.2 Markdown 往返测试

- 语料：
  - CommonMark 0.31.2 规范示例；
  - GFM 规范示例；
  - 20 篇真实中文文档（标题、表格、任务列表、脚注、数学、HTML、嵌套列表、代码围栏）；
  - 恶意/畸形文档（未闭合围栏、超长行、嵌套引用）。
- 断言：
  - 语义 AST 等价（忽略空白/属性顺序）；
  - 未知节点不丢失；
  - 序列化幂等（第二次序列化不再变化）；
  - 不产生 `undefined`/`[object Object]`。
- 字节级 diff 只做报告，不作为失败条件（格式化是预期行为）。

### 11.3 同步测试

- 模拟 2–5 台设备、随机编辑/删除/重命名/离线/时钟偏移。
- 属性：
  - 无数据丢失：任何已保存 revision 要么在本地，要么在远端，要么在冲突副本；
  - 收敛：所有设备最终看到相同 hash（除未解决冲突）；
  - 幂等：重复同步不产生新 revision；
  - 删除不复活（在 tombstone 期内）。
- 故障注入：上传中断、分片写失败、下载 500、412/403、桶权限变化。
- 真实后端：MinIO（CI）、AWS S3（nightly）、阿里云 OSS（nightly，独立测试桶）。

### 11.4 图表测试

- 10 个 Mermaid 图 + 10 个 DOT 图，快照对比（规范化 ID/时间）。
- 安全样本：`<script>`、`onload`、`javascript:`、`foreignObject`、`image=`、`href=`、超大图。
- 降级：禁用 WASM、旧 WebView UA、超时、内存不足。
- 视觉回归：Playwright 截图，浅色/深色/手机宽度。

### 11.5 移动端测试矩阵

| 平台 | 设备/版本 | 重点 |
|---|---|---|
| iOS / iPadOS | 暂缓 | 未来参考 |
| Android | Pixel 6/8，Android 12/14/16 | WebView 版本、IME、返回键、SAF 导入 |
| Android 低端 | 4GB RAM，Android 10 | 启动、内存、图表降级 |
| 桌面 | Windows 10/11、macOS 14/15、Ubuntu 22.04 | WebView2/WKWebView/WebKitGTK |

### 11.6 验收清单（v1）

- [ ] 三端安装/启动；文件关联可用。
- [ ] 打开/编辑/保存 100KB、1MB 文档；崩溃后可恢复。
- [ ] 源码/渲染模式切换，CommonMark/GFM 语料语义往返 100%。
- [ ] Mermaid/DOT 离线渲染；错误不崩溃；旧 WebView 降级。
- [ ] 本地 vault 外部修改可检测；冲突提示。
- [ ] S3（MinIO/AWS）+ OSS 连接测试；同步 1k 文件。
- [ ] 两设备离线编辑同一文档，冲突副本生成；无静默覆盖。
- [ ] XSS/SVG 安全集 0 成功；日志 0 明文密钥。
- [ ] Windows/macOS/Linux 安装包可安装/卸载；Android APK 可侧载。iOS/HarmonyOS 不在 v1 验收范围。
- [ ] 性能达到 §10.1 预算的 80% 以上。

---

## 12. 打包、发布与 CI

### 12.1 桌面

| 平台 | 产物 | 说明 |
|---|---|---|
| Windows | NSIS `.exe` + MSI | 代码签名（EV/OV）减少 SmartScreen；WebView2 自包含/引导安装 |
| macOS | `.dmg`（arm64 + x64，或 universal） | Developer ID 签名 + notarization；最低 macOS 12+（建议） |
| Linux | `.AppImage` + `.deb` | WebKitGTK 4.1；Ubuntu 22.04+ |

- Windows 用 MSVC 构建，避免 MinGW 构建的 `WebView2Loader.dll` 同目录依赖问题。
- macOS 通用包体积大；可分别发 arm64/x64，或 universal。
- Linux AppImage 体积较大（WebKit 依赖），可接受；提供 deb 作为替代。

### 12.2 Android

- `tauri android build --apk` / `--aab`。
- `minSdk` 建议 29（Android 10）；`targetSdk` 跟随 Tauri 模板/Play 要求。
- 签名：本地/CI keystore；Play App Signing。
- AAB 用于 Play；APK 用于内测/侧载。
- 权限：网络、文件选择（SAF 不需要存储权限）；不要 `MANAGE_EXTERNAL_STORAGE`。
- WebView 版本检查：启动时读取 UA/特性；< 121 提示升级 Android System WebView。

### 12.3 iOS（暂缓，未来参考）

- 必须 macOS + Xcode + Apple Developer 账号。
- 产物：`.ipa`（App Store/Ad Hoc/Enterprise）、TestFlight。
- 部署目标按 Q2 决策设为 **iOS 17.4+**（Mermaid 12 的 ES2024 基线）；低于此版本图表降级。
- `Info.plist`：
  - `CFBundleDocumentTypes`（Tauri 生成）；
  - 可选 `UIFileSharingEnabled`/`LSSupportsOpeningDocumentsInPlace`；
  - `ITSAppUsesNonExemptEncryption`（如只用系统 TLS，通常 false，需按实际填写）。
- App Store 风险：
  - **4.2 Minimum Functionality**：不能是纯网页套壳；本产品有本地文件、离线编辑、文件关联、图表渲染，属于文档编辑器，风险可控但仍需精心准备审核说明。
  - **2.5.2**：不能下载可执行代码改变功能；所有 JS/WASM 必须随包分发，不做远程热更新。
  - 移动端不做 OTA 自更新；走 App Store/TestFlight。
- 审核周期预留 4–6 周（首次）。

### 12.4 CI 矩阵

```yaml
# 概念矩阵
desktop:
  - windows-latest   # NSIS/MSI
  - macos-14         # DMG arm64；可选 x64
  - ubuntu-22.04     # AppImage/deb
android:
  - ubuntu-latest    # JDK 21 + Android SDK/NDK；APK/AAB
# ios: 暂缓（未来再加 macos-14 + Xcode）
# harmonyos: 暂缓（未来另需 DevEco/hvigor + OHOS SDK）
```

**流水线**

1. `pnpm install --frozen-lockfile`；`pnpm lint`、`pnpm test`、`pnpm build`。
2. `cargo fmt --check`、`cargo clippy -- -D warnings`、`cargo test`。
3. `cargo audit` / `cargo deny`；`pnpm audit`（允许已知例外清单）。
4. `tauri build`（桌面矩阵）。
5. Android：`tauri android build`；上传 APK/AAB。
6. iOS / HarmonyOS：v1 暂缓；不跑对应流水线。
7. 产物上传 GitHub Actions artifacts；tag 创建 GitHub Release。
8. 生成 `SHA256SUMS`、SBOM、`THIRD_PARTY_NOTICES.md`。

**签名 secrets**

- `TAURI_SIGNING_PRIVATE_KEY`（updater）
- `ANDROID_KEYSTORE`、`ANDROID_KEYSTORE_PASSWORD`、`ANDROID_KEY_ALIAS`、`ANDROID_KEY_PASSWORD`
- Windows `WINDOWS_CERTIFICATE`/`WINDOWS_CERTIFICATE_PASSWORD`（如有）
- iOS 的 Apple secrets 暂缓，不纳入 v1

### 12.5 更新策略

| 平台 | 更新方式 |
|---|---|
| Windows/macOS/Linux | Tauri updater，签名 manifest；Beta/Stable 通道 |
| Android | Google Play/国内商店；侧载 APK 手动更新 |
| iOS | 暂缓，未来 App Store/TestFlight |

- 桌面 updater 必须校验签名；失败不安装。
- 移动端不检查/不下载可执行更新；只提示“去商店更新”。

### 12.6 HarmonyOS（暂缓）

- v1 不构建 HAP、不接 AppGallery；避免维护 Tauri OHOS fork。
- 未来若重启：ArkTS 壳 HAP + AGC 签名，细节见 [HARMONYOS.md](HARMONYOS.md)。
- **HarmonyOS NEXT 不能运行 Android APK**，不能用 Android 包替代鸿蒙包。

### 12.7 版本与发布节奏

- SemVer：`MAJOR.MINOR.PATCH`；数据库 schema 单独 `user_version`。
- 每 2 周一个 beta；每 6–8 周 stable。
- 发布前：回归清单、迁移测试（旧 DB/旧文档）、签名验证、安装/卸载测试。

## 13. 里程碑与工作量

### 13.1 Phase 0：技术验证（2–3 周，Go/No-Go）

| 任务 | 产出 | 通过标准 |
|---|---|---|
| Tauri 2.13 双端空壳 | Windows + Android 可安装 | 启动、文件关联、基础 IPC |
| 编辑器 IME | CM6 + Milkdown 在 Android 真机输入中文 | 200 字连续输入不丢组合、不跳光标；撤销正常 |
| 图表 | Mermaid + Graphviz 各 10 个样本 | 常见图 < 2s；错误不崩溃；旧 WebView 降级 |
| 存储 | OpenDAL 连 MinIO + OSS | put/get/list/delete；Android 可编译 |
| 本地索引 | rusqlite bundled + FTS5 | 建库/写入/搜索/重建；FTS5 可用 |
| 移动文件 | 导入、导出、文件关联、分享 | 从文件管理器/微信打开 `.md`；导出可被其他应用接收 |
| 安全 | XSS/SVG 样本 | 0 执行；CSP 无阻断 |

**Go/No-Go 规则**

- 如果 **Milkdown 在目标 Android WebView 上无法稳定输入**：
  - 方案 A：移动端 v1 只提供源码模式（CM6），渲染编辑仅桌面；
  - 方案 B：移动端改用 Vditor IR；
  - 方案 C：移动端改为 PWA/原生，重新评估 Tauri。
- 如果 **移动端外部文件夹是硬需求**：Phase 0 追加 SAF/bookmark spike；否则按沙箱资料库继续。
- 如果 **OpenDAL 在移动端编译/运行失败**：退回“桌面同步 + 移动只读缓存”，或改用平台原生 SDK（工作量增加）。

> Phase 0 的目的是**用最小代码证明最难的三件事**：移动端输入、图表性能、移动端文件边界。不要在这三件事没验证前写业务 UI。

### 13.2 Phase 1：桌面 MVP（5 周）

- Vault 选择、文件树、新建/重命名/删除、回收站。
- CM6 源码 + Milkdown 渲染编辑 + 模式切换/往返保护。
- GFM、表格、图片粘贴、KaTeX。
- Mermaid/Graphviz 节点、缓存、错误降级。
- SQLite 索引、搜索、最近文件。
- 自动保存、历史、崩溃恢复。
- HTML 导出、设置、主题。
- 验收：100KB/1MB 文档、CommonMark/GFM 语料。

### 13.3 Phase 2：同步（4 周）

- StorageProfile、连接测试、OpenDAL S3/OSS。
- Stronghold/Keychain 密钥。
- 设备分片、HLC、revision 上传/下载。
- 冲突检测/三方合并/冲突副本 UI。
- 离线队列、退避、同步状态。
- MinIO/AWS/OSS 集成测试；备份/zip。
- 验收：两设备离线编辑同一文档，无静默覆盖。

### 13.4 Phase 3：移动端（4 周）

- 响应式布局、底部工具栏、安全区、键盘。
- 沙箱 vault、导入/导出、文件关联、分享。
- 生命周期保存/恢复；移动端性能优化。
- 真机矩阵：Pixel 6/8、低端 Android（Android 10+，WebView ≥121）。
- 验收：从微信/文件管理器打开、编辑、分享回微信。

### 13.5 Phase 4：加固与发布（3 周）

- 安全审计：XSS/SVG/CSP/路径/密钥。
- 崩溃恢复/数据完整性演练。
- 桌面 + Android 打包、签名、安装/卸载测试。
- CI/CD、自动更新、SBOM、许可证。
- 文档、Beta、反馈渠道。
- iOS / HarmonyOS 暂缓，不纳入 v1 发布。

### 13.6 工作量估算

| 阶段 | 人周（1 人） | 说明 |
|---|---|---|
| Phase 0 | 3 | 桌面 + Android 环境 + spike |
| Phase 1 | 5 | 桌面 MVP |
| Phase 2 | 4 | 同步是难点 |
| Phase 3 | 4 | 移动适配/真机 |
| Phase 4 | 3 | 安全/打包/审核 |
| **合计** | **19 人周** | 桌面 + Android；不含 iOS/HarmonyOS 与 20% buffer |

- 2 人（1 Rust/全栈 + 1 前端）并行：约 **11–13 周**。
- 1 人全职：约 **5–6 个月**。
- **iOS / HarmonyOS 暂缓**：不计入 v1 工作量；未来另立项目评估。
- 设计/QA 兼职另计。
- 最大不确定性：Android IME/WebView、同步冲突边界；各预留 1 周 buffer。

### 13.7 关键路径

```
Phase 0 移动输入验证
  → Phase 1 编辑器/模式切换
    → Phase 2 同步协议/冲突
      → Phase 3 移动端集成
        → Phase 4 发布
```

iOS 签名/审核、HarmonyOS HAP 均暂缓；v1 只准备 Windows/macOS/Linux + Android 的签名与上架。

### 13.8 iOS / HarmonyOS（暂缓）

- v1 不做 iOS 与 HarmonyOS；保留设计与调研作为未来参考。
- 未来若重启：iOS 走 TestFlight/App Store；HarmonyOS 先做 ArkTS 壳 + ArkWeb 的 2 周 Phase H（见 [HARMONYOS.md](HARMONYOS.md)）。

---

## 14. 风险与对策

| # | 风险 | 概率/影响 | 触发信号 | 对策 |
|---|---|---|---|---|
| R1 | Android WebView IME/选区不稳定 | 高/高 | 组合输入丢字、光标跳、撤销错乱 | Phase 0 真机验证；移动端可降级源码模式/Vditor |
| R2 | “手机任意文件夹”是硬需求，Tauri 官方不满足 | 高/高 | 用户拒绝沙箱模型 | 先确认需求；P2 自研 SAF/bookmark 插件；或改原生/PWA |
| R3 | Markdown 往返丢格式 | 高/高 | 表格/HTML/脚注切换后变化 | 语义往返测试；raw_block 保留；模式切换前 diff；源码为真源 |
| R4 | Mermaid 主线程卡顿/内存 | 中/高 | 打开多图文档卡死 | 懒加载、串行队列、可见性渲染、maxEdges、缓存、降级 |
| R5 | OSS 与 S3 差异导致同步失败 | 中/高 | 403/签名/寻址/ETag 问题 | 原生 OSS service；MinIO+AWS+OSS 三套测试；不依赖 CAS；capability probe |
| R6 | 同步冲突导致数据丢失 | 中/致命 | 两端修改后内容消失 | 不可变 revision；冲突副本；三方合并；属性测试；备份 |
| R7 | Android 上架/签名/WebView 版本 | 中/高 | 安装失败、旧 WebView 白屏 | 提前签名测试；启动检查 WebView ≥121；提供源码块降级 |
| R8 | XSS/SVG 注入 | 中/高 | 文档打开即执行脚本 | 默认禁 HTML；DOMPurify allowlist；CSP；安全 corpus |
| R9 | 范围蔓延（协作/插件/双链） | 高/中 | 需求不断增加 | 非目标清单；阶段门禁；P2 排期 |
| R10 | 包体/性能不达标 | 中/中 | 首屏 >3s、图表 OOM | 代码分割；懒加载；预算；低端机测试 |
| R11 | Linux WebKitGTK 兼容性 | 中/中 | 编辑器渲染/输入异常 | Ubuntu 22.04 实机；降级；必要时限 Linux 功能 |
| R12 | 工期低估 | 高/中 | Phase 0/2 超时 | 20% buffer；Phase 0 失败即缩范围 |
| R13 | 误以为“Android 包能覆盖鸿蒙” | 高/中 | HarmonyOS NEXT 用户装不上 APK | 明确 v1 不支持鸿蒙；未来单独立项 ArkTS 壳 |

**最高优先级的三件事**

1. 移动端输入体验（决定产品是否成立）。
2. 同步冲突正确性（决定是否敢让用户存数据）。
3. 安全清洗（决定打开别人文档是否安全）。

---

## 15. 待决策事项

| # | 问题 | 选项 | 建议 | 影响 |
|---|---|---|---|---|
| Q1 | Android 是否必须编辑外部文件夹？ | 沙箱资料库 / SAF 插件 | **v1 沙箱**；外部目录 P2 | 若必须，工期 +3–5 周 |
| Q2 | 最低 iOS 版本？ | 17.4+ / 16 / 15 / 暂缓 | **v1 暂缓**，未来 17.4+ | 不纳入当前排期 |
| Q3 | iOS 分发方式？ | App Store / TestFlight / 企业分发 / 暂缓 | **v1 暂缓** | 不纳入当前排期 |
| Q4 | 是否需要 E2EE？ | 否 / 可选 / 默认 | **v1 否，P2 可选** | 影响去重、搜索、密钥恢复 |
| Q5 | 远端是否要“可直接浏览的 .md 镜像”？ | 否 / 是 | **v1 否**，P2 Mirror | 影响一致性与存储成本 |
| Q6 | 产品名/许可证？ | TBD | 暂用 MD Studio；MIT/Apache-2.0 待定 | 影响品牌/依赖许可证 |
| Q7 | 是否做多人协作？ | 否 / 未来 | **不做**；未来需 CRDT，文档模型会变 | 现在不要为协作设计过度 |
| Q8 | 是否支持 `.txt` 关联？ | 是 / 否 | **否**（太宽，易抢默认） | 影响文件关联体验 |
| Q9 | 是否内置 CJK 字体？ | 是 / 否 | **否**，用系统字体 | 包体 +10–30MB |
| Q10 | 首个发布平台优先级？ | Windows / macOS / Linux / Android | **Windows 先行**，桌面三端同发，Android 随后 | 影响 CI/测试资源 |
| Q11 | 鸿蒙是否纳入 v1？ | 是 / 否 / 未来 | **否**；HarmonyOS NEXT 不跑 APK，未来单独立项 | 影响范围与排期 |

> 当前只需确认 Q1（Android 外部目录）与 Q11（鸿蒙明确不做）；iOS 相关问题随项目暂缓。

---

## 16. 附录

### 16.1 为什么不是其他方案

| 方案 | 结论 | 原因 |
|---|---|---|
| Electron + React Native | 否 | 两套 UI/运行时，包体大，维护成本高 |
| Flutter | 否 | 移动体验好，但 Markdown WYSIWYG/ProseMirror 生态弱，桌面文件集成重写 |
| Capacitor | 否 | 移动成熟，但桌面壳弱；仍需两套 |
| Tauri 桌面 + PWA 手机 | 备选 | 零签名/更新快，但无文件关联/分享入口，iOS 文件访问更差 |
| 纯 Web（浏览器） | 否 | 无法可靠访问本地文件夹/文件关联，离线缓存不可控 |
| 原生双端（Swift/Kotlin） | 否 | 两套编辑器，成本过高；本项目核心是 Web 编辑器 |

### 16.2 存储方案对比

| 方案 | S3 | OSS | 移动端 | 结论 |
|---|---|---|---|---|
| **OpenDAL 0.59** | ✅ | ✅ 原生 service | 纯 Rust/rustls | **首选** |
| aws-sdk-s3 | ✅ | ⚠️ 仅 S3 兼容层 | aws-lc-rs/NDK 复杂，体积大 | 否 |
| object_store | ✅ | ❌ | 纯 Rust | 否（无 OSS） |
| aliyun-oss-rust-sdk | ❌ | ✅ | 成熟度/维护性不足 | 否 |
| 自研 HTTP 签名 | 工作量大 | 工作量大 | 可控 | 否 |

### 16.3 关键配置示例

**tauri.conf.json（片段）**

```json
{
  "productName": "MD Studio",
  "identifier": "com.example.mdstudio",
  "build": {
    "beforeDevCommand": "pnpm dev",
    "beforeBuildCommand": "pnpm build",
    "devUrl": "http://localhost:1420",
    "frontendDist": "../dist"
  },
  "app": {
    "security": {
      "csp": {
        "default-src": "'self' ipc: http://ipc.localhost",
        "script-src": "'self' 'wasm-unsafe-eval'",
        "style-src": "'self' 'unsafe-inline'",
        "img-src": "'self' data: blob: mdasset: https:",
        "font-src": "'self' data:",
        "connect-src": "'self' ipc: http://ipc.localhost",
        "worker-src": "'self' blob:",
        "frame-src": "'none'",
        "object-src": "'none'",
        "base-uri": "'none'"
      }
    }
  },
  "bundle": {
    "targets": "all",
    "fileAssociations": [
      {
        "ext": ["md", "markdown", "mdown"],
        "mimeType": "text/markdown",
        "role": "Editor",
        "rank": "Default"
      }
    ]
  }
}
```

**OpenDAL Cargo features**

```toml
[dependencies]
opendal = { version = "0.59.5", default-features = false, features = [
  "services-s3",
  "services-oss",
  "http-transport-reqwest-rustls",
  "executors-tokio",
  "layers-retry",
  "layers-timeout",
] }
```

**同步状态机（简化）**

```text
Idle
  ├─ trigger → Pulling
Pulling
  ├─ no remote changes → Pushing
  ├─ remote changes only → Downloading → Pushing
  ├─ both changed → Conflict → (resolve) → Pushing
  └─ error → Backoff → Idle
Pushing
  ├─ upload revisions → write device shard → Idle
  └─ error → Backoff → Idle
Conflict
  ├─ keep local / use remote / merge / keep both → Pushing
  └─ later → Idle (banner remains)
```

### 16.4 调研来源

> 访问日期：2026-12-06。版本以 crates.io / npm registry 与官方文档为准。  
> 调研方式：3 个子 Agent 覆盖「Tauri 移动端」「编辑器与图表」「存储与同步」；鸿蒙专题另由 2 个子 Agent 核查 Tauri OHOS 与 ArkWeb/文件/存储。主 Agent 复核关键版本/API 并收敛为本文档。

**Tauri / 跨端**

- Tauri crates.io：https://crates.io/crates/tauri
- Tauri 发布页：https://tauri.app/release/
- Tauri 2.12 公告：https://tauri.app/blog/tauri-2.12/
- 移动端文件关联：https://tauri.app/learn/mobile-file-associations/
- 移动端多窗口：https://tauri.app/learn/mobile-multiwindow/
- File System 插件：https://tauri.app/plugin/file-system/
- Dialog 插件：https://tauri.app/plugin/dialog/
- Opener 插件：https://tauri.app/plugin/opener/
- Updater 插件：https://tauri.app/plugin/updater/
- Stronghold 插件：https://tauri.app/plugin/stronghold/
- Capabilities：https://tauri.app/security/capabilities/
- CSP：https://tauri.app/security/csp/
- Asset protocol：https://tauri.app/security/asset-protocol/
- Google Play 分发：https://tauri.app/distribute/google-play/
- App Store 分发：https://tauri.app/distribute/app-store/
- GitHub Actions：https://tauri.app/distribute/pipelines/github/
- Android SAF 社区插件：https://crates.io/crates/tauri-plugin-android-fs
- iOS bookmark 社区插件：https://crates.io/crates/tauri-plugin-ios-bookmark
- 鸿蒙专题调研（本仓库）：[HARMONYOS.md](HARMONYOS.md)

**编辑器**

- Milkdown Crepe：https://www.npmjs.com/package/@milkdown/crepe
- Milkdown core：https://www.npmjs.com/package/@milkdown/core
- Milkdown GFM：https://www.npmjs.com/package/@milkdown/preset-gfm
- Milkdown 文档：https://milkdown.dev/
- CodeMirror：https://codemirror.net/
- `@codemirror/lang-markdown`：https://www.npmjs.com/package/@codemirror/lang-markdown
- Vditor：https://www.npmjs.com/package/vditor

**图表**

- Mermaid：https://www.npmjs.com/package/mermaid
- Mermaid Usage（安全级别/浏览器基线）：https://mermaid.js.org/config/usage.html
- Mermaid 配置 schema：https://mermaid.js.org/config/schema-docs/config.html
- `@hpcc-js/wasm`：https://hpcc-systems.github.io/hpcc-js-wasm/
- `@hpcc-js/wasm-graphviz`：https://www.npmjs.com/package/@hpcc-js/wasm-graphviz
- Graphviz `image` 属性（DOT 安全）：https://graphviz.org/docs/attrs/image/
- DOMPurify：https://github.com/cure53/DOMPurify

**存储与同步**

- OpenDAL：https://crates.io/crates/opendal
- OpenDAL OSS service：https://opendal.apache.org/docs/rust/opendal/services/struct.Oss.html
- OpenDAL S3 service：https://opendal.apache.org/docs/rust/opendal/services/struct.S3.html
- 阿里云 OSS 与 S3 兼容性：https://www.alibabacloud.com/help/zh/oss/developer-reference/compatibility-with-amazon-s3
- OSS 简单上传/forbid-overwrite：https://help.aliyun.com/zh/oss/user-guide/simple-upload-3
- AWS S3 条件写：https://docs.amazonaws.cn/zh_cn/AmazonS3/latest/userguide/conditional-writes.html
- SQLite FTS5：https://www.sqlite.org/fts5.html
- rusqlite：https://crates.io/crates/rusqlite

**分发/合规**

- Apple App Store 审核指南：https://developer.apple.com/app-store/review/guidelines/
- Tauri 签名（macOS/iOS/Android/Windows）：https://tauri.app/distribute/sign/macos/、https://tauri.app/distribute/sign/ios/、https://tauri.app/distribute/sign/android/、https://tauri.app/distribute/sign/windows/

### 16.5 术语

| 术语 | 含义 |
|---|---|
| Vault | 用户选择的笔记根目录 / 移动端应用资料库 |
| Revision | 一次内容保存生成的不可变版本，ULID |
| Base revision | 本设备上次同步到的远端版本，用于冲突检测 |
| Device shard | 每台设备单独写的 manifest 分片，单写者 |
| HLC | Hybrid Logical Clock，跨设备可排序的混合逻辑时钟 |
| Tombstone | 删除标记，防止旧设备复活已删文档 |
| WYSIWYG | 所见即所得；本文特指 Milkdown 渲染编辑 |
| IR | 即时渲染（Vditor 的术语），本文不作为主方案 |
| Raw block | schema 不认识的 Markdown 原文块，原样保留 |
| DOT | Graphviz 的图描述语言 |
| OpenHarmony | 开源鸿蒙基座；HarmonyOS NEXT 是其商用发行版，二者 ArkWeb 版本可能不同 |
| ArkWeb | HarmonyOS 的 Web 组件/内核，鸿蒙壳用它渲染前端 |
| HAP | HarmonyOS 应用包（`.hap`），由 DevEco/hvigor 构建、AGC 签名 |
| UIAbility | HarmonyOS 的应用入口/生命周期单元，鸿蒙壳由它承载 Web 与原生服务 |

### 16.6 文档维护

- Owner：架构/客户端负责人。
- 评审：产品、前端、Rust、QA、安全各 1 人。
- 更新触发：技术选型变化、Phase 0 结论、移动端文件模型变化、同步协议变更。
- 版本记录：
  - v0.1（2026-12-06）：初稿，完成三路调研与总体设计。

---

**一句话总结**

> 用 Tauri 2 做双端壳、Markdown 做唯一真源、Milkdown/CM6 做双模式编辑、Mermaid 主线程 + Graphviz WASM Worker 做图表、OpenDAL 统一 S3/OSS、用“不可变 revision + 设备分片 + HLC”做不依赖 CAS 的同步；移动端先接受“沙箱资料库 + 导入/导出”，把“任意文件夹”留到 P2。




