# DIT 分发包使用指南 (Distribution Quickstart)

欢迎使用 **DIT v2.0** 多语言、跨平台脚本运行时与 AI 原生 IDE 发行包。

## 目录结构

```text
dit/
├── launcher.exe # 零黑窗桌面启动入口（双击启动 DIT Studio，或静默运行 GUI 脚本；CLI 请统一使用 bin\dit.exe）
├── bin/         # DIT 运行时 (Windows x64/x86, Linux x64/ARM64, macOS ARM64/x64) 与独立打包宿主 runners/
├── ide/         # 独立可运行的 DIT Studio 工作台 (web/ + runtime/ + extensions/vscode/)
├── plugins/     # 动态多语言 Agent 插件包 (plugin.json + main.{lua,aardio} + SKILL.md，支持热重载)
├── lib/         # 按语言分目录的兼容 lib 库 (lib/aardio/、lib/lua/、lib/php/，运行时自动省略语言前缀)
├── example/     # 开箱即跑示例 (dit 多语言性能基准 / hpsocket / aardio / aardio-jit / lua / php / polyglot / tests)
└── help/        # CLI / IDE / 打包手册、内核与兼容 lib 库函数总表及 19 份 aardio-ai-docs 参考文档
```

## 快速开始

```powershell
# 1. 运行 aardio 标准库示例（双架构自动发现 ../lib/ 下 DIT 统一标准库）
.\bin\dit.exe run .\example\aardio\01_hello_stdlib.aardio

# 2. 运行 Lua 5.5 多线程共享与异步 IO 示例
.\bin\dit.exe run .\example\lua\01_lua55_aio_sync.lua

# 3. 剖析 aardio-jit Tier B x64 JIT 热循环
.\bin\dit.exe profile .\example\aardio-jit\01_jit_hot_loop.aarjit

# 4. 启动独立 DIT Studio（AI 对话优先 + 独立运行时管理区 + 中英双语）
.\ide\start-studio.cmd

# 5. 打包多语言零解压独立单文件 EXE（Lua 5.5 + aardio-jit + JSON 资源）
.\bin\dit.exe build .\example\polyglot\main.aarjit \
  --preload .\example\polyglot\helper.lua \
  --asset .\example\polyglot\config.json -o .\polyglot-demo.exe
```

更多详细说明请查阅：[FUNCTION-REFERENCE.md](FUNCTION-REFERENCE.md) · [CLI.md](CLI.md) · [IDE.md](IDE.md) · [PACKAGING.md](PACKAGING.md) · [aardio-ai-docs/README.md](aardio-ai-docs/README.md)
