# 05. DIT AI 原生 IDE 架构设计（M0–M5 已落地）

> **状态**：**M0–M5 全阶段已落地**，含纯 C 无头大脑（`src/ide/`）、自举混合脚本运行时（`studio/runtime/`）、零构建统一 Web 工作台（`studio/web/`）、Windows 纯 C WebView2 薄壳（`dit-studio-win-{x64,x86}.exe`）、智能根启动器（`dit-launcher.exe`）与 VS Code/Cursor/Antigravity 扩展（`extensions/vscode/`）。

---

## 1. 核心架构原则：「一脑三端、核心与 UI 解耦」

1. **纯 C 无头协议大脑（`src/ide/` + `src/app/`）**：
   - 严守 PAL 跨平台隔离纪律（`src/ide/` 零 `windows.h`），同时编译进 Windows 与 Linux 目标；
   - 复用真实编译器、调试器与会话托管（`RtLangPlugin`、`RtDebugger`、`RtProjectHub`、`RtVmSession`），零正则假诊断；
   - 与前端通过 **本地环回 WebSocket（实测往返 ~0.09–0.11 ms）** 通信，UI 源码完全外置，**不内嵌于 `dit` 内核**。
2. **三端复用同一协议大脑**：
   - **端 A**：`extensions/vscode/`（VS Code / Cursor / Antigravity 通用插件，零 npm 依赖，接入 LSP + DAP + MCP + DSG）；
   - **端 B**：`studio/` 独立 DIT Studio（Windows 176–218 KB 纯 C WebView2 薄壳 + Job Object 零残留进程；Linux `dit studio` 浏览器模式；或纯 API 分离模式）；
   - **端 C**：无头 AI Agent / CI（`dit mcp` v2、`dit check`、`dit dsg`、`dit doc`、`dit ui-shot`、`dit build`、`dit profile`）。
3. **自举狗粮运行时（`studio/runtime/`）**：
   - IDE 的部分高变动智能服务以 DIT 自身脚本编写：`ide_core.lua`（Lua 5.5 驱动补全/悬停/格式化）与 `ide_aardio.aarjit`（aardio-jit JIT 驱动 `lib/aardio/` 标准库检索与参数签名），经 `ide.runtime.call` 动态调度，实现纯脚本热演进。

```text
+---------------------------------------------------------------------------+
| 三大接入端（UI 与内核完全解耦）                                              |
|  [端 A] extensions/vscode/   (LSP + DAP + MCP + DSG Webview)               |
|  [端 B] studio/ DIT Studio   (studio/web/ 11 JS 模块 + dit-studio 薄壳)    |
|  [端 C] Headless AI / CI     (dit mcp / check / dsg / doc / ui-shot / build)|
+---------------------------------------------------------------------------+
                   | stdio (NDJSON / Content-Length) | Local WS (< 0.15 ms)
                   v
+---------------------------------------------------------------------------+
| 纯 C 无头大脑 (src/ide/ + src/app/app_rpc.c) + 自举脚本 (studio/runtime/)  |
|  - ide_check   : 8 语言真实编译器诊断与符号抽取 (`dit check`)               |
|  - ide_dsg     : /*DSG{{*/ 外科式往返解析与逐字节保真补丁 (`dit dsg`)       |
|  - ide_doc     : docs/aardio-ai-docs/ 18 份 L1 渐进文档检索 (`dit doc`)     |
|  - ide_project : dit.toml 多语言工程解析与初始化 (`dit init`)               |
|  - ide_ui      : 真 Win32 离屏窗体渲染 PNG (`dit ui-shot` -> mod_win32_ui)  |
|  - ide_build   : DITPK01 跨平台打包与 JIT OSR 剖析 (`dit build` / `profile`)|
|  - ide_lsp/dap : LSP 3.17 (`dit lsp`) + 真常驻交互调试 (`dit dap`)          |
|  - ide_ws      : 环回 WebSocket + HTTP 静态 + 沙箱工作区文件 + 运行时监控   |
+---------------------------------------------------------------------------+
                                    |
                                    v
+---------------------------------------------------------------------------+
| DIT 统一核心运行时 (src/pal + core + vm + langs + ffi + jit + debug)       |
+---------------------------------------------------------------------------+
```

