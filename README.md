# DIT v2.1

**DIT** 是一套面向多语言协作与轻量部署的跨平台脚本运行时与 AI 原生开发工具集。单个可执行程序内置 **6 大语言族 / 8 套语言环境**：

`aardio` · `aardio-jit` · `Lua 5.5` · `Lua 5.4` · `Teal` · `Starlark` · `JavaScript` · `PHP 8`

支持 **Windows（x64 / x86）**、**Linux（x64 / ARM64 无头服务端）** 与 **macOS（ARM64 / x64）**，支持同虚拟机零拷贝跨语言互调、原生 x64 循环 JIT、跨平台异步 IO 与多核并发、单文件零解压打包，以及独立运行的 **DIT Studio** 工作台。

## 目录结构

```text
.
├── launcher.exe   # Windows 零黑窗桌面启动入口（双击启动 DIT Studio，或静默运行 GUI 脚本；CLI 请使用 bin\dit.exe）
├── bin/           # 各平台 DIT 运行时（Windows / Linux / macOS）与独立打包宿主 runners/
├── ide/           # DIT Studio 纯 aardio 原生 GPUI 硬件加速 IDE（零 WebView、免编译：runtime/ + assets/ + extensions/vscode/）
├── plugins/       # 动态多语言 Agent 插件包（支持热重载）
├── lib/           # 按语言分目录的兼容 lib 库（lib/aardio/、lib/lua/、lib/php/，运行时自动省略语言前缀）
├── example/       # 开箱即跑示例与多语言性能基准
├── help/          # CLI / IDE / 打包手册、内核与兼容 lib 库函数总表及 19 份 aardio-ai-docs 参考文档
├── Readme.txt     # 发行说明、实测性能基准与 CLI/Studio 速查
└── DIT-Guide.pdf  # 概念与使用手册（图文 PDF）
```

## 快速开始

```powershell
# 1. 查看运行时信息与内置语言
.\bin\dit.exe info

# 2. 运行 aardio 兼容 lib 库示例
.\bin\dit.exe run .\example\aardio\01_hello_stdlib.aardio

# 3. 运行 Lua 5.5 多线程共享与异步 IO 示例
.\bin\dit.exe run .\example\lua\01_lua55_aio_sync.lua

# 4. 运行 PHP 8 示例
.\bin\dit.exe run .\example\php\01_php8_jit_and_stdlib.php

# 5. 剖析 aardio-jit x64 热循环性能
.\bin\dit.exe profile .\example\aardio-jit\01_jit_hot_loop.aarjit

# 6. 启动 DIT Studio 工作台
.\ide\start-studio.cmd

# 7. 打包多语言零解压单文件 EXE
.\bin\dit.exe build .\example\polyglot\main.aarjit `
  --preload .\example\polyglot\helper.lua `
  --asset .\example\polyglot\config.json -o .\polyglot-demo.exe
```

## 文档导航

- [内核函数与兼容 lib 库速查总表](help/FUNCTION-REFERENCE.md)
- [aardio 语言与函数参考索引（AI 编码助手文档）](help/aardio-ai-docs/README.md)
- [CLI 命令手册](help/CLI.md)
- [DIT Studio 使用指南](help/IDE.md)
- [单文件打包指南](help/PACKAGING.md)
- [详细发行说明与基准测试（Readme.txt）](Readme.txt)
- [图文使用手册（DIT-Guide.pdf）](DIT-Guide.pdf)

## macOS 实机运行与性能测试截图

> 测试环境：`macOS 13.7.8 Ventura (x86_64)` · 运行时：`dit-macos-x64-gui`（`dit 2.0.0, jit=1, macos_gui=1`，原生 AppKit / CoreGraphics / CoreText / WKWebView，零 Wine / 零 Electron）

### 1. aardio 原生 GUI（渐变与圆角按钮 `plus/linearGradient.aardio`）

![macOS DIT Studio 运行 aardio plus 渐变与圆角控件](screenshots/macos-01-aardio-gui-gradient.png)

### 2. aardio 原生 GUI（图标字体复选/单选框 + 环形进度条）

![macOS DIT Studio 运行 aardio plus 复选单选框与环形进度条](screenshots/macos-02-aardio-gui-plus.png)

### 3. aardio Tier B x64 Loop JIT 性能测试（源码 + 实时耗时）

![macOS aardio Tier B JIT 性能测试](screenshots/macos-03-perf-aardio-jit.png)

### 4. Lua 5.5 Tier B x64 Loop JIT 性能测试（源码 + 实时耗时）

![macOS Lua 5.5 Tier B JIT 性能测试](screenshots/macos-04-perf-lua-jit.png)
