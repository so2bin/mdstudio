# MD Studio 鸿蒙（HarmonyOS / OpenHarmony）支持方案调研

> 版本：v0.3（2026-12-06）  
> 范围：只研究“如何支持鸿蒙”，不包含实现代码。  
> **当前产品决策：v1 移动端只做 Android；iOS 与 HarmonyOS 暂缓。** 本文保留为未来评估材料。  
> 重要：**HarmonyOS NEXT（5/6）不运行 Android APK**；Android-only 不代表支持鸿蒙。  
> 结论先行：未来若做鸿蒙，不建议押 Tauri `feat/open-harmony` 分支；推荐 ArkTS `UIAbility` + ArkWeb 复用 React/CM6/Milkdown，原生薄层用 ArkTS 重写。

---

## 0. 结论摘要

| 问题 | 结论 |
|---|---|
| 当前是否支持鸿蒙？ | **暂缓，不纳入 v1**；v1 移动端只做 Android。HarmonyOS NEXT 不运行 APK。 |
| Tauri 官方支持鸿蒙吗？ | **没有合并进 mainline**。`tauri-apps/tauri` 有 `feat/open-harmony` 分支，但停在 **2.11.5**、head 约 2026-07-30；mainline 已 **2.13.0**，官方明确“没有 ETA”。 |
| 能复用现有前端吗？ | **能，且这是最优解**。ArkWeb 加载同一份 React/Vite 产物，CodeMirror/Milkdown 不用重写；只替换 `invoke`/文件/分享等原生薄层。 |
| 能复用 Rust 吗？ | **可选**。确有必须复用的解析/同步逻辑时，用 `napi-ohos` 打成 `.so` 自带；不要为了复用而背 Tauri 2.11.5 的依赖债。 |
| 最低鸿蒙版本？ | **建议 HarmonyOS 6.0+（API 20+，ArkWeb M132）**。HarmonyOS 5.x 的 ArkWeb 通常对应 M114（以真机 UA 为准），Mermaid 12 要求 Chromium 121+，不兼容。 |
| 最大风险？ | ArkWeb 版本碎片、DOM storage 默认关闭、HAP 签名/上架、文件关联/分享要 ArkTS 补、Milkdown 在 ArkWeb 的 IME。 |
| 推荐路径？ | **B. ArkTS `UIAbility` + ArkWeb 壳**（v1）；A. Tauri OHOS 分支只在“愿意长期维护 fork”时考虑；C. Android APK 兼容层不可用于 HarmonyOS NEXT。 |
| 工作量？ | ArkTS 壳：约 **+10–16 人周**；Tauri 分支：约 **+6–9 人周 + 至少 1 人长期维护 fork**。 |

**一句话**：鸿蒙端不是“再加一个 Tauri 打包目标”，而是“用 ArkWeb 渲染同一套 Web 编辑器，再用 ArkTS 补一层原生壳”。Tauri 分支目前不足以承担 v1，但 Web 编辑器可以完整复用。

---

## 1. 版本与兼容性事实

### 1.1 Tauri 主线 vs 鸿蒙分支

| 项 | 状态（2026-12） | 说明 |
|---|---|---|
| Tauri mainline | **2.13.0**（2026-11-28） | 桌面/Android/iOS 使用；全树没有 OHOS 路径 |
| Tauri `feat/open-harmony` | **2.11.5**，head 约 2026-07-30 | 未合并 mainline；`wry` 0.56、`tao` 0.36、`cargo-mobile2` 0.22.4 同期停更 |
| 官方态度 | **“No ETA at all”** | issue #16694（2026-12-01）：要先恢复分支工作，而分支工作也没有 ETA |
| 社区移植 | `ohos-tauri`、`ohdev`、`openharmony-ability` | 有 cc-switch 2.11.5、TauriTavern 等案例；但真机覆盖有限，不能当生产保证 |
| OHOS Rust target | `aarch64-unknown-linux-ohos` | 需要 OHOS SDK/NDK、`CC_*`、linker、`RUSTFLAGS` 整套环境 |
| HAP 构建 | DevEco/hvigor + `hdc` | Tauri CLI 生成/编译 `.so`，HAP 由 hvigor 装配，AGC 证书/Profile 签名 |