---

## 2. 已落地关键能力（M0–M5 全览）

| 里程碑 | 核心交付物 | 实测验收口径 |
|---|---|---|
| **M0：协议地基与 AI 工具链 v2** | `ide_check`、`ide_dsg`、`ide_doc`、`ide_project`、`dit mcp` v2（多工具闭环） | 0 告警、0 PAL/BOM 违规、C 单测 `test_ide_m0_core` 全绿 |
| **M1：纯 C 无头大脑** | `ide_lsp`（`dit lsp`）、`ide_dap`（`dit dap` 接通 `rt_debug`）、`ide_ws`（`dit serve` + 沙箱 `ide.fs.*`） | `test_ide_m1_protocols` + WS 往返 < 0.15 ms |
| **M2：生态扩展** | `extensions/vscode/`（aardio 语法高亮 + LSP + DAP + DSG 预览 + MCP 一键配置） | `package.json`/语法 JSON + `node --check` 全绿 |
| **M3：DIT Studio 独立壳与工作台** | `studio/host/dit_studio.c`（Win x64/x86 WebView2 薄壳，Job Object 0 残留）+ `studio/web/`（双栏重构、中英双语、多项目工作区、Markdown 渲染、标准库/测试用例面板） | `dit-studio-* --headless-check` + 11 个 JS 模块 `node --check` 全绿 |
| **M4：AI 原生工作台与视觉/语义闭环** | AI 对话优先主舞台、预置中美主流模型接口（无 CORS 本地转发）、6 轮工具调用闭环、逐 Hunk Diff 审阅与 Checkpoint、真 Win32 离屏截屏 `dit ui-shot` + 无截图语义 UI 自动化库 `lib/aardio/win/ui/agent`、独立运行时资源管理器（共享/独享项目切换、线程/RSS/GC/共享池监控） | `tools/build.py` M4 AI Loop + Win32 PNG E2E 全绿 |
| **M5：独立打包、JIT 剖析与智能入口** | `ide_build.c` + `rt_bundle.c` + `dit_runner.c`（`DITPK01` 零解压跨语言打包）、`dit profile`（Tier B JIT OSR 剖析）、`studio/host/dit_launcher.c`（分发根 `dit.exe` 智能启动器） | Windows 独立 EXE + 交叉打 Linux ELF + CRC `--inspect` + `dit profile` E2E 全绿 |

---

## 3. Studio 模块清单

- **宿主与启动器（`studio/host/`）**：
  - `dit_launcher.c` → `dit-launcher.exe`（分发根目录 `launcher.exe`，极薄入口：桌面双击直接拉起 `bin/dit*.exe run ide/runtime/studio_host.aardio`，终端无参进 REPL，带参择优调用 `x64-jit > x64 > x86`）。
- **自举脚本（`studio/runtime/`）**：`ide_core.lua`、`ide_agents.lua`（Cordis 风格作用域生命周期 + 跨语言动态插件热加载与 Prompt 瀑布流）、`ide_aardio.aarjit`、`studio_host.aardio`（100% 纯源码 Win32 WebView2 桌面宿主）。
- **Web 前端（`studio/web/`）**：`index.html`、`studio.css`、`i18n.js`、`utils.js`、`markdown.js`、`rpc.js`、`editor.js`、`designer.js`、`diff.js`、`agent_harness.js`、`ai.js`、`runtime.js`、`catalog.js`、`history.js`、`ide_workbench.js`、`debugger.js`、`app.js`。
- **动态 Agent 插件（`plugins/`）**：通过 `plugin.json` + 任意 DIT 语言脚本（如 `dit-perf-advisor/main.lua`、`dit-win-inspector/main.aardio`）+ `SKILL.md` 实现零重启热重载扩展。
