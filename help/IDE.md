# DIT Studio 独立 IDE 使用与 API 对接指南

DIT Studio（`ide/`）为完全独立源码，**不内嵌于 `dit` 内核**，所有功能均通过 WebSocket JSON-RPC / LSP API 对接。

## 三种启动方式

1. **纯源码桌面启动与免编译文件关联（推荐）**：双击根目录 `launcher.exe`（或运行 `ide\start-studio.cmd`），直接通过 `bin\dit*.exe` 解析运行纯 aardio 源码 `ide\runtime\studio_host.aardio` 启动原生 Direct2D/DirectWrite（macOS 为 CoreGraphics/CoreText）GPUI 窗口（零 WebView2、零 C IDE 桌面壳）；免编译文件关联自动写入 `launcher.exe --ide "%1"`（编辑）与 `launcher.exe "%1"`（直接运行），全程零黑窗。
2. **纯 API 与独立前端分离模式**：
   - 运行 `ide\start-studio-api-only.cmd` 仅启动 `dit serve` 纯 API 引擎；
   - 用任意 HTTP 静态服务器托管 `ide\web\`，访问 `http://<host>/?api=ws://127.0.0.1:9123/ws&token=dit-dev` 即可对接。
3. **VS Code / Cursor / Antigravity 生态扩展**：加载 `ide\extensions\vscode\` 目录即可接入 `dit lsp`、`dit dap`、`dit mcp` 与 DSG 设计器。

## 核心功能区

- **中英双语切换**：顶栏 `🌐 中文 / EN` 实时切换；支持全部 7 套语言插件（`aardio`、`lua`、`lua54`、`teal`、`starlark`、`js`、`php`）。
- **AI 对话优先主舞台 + DSH 风格动态插件**：支持 `✦ AI 优先` / `◫ AI + 代码` / `⌨ 纯代码` 视图、Agent Preset 切换、BYOK 多轮自主工具调用，以及右侧 **`🧩 插件`** 面板热加载 `plugins/` 多语言插件与 Skills。
- **左侧滑出任务与资源管理抽屉**：从左下角点击展开，不挤占 AI 对话区，实时监控 Win32 窗体进程（支持显示/置顶/停止）与进程内共享/独立 VM 项目资源。
- **右侧折叠工具栏**：集成 `📁 项目文件`、`📚 标准库`（按 `lib/aardio/`、`lib/php/`、`lib/lua/`、`DIT 内核` 懒加载目录树展开）、`🧪 测试用例`、`🧩 Agent 插件`、`🧭 符号大纲` 与 `📖 L1 权威文档`。
- **文件语言自识别**：支持 `@lang` / `<?php` 指令头 → 扩展名 → 内容语法自动识别。
