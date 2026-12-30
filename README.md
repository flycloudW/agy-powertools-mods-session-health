# Session Health Indicator (`agy-powertools-mods-session-health`)

[中文](#中文说明) | [English](#english)

---

## 中文说明

面向 Antigravity 2.0 的轻量级 **Agy Powertools 伴生插件**：在输入框底栏（紧跟 Powertools 的上下文圆环、Token 速率与额度指示器之后）挂载一个极简的**动态估算上传负载环**，通过绿 / 黄 / 红三色提示当前会话的单步估算上传体量；点击按钮在正上方弹出详情卡片，查看单步估算拆分、最近一轮 Loop 估算、活跃图片/PDF 包袱与 Prompt Cache 命中率。

> **独立维护与估算说明**：本插件为社区第三方独立维护项目，与 Agy Powertools 本体及 Antigravity 官方分离。所有 MB 数值均基于本地会话日志中的 Token 经验换算系数、活跃图片 Base64 体积及 PDF 渲染页分辨率预设进行**估算（仅供参考）**，用于快速识别大体积媒体/长上下文导致的单步负载膨胀与 `/compact` 时机，不代表底层精确抓包流量。安装前请审阅源码与下方安全披露。

### 主要功能
- **原生四件套视觉融合**：采用与 Powertools 相同的 `28px` 透明底 Ghost 按钮、`var(--text-sm)` 字阶与原生 `data-pt-tip` 胶囊悬浮提示，窄窗自动收为纯图标按钮，不占独立卡片框。
- **动态估算负载环 + 语义三色（历史累计不锁红灯）**：外圈弧长与颜色完全反映**当前单步估算状态**，压缩后立刻恢复绿灯：
  - **绿（正常）**：当前单步估算 `< 3.0 MB/步`（纯文字长对话与纯文本 PDF 提取安心吃满缓存，绝不误报）；
  - **黄（偏重）**：当前单步估算 `3.0–8.0 MB/步`，或单步估算 `≥ 1.5 MB/步` 且最近一轮 Loop 连续多步估算累计 `≥ 20 MB`；
  - **红（过载）**：当前单步估算 `≥ 8.0 MB/步`（带克制脉冲微光提示止损）。
- **精准区分图片与 PDF 两种模式**：逐行解析会话媒体事件——真实图片按 Base64 重传体积估算；PDF `page_image` 仅按实际渲染页数与分辨率预设估算（绝不误算 `.tempmediaStorage` 整本缓存 PDF 体积）；PDF `page_text` 纯文字提取计为 `0` 额外二进制重传。
- **点击展开估算负载体检浮窗**：按 `Esc` 或点击外部关闭，一览「当前单步估算上传（文本 / 图片 / PDF 页图拆分）」「最近一轮估算 (Loop) 步数与总负载」「活跃图片 & PDF 明细」「会话累计估算 & 缓存命中率」以及一句话省流量诊断。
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

A lightweight **Agy Powertools Companion Mod** for Antigravity 2.0 that mounts a dynamic green/amber/red **estimated upload-load progress ring** inside the composer footer (right after Powertools's context ring, token speed, and quota indicators). Click the indicator to open a popover above the composer showing estimated per-step and Loop upload breakdown, cumulative estimate, active image/PDF burden, and Prompt Cache hit rate.

> **Independent Maintenance & Estimation Notice**: This plugin is independently maintained by the community and is not affiliated with Google/Antigravity or Agy Powertools core. All MB figures are **estimates for reference only**—derived from local transcript token counts, empirical byte-per-token factors, active image Base64 sizes, and PDF `page_image` resolution presets—intended to spot payload bloat and `/compact` timing rather than exact wire-level network measurements. Please review the source code and security disclosures below before installing.

### Features
- **Native Composer Parity**: Matches Powertools's `28px` ghost trigger, `var(--text-sm)` typography, semantic theme colors, native `data-pt-tip` hover tooltip, and narrow-footer icon-only collapse without occupying any extra card or panel.
- **Dynamic Estimated Upload-Load Ring (Never Locked by Historical Cumulative Totals)**: Arc length and badge color strictly reflect **current per-step estimated load**, turning back to green immediately after `/compact`:
  - **Green (Normal)**: `< 3.0 MB/step` estimated payload.
  - **Amber (Heavy)**: `3.0–8.0 MB/step` estimated, or `>= 1.5 MB/step` with a heavy multi-step Loop turn (`>= 20 MB/turn` estimated).
  - **Red (Overloaded)**: `>= 8.0 MB/step` estimated payload.
- **Image vs. PDF Mode Separation**: Distinguishes real image Base64 re-uploads, PDF `page_image` rendered page estimates (by page count & resolution, ignoring full cached `.pdf` sizes in `.tempmediaStorage`), and PDF `page_text` extractions (`0` extra binary media upload).
- **Click-to-Open Estimated Load Popover**: Click outside or press `Esc` to close. Shows current per-step estimate split (text / images / PDF page images), latest Loop turn steps & estimated total, active image/PDF breakdown, cumulative session estimate & Prompt Cache hit rate, plus a one-line diagnosis.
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
