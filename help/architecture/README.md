# DIT 系统架构设计文档总览

> **项目根目录**：`D:\dit`  
> **当前基线**：纯 C11（Zig CC / Clang）**模块化、多语言（6 语言族 / 8 插件）、跨平台（Windows x64/x86 + Linux x64/ARM64 Headless）脚本运行时与 AI 原生 IDE**，M0–M5 与核心引擎主线均已落地并纳入 6 目标 27 产物零告警门禁。

---

## 1. 架构设计文档索引

| 文档 | 核心主题 | 当前状态 |
|---|---|---|
| [01-modular-cross-platform.md](01-modular-cross-platform.md) | 跨平台模块化分层、11 组 `src/pal/` 平台抽象、Windows 全功能 vs Linux x64/ARM64 Headless 裁剪矩阵、4 ABI FFI | 已落地 |
| [02-multi-lang-plugin.md](02-multi-lang-plugin.md) | 多语言插件体系：6 语言族 / 8 插件（`aardio`/`aardio-jit`/`lua`/`lua54`/`teal`/`starlark`/`js`/`php`）、`RtDialectFlags`、同 VM 互调与 `lib/<lang>/` 自动映射 | 已落地 |
| [03-repl-session-exec.md](03-repl-session-exec.md) | `RtProjectHub`（共享 VM vs 独享 VM 多项目托管）与 `RtVmSession` 跨轮会话执行引擎，支撑 REPL / RPC / MCP / WS / 单进程多 VM 测试 | 已落地 |
| [04-jit-tier-b.md](04-jit-tier-b.md) | 性能主线（冷热分层 `-O3`/`-Os` + computed-goto + IC）与已落地的档 B x64 Loop JIT（Win64 & Linux SysV W^X，OSR + Deopt + `dit profile`） | 一～三期已落地 |
| [05-ai-native-ide.md](05-ai-native-ide.md) | AI 原生 IDE「一脑三端」架构：纯 C 无头大脑（`src/ide/`）、自举脚本运行时（`studio/runtime/`）、DIT Studio Web/WebView2 薄壳与 VS Code 扩展（M0–M5） | M0–M5 已落地 |
| [06-concurrency-security-and-packaging.md](06-concurrency-security-and-packaging.md) | 进程级只读共享池 + Proactor AIO + 可外置 TLS + 纯 C 密码内核、`DITPK01` 零解压跨语言打包与 `lib/<lang>/` 多语言标准库分层体系 | 已落地 |
| [07-module-loader-and-packer.md](07-module-loader-and-packer.md) | 独立模块解析底座 `src/pkg/`、独立打包器 `src/packer/`、移除 `lib-x64` 统一 `lib` 根、`dit.toml` 集成 `[imports]`/`[remote]` 与 URL/在线包固化/热加载 | 已落地 |

---

## 2. 配套工程文档与行为规格真源

- **项目地图与模块导航**：[../PROJECT-MAP.md](../PROJECT-MAP.md)
- **测试与新增/修改流程（SOP）**：[../DEVELOPMENT-WORKFLOW.md](../DEVELOPMENT-WORKFLOW.md) · [../../tests/README.md](../../tests/README.md)
- **里程碑进度与性能总账**：[../PROGRESS.md](../PROGRESS.md)
- **多语言规格与证据库**：
  - aardio（447 项 L1 规格 / 1678 条实证）：[../../lang/aardio/README.md](../../lang/aardio/README.md)
  - Teal / Starlark / JS / PHP 8 规格：`lang/teal/`、`lang/starlark/`、`lang/js/`、`lang/php/`
  - Lua 5.4 / 5.5 官方参考套件与差分报告：`example/lua/`

---

## 3. 架构演进状态与后续主线

```text
已落地主线（DIT 2.0 现状）：
  ├─ 跨平台底座：11 组 PAL 原语 + 4 ABI FFI (Win64/Win32/SysV-x64/ARM64) + 6 目标 27 产物零告警构建
  ├─ 统一虚拟机：16B Value + 连续值栈/非递归 CallInfo + Shape/IC + 三色 GC + RtProjectHub/RtVmSession
  ├─ 6 语言族 8 插件：aardio (.aau) + aardio-jit (JIT) + Lua 5.5/5.4 + Teal + Starlark + JS + PHP 8
  ├─ 档 B x64 Loop JIT：跨 Win64/Linux SysV W^X，多槽 OSR + Deopt，覆盖 lua/teal/aardio-jit/php
  ├─ 并发与安全：rt_shared 只读池 + Proactor AIO (IOCP/io_uring/epoll) + 可外置 TLS + 纯 C 密码内核
  ├─ AI 原生 IDE (M0–M5)：src/ide/ 纯 C 大脑 + studio/ (Web/WebView2/智能启动器) + extensions/vscode/
  └─ 标准库与打包：lib/<lang>/ 自动去前缀映射 + DITPK01 零解压跨平台打包 + runtime/distribuild/ 分发树

后续按需演进方向：
  ├─ 解释器 Phase C：CALL 滑动参数窗口、小表 NEWTABLE 合并分配、模式匹配位图查表
  ├─ Tier B JIT 四期（可选）：短小叶闭包单态内联，缩短与 LuaJIT 在高密度闭包调用场景的差距
  ├─ 生态兼容深化：aardio 官方示例与 Win32/COM 深化、Lua 5.5 官方套件 57 例持续收敛
  └─ 动态插件 ABI（按需）：在接口完全冻结后支持经 pal_dl 动态加载外部语言插件（.dll / .so）
```
