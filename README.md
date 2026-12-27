# Session Health Indicator (`agy-powertools-mods-session-health`)

[中文](#中文说明) | [English](#english)

---

## 中文说明

面向 Antigravity 2.0 的轻量级 **Agy Powertools 伴生插件**：在输入框底栏（紧跟 Powertools 的上下文圆环、Token 速率与额度指示器之后）挂载一个极简的**动态上传负载进度环**，通过绿 / 黄 / 红三色实时提示当前会话的单轮上传体量；点击按钮在正上方弹出详情卡片，查看单轮上传拆分、累计预估上传、活跃图片/PDF 包袱与 Prompt Cache 命中率。

> **独立维护声明**：本插件为社区第三方独立维护项目，与 Agy Powertools 本体及 Antigravity 官方分离。安装前请审阅源码与下方安全披露。

### 主要功能
- **原生四件套视觉融合**：采用与 Powertools 相同的 `28px` 透明底 Ghost 按钮、`var(--text-sm)` 字阶与原生 `data-pt-tip` 胶囊悬浮提示，窄窗自动收为纯图标按钮，不占独立卡片框。
- **动态负载进度环 + 语义三色**：外圈弧长随单轮预估上传占红线（`8 MB`）的比例实时伸缩，自动跟随浅色、深色与自定义主题：
  - **绿（正常）**：单轮 `< 3.0 MB/次` 且累计 `< 250 MB`（纯文字长对话安心吃满 Prompt Cache，不误报）；
  - **黄（偏重）**：单轮 `3.0–8.0 MB/次` 或累计 `250–600 MB`；
  - **红（过载）**：单轮 `≥ 8.0 MB/次` 或累计 `≥ 600 MB`（带克制脉冲微光提示止损）。
- **点击展开双账体检浮窗**：按 `Esc` 或点击外部关闭，一览「单轮上传拆分（文本 vs 活跃媒体）」「累计预估上传 & 再跑 20 次增量」「上下文 Token & Prompt Cache 命中率」「活跃图片数与调用密度」以及一句话主因诊断。
- **自动识别 `/compact` 与超大日志秒读**：检测上下文压缩点后自动剔除历史已压缩旧图，压缩完指示灯立刻恢复绿灯；超过 16 MB 的超长日志自动尾部采样，毫秒级响应。

### 运行环境
- **Node.js `>= 22.4.0`**（零第三方依赖，仅使用 Node 内置模块与全局 `fetch` / `WebSocket`）。
- **Antigravity 2.0 桌面端**（Windows / macOS / Linux 原生桌面），且已开启 `--remote-debugging-port=0`（与 Agy Powertools 共用）。

### 安装与卸载
```powershell
# Windows (PowerShell)
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
# 卸载
powershell -NoProfile -ExecutionPolicy Bypass -File .\uninstall.ps1
```

```sh
# macOS / Linux
sh ./install.sh
# 卸载
sh ./uninstall.sh
```

也可直接在 Antigravity 插件管理页随时禁用或卸载；停用时插件会自动清理已注入的 DOM 与样式。

### 安全与运行时权限披露
- **零外部网络访问**：不连接任何外部域名。仅连接本机回环 `http://127.0.0.1:<port>/json/list`（`redirect: 'error'`、3 秒超时）与经严格校验的本机 `ws://<loopback>:<port>/devtools/page/<id>`，锁定初始 Hub 来源并在导航/上下文销毁时暂停注入与推送。
- **注册组件**：仅注册 1 个无侧栏后台 Sidecar（`sidecars/health/sidecar.json`，`has_web_ui: false`，`restart_policy: always`）；**不注册任何 MCP 服务器或 Hook**。
- **只读路径**：仅只读 Antigravity 本机 `DevToolsActivePort` 文件，以及当前活跃会话目录 `~/.gemini/antigravity/brain/<conversationId>` 下的日志与媒体文件元数据（严格校验会话 ID 拒绝路径穿越）。
- **零磁盘写入**：不写入任何用户数据文件，不读写剪贴板。
- **绝不触碰**：不修改 `app.asar` 或客户端安装文件，不修改 `agy-powertools/` 目录及配置，不读取系统钥匙串或 OAuth 凭据，不使用 `innerHTML` / `outerHTML` / `insertAdjacentHTML` / `eval`，挂载根节点带有 `data-agy-ext-root="agy-powertools-mods-session-health"` 隔离标识。

---

## English

A lightweight **Agy Powertools Companion Mod** for Antigravity 2.0 that mounts a dynamic green/amber/red **upload-load progress ring** inside the composer footer (right after Powertools's context ring, token speed, and quota indicators). Click the indicator to open a popover above the composer showing per-call upload breakdown, cumulative upload estimate, active image/PDF burden, and Prompt Cache hit rate.

> **Independent Maintenance Notice**: This plugin is independently maintained by the community and is not affiliated with Google/Antigravity or Agy Powertools core. Please review the source code and security disclosures below before installing.

### Features
- **Native Composer Parity**: Matches Powertools's `28px` ghost trigger, `var(--text-sm)` typography, semantic theme colors, native `data-pt-tip` hover tooltip, and narrow-footer icon-only collapse without occupying any extra card or panel.
- **Dynamic Upload-Load Ring**: Arc length reflects per-call upload relative to the `8 MB` threshold:
  - **Green (Normal)**: `< 3.0 MB/call` and `< 250 MB` cumulative (long pure-text chats stay green so you can keep full Prompt Cache hits).
  - **Amber (Heavy)**: `3.0–8.0 MB/call` or `250–600 MB` cumulative.
  - **Red (Overloaded)**: `>= 8.0 MB/call` or `>= 600 MB` cumulative.
- **Click-to-Open Dual Diagnostics Popover**: Click outside or press `Esc` to close. Shows per-call upload split (text vs. active media), cumulative upload + projected next-20-call cost, context tokens & Prompt Cache hit rate, active media count & tool call density, plus a one-line primary cause diagnosis.
- **Compaction & Large-Log Aware**: Detects `/compact` token drops so pre-compaction disk images no longer trigger false red alerts; reads only the trailing 512 KB on transcripts exceeding 16 MB for millisecond latency.

### Requirements
- **Node.js `>= 22.4.0`** (zero third-party npm dependencies; built-in `fetch` and `WebSocket` only).
- **Antigravity 2.0 Desktop** (Windows / macOS / Linux) running with `--remote-debugging-port=0` (shared with Agy Powertools).

### Install & Uninstall
```powershell
# Windows (PowerShell)
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File .\uninstall.ps1
```

```sh
# macOS / Linux
sh ./install.sh
sh ./uninstall.sh
```

### Security & Runtime Disclosure
- **Zero Outbound Network**: Connects strictly to loopback `http://127.0.0.1:<port>/json/list` (`redirect: 'error'`, 3s timeout) and validated loopback `ws://<loopback>:<port>/devtools/page/<id>`. Pins the initial Hub origin and suspends injection on navigation or context teardown.
- **Registered Components**: One headless Sidecar (`sidecars/health/sidecar.json`, `has_web_ui: false`, `restart_policy: always`). Registers **no MCP servers** and **no Hooks**.
- **Read-Only Access**: Reads only `DevToolsActivePort` and metadata/logs inside `~/.gemini/antigravity/brain/<conversationId>` (strict conversation ID regex, symlink-safe). Writes zero user data files and never touches the clipboard.
- **Strict Boundaries**: Never modifies `app.asar`, Antigravity binaries, `agy-powertools` files, or OS keyrings/OAuth credentials. Uses safe DOM APIs only (`data-agy-ext-root="agy-powertools-mods-session-health"`, zero `innerHTML`/`outerHTML`/`insertAdjacentHTML`/`eval`).

### Development & Testing
```sh
npm run check
npm test
npm run pack:release
```
