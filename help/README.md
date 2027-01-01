# DIT v2.1.0.0 分发包使用指南 (Distribution Quickstart)

欢迎使用 **DIT v2.1.0.0** 多语言、跨平台脚本运行时与 AI 原生 IDE 发行包。

## 目录结构

```text
distribuild/
├── launcher.exe # 零黑窗桌面启动入口（PE GUI 子系统：双击启动 DIT Studio，或静默运行 GUI 脚本；CLI 请统一使用 bin\dit.exe）
├── bin/         # DIT 核心引擎 (Windows x64/x86, Linux x64/ARM64, macOS x64/ARM64) 与独立打包宿主 runners/
├── ide/         # 纯 aardio GPUI 原生硬件加速 IDE 源码（零 WebView、免编译直跑：runtime/ + runtime/lib/ditide/ + assets/ + extensions/vscode/）
├── plugins/     # 动态多语言 Agent 插件包 (plugin.json + main.{lua,aardio} + SKILL.md，支持热重载)
├── lib/         # 按语言分目录的标准库 (lib/aardio/、lib/lua/、lib/php/ 等，各语言运行时自动去语言前缀映射)
├── example/     # 开箱即跑示例 (games 小游戏集 / dit 多语言基准 / hpsocket / aardio / lua / php / polyglot / tests)
└── help/        # 快速指南、完整 aardio 教程与 19 份渐进式 aardio-ai-docs 参考文档
```

## 快速开始

```powershell
# 1. 运行官方小游戏示例（Direct2D / CoreGraphics GPU 硬件加速，零外部依赖）
.\bin\dit.exe run .\example\games\01_galaga_bee.aardio
.\bin\dit.exe run .\example\games\02_typing_master.aardio

# 2. 运行 aardio 标准库示例（双架构自动发现 ../lib/ 下 DIT 统一标准库）
.\bin\dit.exe run .\example\aardio\01_hello_stdlib.aardio

# 2. 运行 Lua 5.5 多线程共享与异步 IO 示例
.\bin\dit.exe run .\example\lua\01_lua55_aio_sync.lua

# 3. 剖析 aardio Tier B x64 JIT 热循环
.\bin\dit.exe profile .\example\aardio\02_jit_hot_loop.aardio

# 4. 启动独立 DIT Studio（AI 对话优先 + 独立运行时管理区 + 中英双语）
.\ide\start-studio.cmd

# 5. 打包多语言零解压独立单文件 EXE（Lua 5.5 + aardio + JSON 资源）
.\bin\dit.exe build .\example\polyglot\main.aardio \
  --preload .\example\polyglot\helper.lua \
  --asset .\example\polyglot\config.json -o .\polyglot-demo.exe
```

更多详细说明请查阅：[AARDIO-TUTORIAL.md](AARDIO-TUTORIAL.md) · [CLI.md](CLI.md) · [IDE.md](IDE.md) · [PACKAGING.md](PACKAGING.md) · [aardio-ai-docs/README.md](aardio-ai-docs/README.md)