**关键判断**：不能把“桌面 Tauri 2.13”与“鸿蒙 Tauri 2.11.5”当成同一个依赖树。两者需要双 Cargo 清单/独立 workspace 和两套锁文件；这本身就是长期维护成本。

**分支停更的证据**（截至 2026-12-06）：

- `feat/open-harmony` 的 head 停在 2026-07-30，`crates/tauri/Cargo.toml` 仍为 2.11.5；
- 同步 mainline 的 PR #16311 从 2026-10-16 起一直 open；
- 图标、安全区、平台配置、HAP 版本同步等修复 PR 未合；
- 官方 issue #16694 明确没有 ETA。

来源：[Tauri `feat/open-harmony`](https://github.com/tauri-apps/tauri/tree/feat/open-harmony)、[issue #16694](https://github.com/tauri-apps/tauri/issues/16694)、[PR #16311](https://github.com/tauri-apps/tauri/pull/16311)、[Eclipse Oniro 移植文章](https://newsroom.eclipse.org/eclipse-newsletter/2026/april/bridging-ecosystem-divide-bringing-ionic-and-tauri-openharmony)、[cc-switch 2.11.5 移植实录](https://jishuzhan.net/article/2089906520581357570)。

### 1.2 ArkWeb 内核与 Mermaid 兼容性

| 系统 | ArkWeb 内核 | Mermaid 12（Chromium 121+/ES2024） | 建议 |
|---|---|---|---|
| OpenHarmony 4.1–5.1 / HarmonyOS NEXT 5.x（API 11–18） | **Chromium M114** | ❌ 大概率不兼容 | 不支持，或用 Mermaid 11/预渲染 |
| HarmonyOS 6.0（API 20） | **M132**（默认；可切 M114） | ✅ 预期可用 | **推荐基线** |
| OpenHarmony 7.0 Beta1（2026-06） | **M144** | ✅ | 可用 |

> 说明：上表是 OpenHarmony/ArkWeb 文档的对应关系；HarmonyOS 商用版具体内核以真机 `navigator.userAgent` 为准。HarmonyOS 5.x 用户量仍大，这是产品必须面对的分叉。

**影响**：

- 若基线定 **HarmonyOS 6.0+**，现有 Mermaid 12 + Graphviz WASM 方案可以保留。
- 若必须支持 **HarmonyOS 5.x**：
  - 方案 A：全平台回退 Mermaid 11.x（ES2020 时代），牺牲 12 的新特性；
  - 方案 B：鸿蒙 5 构建单独的 “lite” 包，Mermaid 11/仅 DOT，其他端仍用 12；
  - 方案 C：服务端/构建时预渲染（与“离线优先”冲突）。
- 不建议把 Mermaid 12 直接 transpile 到 ES2020 硬跑 M114：DOM/CSS/API 差异不可控。

来源：[OpenPWA：HarmonyOS NEXT 与 ArkWeb](https://openpwa.net/zh/reference/platforms/harmonyos/)、[ArkWeb 132→144 版本差异](https://raw.atomgit.com/openharmony-tpc/chromium_src/raw/d21d7e0579a340441ff6379de14bdb97ee06038c/web/ReleaseNote/ArkWeb_132_144.md)、[Mermaid Usage](https://mermaid.js.org/config/usage.html)。

### 1.3 ArkWeb 的 DOM storage 默认关闭

已知事实（Tauri OHOS 移植）：

- ArkWeb 的 `Web()` 组件默认不开启 DOM storage，`window.localStorage` / `sessionStorage` 为 `null`；
- 需要 `domStorageAccess(true)`；IndexedDB 还需要 `databaseAccess(true)`，且要在页面脚本执行前设置；
- 上游 `@ohos-rs/ability` 曾未透传该参数，导致白屏；社区通过 patch `.har` 或上游 PR 解决。

**对 MD Studio 的影响**：

- 不能依赖 `localStorage` 存设置/草稿；
- 当前设计把 SVG 缓存放 IndexedDB，也有风险；鸿蒙端应改为：
  - 文档、设置、草稿、同步状态 → 全部走 ArkTS/RDB 或 Rust；
  - 图表缓存 → 内存 LRU + 可选持久化；
  - 启动时检测 `window.localStorage`/`indexedDB`，不可用则降级。
- 这是“同一份前端、不同 WebView 默认值”的典型坑，必须写进平台适配层。

来源：[HakoChest：适配 ArkWeb DOM storage](https://blog.hakochest.cn/blog/post-22/)。

**WebAssembly / Worker**

- WASM 在 M114 基线即支持；Graphviz WASM、sql.js 可用。
- Dedicated Worker 可用；`type:'module'` 理论支持（Chromium 80+），但 ArkWeb 的资源加载协议容易踩坑，建议单文件打包或 blob URL。
- OffscreenCanvas 内核支持，2D/WebGL 在 ArkWeb 的实际性能需真机验证；不要把 Graphviz Worker 的“能创建”当成“能稳定渲染”。

---

## 2. 可选路径对比

| 路径 | 复用 | 工作量 | 风险 | 结论 |
|---|---|---|---|---|
| **B. ArkTS `UIAbility` + ArkWeb 壳** | Web UI ~95%，原生薄层重写 | 中高（+10–16 人周） | 两套壳、文件/分享要自己接 | **未来若做，首选** |
| **A. Tauri OHOS 分支 + ArkWeb** | 前端 ~95%，Rust 逻辑部分 | 中（+6–9 人周） | 分支停更/无 ETA、API 空实现、双清单 | 仅“愿意长期维护 fork”时考虑 |
| C. Android APK 兼容层 | 无 | 低 | 只适用于 HarmonyOS 4 及更早；HarmonyOS NEXT 不支持 APK | **不可行** |
| D. PWA / 元服务 | Web UI | 低 | 文件关联/分享/本地目录弱；不是“安装应用” | 不推荐 |
| E. Flutter/RN OHOS 重写 | 低 | 很高 | 编辑器/图表生态重写 | 不推荐 |

### 2.1 为什么 B 优先

- **编辑器是 Web UI**：React + CodeMirror 6 + Milkdown 可以原样复用；ArkWeb 是 Chromium M132（HarmonyOS 6），DOM/JS/WASM 能力足够。
- **Tauri 省下的只是薄层**：文件选择、保存、分享、剪贴板、最近文件——这些在 ArkTS 里用 `DocumentViewPicker`、`fileIo`、`want`、`pasteboard` 实现，工作量远小于维护 Tauri fork。
- **Tauri 分支的代价太高**：2.11.5 落后 mainline 2.13、停更 4 个月、无 ETA、渲染层多个 API 空实现；为了省一层薄层把整个鸿蒙端押上去不划算。
- **Rust 仍可选**：如果同步/解析确实需要复用，用 `napi-ohos` 把独立 crate 打成 `.so`，由 ArkTS 调用；这是“自己可控的 NAPI”，不是“被迫绑定 Tauri 2.11.5”。

### 2.2 为什么 A 不作为 v1

- 分支停更、无 ETA；官方明确说没有时间表。
- 双清单 + 全量 `[patch.crates-io]` + 每个插件 path patch，长期维护成本高。
- 渲染层 `bounds`/`set_bounds`/`set_visible`/`print`/`go_back`/cookie 等是空实现；鸿蒙 PC 窗口重排、打印、部分 WebView 行为不可靠。
- 真实验证多集中在 2in1/PC；手机 ARM64 真机覆盖不足。

> 结论：A 适合“内部实验/技术预研”，不适合作为面向用户的 v1 鸿蒙底座。

---

## 3. 推荐架构：ArkTS `UIAbility` + ArkWeb

### 3.1 运行时结构

```text
HarmonyOS UIAbility (ArkTS)
  ├─ Web 组件（ArkWeb，Chromium M132）
  │    ├─ 加载打包后的 React/Vite 资源（虚拟 origin / onInterceptRequest）
  │    ├─ javaScriptProxy(...)      // JS → ArkTS
  │    └─ runJavaScript(...)        // ArkTS → JS
  ├─ 平台服务（ArkTS）
  │    ├─ DocumentViewPicker / fileIo
  │    ├─ want（分享、文件关联、从其他应用打开）
  │    ├─ @ohos.net.http / OSS Harmony SDK
  │    ├─ relationalStore（RDB）或 preferences
  │    └─ HUKS（密钥，若需要）
  └─ 可选：Rust `.so`（NAPI）
       └─ 复用同步/解析等重逻辑
```

### 3.2 Web 资源加载

不要用 `file://` 直接加载（ES module、fetch、CORS、Service Worker 都容易出问题）。推荐：

- 把 `dist/` 放进 `resources/rawfile/`；
- `Web` 加载一个**虚拟 HTTPS origin**（如 `https://app.local/index.html`）；
- 通过 `onInterceptRequest` 把请求映射到 `rawfile/`，做路径穿越校验、MIME 检测、CSP；
- 或使用 ArkWeb 支持的 `resource://` 方案，但必须验证 ES module/fetch。

这与 Capacitor/Tauri 在 OHOS 上的“虚拟服务器”做法一致，可避免 `file://` 的 origin/CORS 问题。

### 3.3 JS ↔ ArkTS 桥

```ts
// 前端：PlatformAdapter
interface PlatformAdapter {
  pickFile(): Promise<{ name: string; content: string } | null>;
  saveFile(name: string, content: string): Promise<void>;
  shareFile(name: string, content: string): Promise<void>;
  readSetting(key: string): Promise<string | null>;
  writeSetting(key: string, value: string): Promise<void>;
}
```

ArkTS 侧：

```ts
// 伪代码
const proxy = {
  pickFile: () => { /* DocumentViewPicker -> 读取 -> 返回 */ },
  saveFile: (name: string, content: string) => { /* fileIo 写沙箱/分享 */ },
  shareFile: (name: string, content: string) => { /* want + startAbility */ },
  readSetting: (key: string) => { /* preferences/RDB */ },
  writeSetting: (key: string, value: string) => { /* ... */ },
};

Web({ src: 'https://app.local/index.html', controller })
  .javaScriptProxy({
    object: proxy,
    name: 'MDStudioNative',
    methodList: ['pickFile', 'saveFile', 'shareFile', 'readSetting', 'writeSetting'],
    controller,
  })
  .domStorageAccess(false); // 不依赖 WebStorage；如需要再开
```

- 桥协议要版本化（`bridgeVersion`），ArkTS/前端不匹配时给出明确错误。
- 调用要串行/有超时；ArkTS 回调通过 `runJavaScript` 回传 Promise resolve/reject。
- 大文件不要走 base64 字符串，走临时文件 URI/路径；小文档可以走字符串。

### 3.4 原生薄层职责

| 能力 | ArkTS 实现 |
|---|---|
| 文件选择 | `DocumentViewPicker` / `PhotoViewPicker` |
| 沙箱读写 | `@ohos.file.fs`；vault 放 `filesDir` |
| 分享 | `want` + `startAbility`；或用系统分享面板 |
| 文件关联 | `module.json5` 的 `skills` + `want`；`onNewWant` 处理 |
| 设置/草稿 | `preferences` 或 `relationalStore`（RDB） |
| 最近文件 | RDB/JSON |
| 剪贴板 | `@ohos.pasteboard` |
| 网络 | `@ohos.net.http`；或 OSS Harmony SDK（预览） |
| 密钥 | HUKS（`ohos-huks-binding` 或 ArkTS API） |

### 3.5 可选：Tauri OHOS 分支（仅参考）

如果组织坚持“鸿蒙也必须跑 Tauri”，最小结构是：

```text
UIAbility (ArkTS)
  └─ @ohos-rs/ability（RustAbility）
       └─ Rust .so（tauri + wry + openharmony-ability）
            └─ ArkWeb（Tauri 窗口 adoption）
```

构建链：

1. `rustup target add aarch64-unknown-linux-ohos`；
2. 安装 `tauri-cli` 的 `feat/open-harmony` 分支（npm 2.13 没有 `ohos` 子命令）；
3. 双 Cargo 清单 + `[patch.crates-io]`，`custom-protocol` 必须开启；
4. `cargo tauri ohos build -t aarch64`（或 `ohrs build`）；
5. `.so` 放入 `gen/ohos/entry/libs/arm64-v8a/`；
6. hvigor 装配 HAP，AGC 签名，`hdc install`。

已知坑：

- 必须显式 `--config tauri.ohos.conf.json`，并清空 `bundle.resources`，否则白屏；
- `localStorage=null`，需要 `domStorageAccess(true)`；
- `javaScriptOnDocumentStart` 按字典序执行，Tauri 引导脚本可能先于 `__TAURI_INTERNALS__`；
- 稳定版 `tauri-build` 不认识 `openHarmony`，capability 平台值要手写 `openHarmony`；
- 桌面/窗口相关 API 空实现，不适合鸿蒙 PC 的复杂窗口体验。

> 这条路线只在“愿意把 OHOS 当独立 fork 长期维护、至少 1 人全职”时成立；不要作为 v1 的默认方案。

---

## 4. 关键限制与改造清单

### 4.1 文件模型

| 能力 | 鸿蒙现状 | 方案 |
|---|---|---|
| 应用沙箱 | 有（`filesDir`/`cacheDir`） | 移动端 vault 放沙箱 |
| 文件选择 | `DocumentViewPicker`/`PhotoViewPicker` | 导入单文件；复制进沙箱 |
| 文件夹选择 | API 12+ 的 `DocumentSelectMode` 支持 FILE/FOLDER/MIXED | 可以做“绑定资料库目录”，但必须做持久授权 |
| 持久目录权限 | picker URI 默认是临时授权 | `fileShare.persistPermission` + `ohos.permission.FILE_ACCESS_PERSIST`；重启后仍可读写 |
| 文件关联 | `module.json5` 的 `skills` + `ohos.want.action.viewData` | 需要 ArkTS 层实现，不能只靠 Web |
| 分享出去 | `systemShare` 或隐式 want（`ohos.want.action.sendData`） | 需要 ArkTS 层实现 |
| 从微信打开 | want/uri 进入 UIAbility | 复制进沙箱后再打开；`content://` 类 URI 不能直接当路径 |

**产品建议**：

- v1 仍以“**沙箱资料库 + 单文件导入/导出**”为主，风险最低。
- 鸿蒙具备“选文件夹 + 持久授权”的 API，可以在 P1 做“绑定一个资料库目录”；但必须先验证：
  - 重启/升级后 URI 是否仍有效；
  - 文件夹子树读写是否完整；
  - 与原文件并发写/冲突如何处理；
  - 用户撤销授权后的降级。
- 不要因为“API 支持选文件夹”就直接承诺“像桌面一样任意目录”；持久授权和文件监听是两回事。

### 4.2 存储与同步

- **ArkTS 壳**：
  - 本地：`relationalStore`（RDB，底层 SQLite）或 `preferences`；文档/设置/草稿/最近文件都走原生；
  - 网络：`@ohos.net.http` 或阿里云 OSS Harmony SDK（`@aliyun/oss@1.0.0-beta.1`，官方标注**公测、不建议生产**）；S3 无官方 OHOS SDK，需要自己实现 SigV4 或移植社区版；
  - **大文件上传/下载放原生层**：不受 WebView CORS 限制，也避免 WebView 内存峰值；WebView 只拿进度/结果。
  - 同步：如果 Rust 引擎必须复用，把 `sync` 抽成独立 crate，用 `napi-ohos` 打成 `.so`；否则在 ArkTS 重写一层（工作量大，不建议）。
- **Tauri 分支**：
  - Rust/OpenDAL 理论上可交叉编译到 `aarch64-unknown-linux-ohos`（官方 Tier 2，有 std），但 `ring`/`aws-lc-rs` 的 cmake/perl 依赖、`openssl-sys` 不可用（走 rustls）、musl DNS 行为差异都要验证；
  - SQLite 用 `rusqlite`/`libsqlite3-sys` 也要验证。
- **DOM storage 不可用**：所有持久化走原生；前端只保留内存状态；图表缓存降级为内存/原生。
- **后台同步**：鸿蒙对后台任务限制严格；按“前台同步”设计，不做常驻后台。

### 4.3 安全

- ArkWeb 仍是 WebView：CSP、SVG 清洗、Markdown XSS 策略不变。
- 但 `localStorage=null`、虚拟 origin、`resource://` 等差异会影响：
  - `connect-src`/`worker-src` 的 CSP 实际生效；
  - `wasm-unsafe-eval` 是否被 ArkWeb 支持；
  - `Graphviz` Worker 是否可用（需真机验证 `Worker` + WASM）。
- 密钥：HUKS 或 ArkTS 安全存储；不要把 AK/SK 放在 WebView。
- HAP 签名材料、AGC Profile 不进仓库；CI 用 secrets。

### 4.4 分发

| 项 | 说明 |
|---|---|
| 产物 | `.hap`（模块）→ 上架打 `.app`（多 HAP 合一）；调试可直接装 `.hap` |
| 构建 | hvigor（DevEco Studio 或命令行工具）；Web 资源进 `rawfile/` |
| 架构 | 社区案例以 **aarch64** 为主；鸿蒙 PC 若为 x86_64，需要 `x86_64-unknown-linux-ohos` 和单独构建 |
| 签名 | AGC 证书 + Profile；调试 Profile 绑定设备 UDID（设备须先在 AGC 注册），release Profile 绑包名+证书 |
| 企业分发 | AGC 企业应用（需企业认证）/MDM；7.0 起有企业重签名证书的安装/卸载能力 |
| 上架 | AppGallery；实名、隐私声明、权限清单、软件著作权等按华为要求；WebView 类要说明用途 |
| 更新 | 不做 Tauri updater；走 AppGallery 更新 |
| 鸿蒙 PC | 与手机共用 ArkWeb/前端，但 HAP 按架构构建；窗口/键鼠/安全区要单独适配。当前社区验证多在 2in1/PC，手机要单独测 |

**结论**：HAP 签名/上架是独立工程，不能等代码写完才做；Phase 0 就要拿到一台可调试鸿蒙设备并跑通自动签名。

---

## 5. Phase 0：鸿蒙 spike（2 周，Go/No-Go）

| # | 验证项 | 通过标准 |
|---|---|---|
| H1 | ArkTS 壳最小 HAP | HarmonyOS 6 手机/2in1 安装启动；Web 加载 React；JS↔ArkTS 桥通 |
| H2 | 编辑器 | CM6 输入中文不丢组合；Milkdown WYSIWYG 可用；滚动/选区正常 |
| H3 | 图表 | ArkWeb M132 下 Mermaid 12 渲染成功；Graphviz WASM Worker 可用；module Worker/OffscreenCanvas 实测；失败可降级 |
| H4 | 持久化 | 不依赖 localStorage/IndexedDB 也能保存/恢复；RDB/preferences 正常；开 `databaseAccess` 后再测一次 |
| H5 | 文件 | DocumentViewPicker 导入 `.md`；文件夹选择 + `persistPermission` 重启后可读写；分享/文件关联（want）能打开 |
| H6 | 网络/存储 | 原生层直连 OSS/S3（STS、TLS、分片/断点续传）；OSS Harmony SDK 或 Rust NAPI 有结论 |
| H7 | 签名 | AGC 自动签名/调试 Profile；`hdc install` 成功；知道上架流程 |

**Go/No-Go 规则**：

- H1/H2 失败 → ArkTS 壳也不成立，重新评估鸿蒙投入。
- H3 失败但 H1/H2 通过 → 鸿蒙端先只支持 DOT/Graphviz，Mermaid 降级为源码块；或全平台回退 Mermaid 11。
- H6 失败 → 鸿蒙端先只做本地存储，S3/OSS 延后。
- H5 失败 → 鸿蒙端只能“应用内资料库 + 手动导入”，不能做文件关联/分享。

**可选 H8（timebox 2 天）**：跑一次 Tauri OHOS 分支 HAP，只为验证“未来能否切换”；不纳入 v1 决策。

---

## 6. 工作量与风险

| 项 | 估算 |
|---|---|
| ArkTS 壳 HAP + 签名 | 1–2 周 |
| Web 资源/桥/原生薄层 | 2–3 周 |
| 编辑器/图表/IME 适配 | 2–3 周 |
| 本地存储/网络/同步 | 2–3 周 |
| 稳定性/性能/上架准备 | 2 周 |
| **ArkTS 壳合计** | **+10–16 人周** |
| Tauri 分支（仅实验） | **+6–9 人周 + ≥1 人长期维护 fork** |

**风险排序**：

1. **Tauri 分支不可用**（如果选 A）：2.11.5、停更 4 个月、无 ETA；不要作为 v1 前提。
2. **ArkWeb 版本碎片**：HarmonyOS 5 M114 不支持 Mermaid 12。缓解：基线 6.0+，或 Mermaid 11/lite。
3. **HAP 签名/上架**：调试 Profile 绑定 UDID；零售机不能装 unsigned HAP。缓解：Phase 0 拿设备/证书。
4. **文件关联/分享/持久授权**：ArkTS `skills`/`want` 要自己写；picker URI 重启后失效，必须 `persistPermission`。
5. **DOM storage/存储差异**：`localStorage=null`；IndexedDB 需 `databaseAccess`；Worker/OffscreenCanvas 需验证。缓解：持久化全部走原生。
6. **Milkdown 在 ArkWeb 的 IME**：和 iOS/Android 一样要真机回归；如果失败，鸿蒙端默认源码模式或 Vditor。
7. **网络 SDK 成熟度**：OSS Harmony SDK 公测、S3 无官方 OHOS SDK；不要把“能连”当“能同步”。

---

## 7. 建议的决策

### 7.1 未来若重启，推荐

> **未来若做鸿蒙，采用 ArkTS `UIAbility` + ArkWeb 壳**，复用 React/CM6/Milkdown；原生薄层用 ArkTS；基线 HarmonyOS 6.0+（API 20+）。先做 2 周 Phase H，通过后再排 8–12 周正式适配。  
> **当前 v1 不做鸿蒙**；本段是未来决策参考，不是当前交付范围。

具体做法：

1. 桌面/Android/iOS 继续用 Tauri 2.13；鸿蒙是独立壳，不共享 Tauri 运行时。
2. 前端抽 `PlatformAdapter`：
   - 桌面/Android/iOS：Tauri invoke；
   - 鸿蒙：`MDStudioNative` JS proxy（`javaScriptProxy`）。
3. 鸿蒙壳放 `harmony/` 或 `platforms/harmony/`，Web 资源由 `dist/` 同步进 `rawfile/`。
4. 文件选择/保存/分享/最近文件/设置/草稿全部 ArkTS 实现；编辑器不直接碰原生。
5. 图表保留 Mermaid 12 + Graphviz；如果 H3 失败，按降级策略处理。
6. AppGallery 签名/上架单独流水线；不做 Tauri updater。

### 7.2 如果组织坚持 Tauri

只有在以下条件全部满足时才考虑 A：

- 愿意把 OHOS 当**独立 fork** 维护，至少 1 人全职；
- 接受 2.11.5 的依赖债，或自己 rebase 到 2.13；
- 接受窗口/打印/cookie/devtools 等 API 空实现；
- 只把鸿蒙当实验/内部版本，不承诺 v1 交付。

否则不要用 A 替代 B。

### 7.3 不推荐

- **直接拿 Android APK 装到 HarmonyOS NEXT**：不兼容，别作为方案。
- **PWA/元服务代替原生应用**：文件关联/分享/本地目录都不够。
- **为了鸿蒙重写一套 Flutter/RN 编辑器**：成本远高于 ArkTS 壳 + 复用 Web UI。
- **现在就承诺 HarmonyOS 5.x + Mermaid 12**：ArkWeb M114 不支持，必须降级或分叉。

### 7.4 需要确认的问题

1. 鸿蒙端是否必须支持 **HarmonyOS 5.x**？如果是，是否接受 Mermaid 11/功能降级？
2. 鸿蒙端是否必须“直接编辑外部文件夹”？还是“沙箱资料库 + 导入/导出”即可？
3. 鸿蒙端首发是 **AppGallery 正式上架**，还是 **企业内部/定向分发**？
4. 是否接受鸿蒙端作为 **v1.1**，不阻塞 Windows/Android 首发？
5. 是否有可调试的鸿蒙手机/2in1 设备和 AGC 开发者账号？

---

## 8. 参考来源

**Tauri / 鸿蒙移植**

- Tauri `feat/open-harmony` 分支  
  https://github.com/tauri-apps/tauri/tree/feat/open-harmony
- Tauri issue #16694（官方“No ETA”）  
  https://github.com/tauri-apps/tauri/issues/16694
- Tauri PR #16311（同步 mainline → 分支）  
  https://github.com/tauri-apps/tauri/pull/16311
- Tauri PR #15237（`@ohos-rs/ability` 白屏修复）  
  https://github.com/tauri-apps/tauri/pull/15237
- ohos-tauri 社区组织（移植门面/应用清单）  
  https://gitcode.com/ohos-tauri/ohos-tauri
- TauriTavern OpenHarmony 开发说明（社区工程记录）  
  https://github.com/darkatse/tauritavern/blob/fff9af0333be97697be2313981699ab0ce35c236/docs/OpenHarmonyDevelopment.md
- Eclipse Oniro：Bringing Ionic and Tauri to OpenHarmony（2026-04）  
  https://newsroom.eclipse.org/eclipse-newsletter/2026/april/bridging-ecosystem-divide-bringing-ionic-and-tauri-openharmony
- cc-switch 使用 Tauri 官方 `feat/open-harmony` 2.11.5 的移植实录  
  https://jishuzhan.net/article/2089906520581357570
- Tauri 应用移植到 OpenHarmony/鸿蒙 PC 完整指南  
  https://jishuzhan.net/article/2064718003924709378
- 双 Cargo 清单切换（Android + HarmonyOS）  
  https://blog.hakochest.cn/blog/post-20/
- ArkWeb DOM storage 适配（localStorage=null）  
  https://blog.hakochest.cn/blog/post-22/
- `openharmony-ability` crate  
  https://crates.io/crates/openharmony-ability
- `cargo-ohos`（Rust 交叉编译）  
  https://crates.io/crates/cargo-ohos
- `ohos-web-binding`（ArkWeb Rust 绑定）  
  https://crates.io/crates/ohos-web-binding
- `@ohos-ports/tauri-apps-cli-openharmony-arm64`（鸿蒙宿主 CLI 移植）  
  https://www.npmjs.com/package/@ohos-ports/tauri-apps-cli-openharmony-arm64

**ArkWeb / 系统能力**

- OpenHarmony Web 组件概述（官方内核对应表）  
  https://gitee.com/openharmony/docs/blob/master/zh-cn/application-dev/web/web-component-overview.md
- HarmonyOS 6.0 版本概览（官方）  
  https://developer.huawei.com/consumer/cn/doc/doccenter-release-notes/overview-600
- OpenPWA：HarmonyOS NEXT 与 ArkWeb（内核对应关系）  
  https://openpwa.net/zh/reference/platforms/harmonyos/
- ArkWeb 132→144 版本差异（HarmonyOS 7.0 M144）  
  https://raw.atomgit.com/openharmony-tpc/chromium_src/raw/d21d7e0579a340441ff6379de14bdb97ee06038c/web/ReleaseNote/ArkWeb_132_144.md
- Mermaid Usage（Safari 17.4+/Chromium 121+）  
  https://mermaid.js.org/config/usage.html
- 华为 FilePicker 文件夹选择（API 26 能力/设备降级）  
  https://developer.huawei.com/consumer/cn/blog/topic/03225221088684133
- OpenHarmony 持久化 URI 权限（官方）  
  https://gitee.com/openharmony/docs/blob/master/zh-cn/application-dev/file-management/file-persistPermission.md
- HarmonyOS `module.json5` 配置（skills/want）  
  https://github.com/openharmony-rs/openharmony-docs/blob/dae2d9cee4f77cfd7b313deea98d176e79488dad/zh-cn/application-dev/quick-start/module-configuration-file.md
- OpenHarmony 上的 Rust 实践（官方社区分享）  
  https://xuanwu.openatom.org/articles/activity-video/260905-rust-shenzhen-meetup-litao.html

**存储/分发**

- 阿里云 OSS Harmony SDK（预览版，官方不建议生产）  
  https://help.aliyun.com/zh/oss/developer-reference/quick-start-with-harmony-sdk
- 华为 AppGallery  
  https://developer.huawei.com/consumer/cn/appgallery/

---

## 9. 附：与主设计文档的关系

- 本文只回答“鸿蒙怎么支持”，不改变桌面/Android/iOS 的 Tauri 2.13 主设计。
- 如果鸿蒙立项，主设计文档需要增加：
  - `§9.8 HarmonyOS 支持`；
  - `harmony/` 壳工程与 `PlatformAdapter` 的鸿蒙实现；
  - Phase H 的 H1–H7 验证项。
- 鸿蒙端的存储/同步如果复用 Rust，则 §7 的同步协议不变；如果 ArkTS 重写，需要另写“鸿蒙存储适配” ADR，不能悄悄降级成另一套同步。

**最终建议**：当前 **不做鸿蒙**，v1 只交付 Android；本文保留作为未来评估。若未来重启，用 2 周 Phase H 证明“HAP + Web 编辑器 + 图表 + 文件 + 持久化”，不要为了“少写一层原生薄层”把产品押在 Tauri 2.11.5 的停更分支上。等 Tauri OHOS 合并 mainline 后，再评估是否切换。
