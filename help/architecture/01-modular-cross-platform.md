# 01. 跨平台模块化总架构（Windows 全功能 + Linux Headless）

> **状态**：已落地（6 编译目标全部 `-Wall -Wextra` 零告警，PAL 静态隔离门禁 0 违规）。  
> **目标**：以同一份纯 C11 代码库，通过编译期模块裁剪（`DIT_MOD_*`）与薄平台抽象层（`src/pal/`），同时产出 **Windows（`x64`/`x86` 全功能版）** 与 **Linux（`x86_64`/`arm64` Headless 无头版）**。

---

## 1. 产物定位与边界红线

| 产物形态 | 目标架构与构建目标 | 启用模块 | 典型场景 | 明确不做 |
|---|---|---|---|---|
| **`dit-win`** | Windows `x64`（`win-x64` / `win-x64-jit`）、`x86`（`win-x86`） | `core` + `vm` + 8 语言插件 + `mod-win32` + `mod-com` + `ffi-win{64,32}` + `memdll` + `ide` + `studio` | 桌面自动化、Win32 GUI、COM/OLE、aardio 全生态、DIT Studio 桌面版、多语言打包 | — |
| **`dit-linux`** | Linux `x86_64`（`linux-x64-headless` / `linux-x64-headless-jit`）、Linux `arm64`（`linux-arm64-headless`） | `core` + `vm` + 8 语言非 GUI 核心 + `mod-posix` + `ffi-{sysv_x64,arm64}` + `ide`（无头）+ `REPL/RPC/MCP/LSP/DAP/serve` | 服务端脚本、容器/CI 自动化、规则引擎、AI Agent/MCP 沙箱、`.so` 原生调用、跨平台独立 ELF | **严禁模拟 Win32 GUI、窗口消息循环、COM/OLE、注册表或 PE DLL** |

---

## 2. 三层代码隔离边界（PAL 硬隔离纪律）

| 层级 | 目录 | 隔离规则与编译约束 |
|---|---|---|
| **L0 跨平台纯核心** | `src/core/`、`src/vm/`、`src/debug/`、`src/langs/`、`src/ffi/`、`src/jit/`、`src/ide/`、`src/app/` | **严禁出现任何 `windows.h` 引用**（由 `tools/build.py` `check_gates()` 静态扫描强制阻断）；所有 OS 能力必须经 `src/pal/` 或 `src/mods/` 接口调用 |
| **L1 平台抽象层（PAL）** | `src/pal/`（11 组 `pal_*.h` + `*_win.c` + `*_posix.c`） | 只封装最小 OS 原语，**不包含任何语言或 VM 业务语义**；Win32 与 POSIX 各自仅在对应目标下编译链接 |
| **L2 平台专属模块与桌面壳** | `src/mods/{win32,com,posix}/`、`studio/host/` | 受 `DIT_MOD_WIN32`、`DIT_MOD_COM`、`DIT_MOD_POSIX` 编译期门控；Linux 下访问未启用 Win32/COM 能力必须返回明确 `E_UNSUPPORTED_PLATFORM`，禁止崩溃 |

---

## 3. 平台抽象层 `src/pal/` 11 组契约

| 子接口 | Windows 实现 (`*_win.c`) | Linux/POSIX 实现 (`*_posix.c`) | 主要服务对象 |
|---|---|---|---|
| `pal_time.h` | `QueryPerformanceCounter` / `GetSystemTimePreciseAsFileTime` | `clock_gettime(CLOCK_MONOTONIC / REALTIME)` | 计时、超时、`time`、基准、剖析 |
| `pal_thread.h` | `CreateThread` / `CRITICAL_SECTION` / `CONDITION_VARIABLE` / TLS | `pthread_create` / `pthread_mutex_t` / `pthread_cond_t` / `pthread_key_t` | `thread`、`RtProjectHub` 锁、GC/共享池保护 |
| `pal_fiber.h` | `ConvertThreadToFiber` / `CreateFiber` / `SwitchToFiber` | 轻量汇编/上下文切换（`ucontext` 回退） | `src/core/fiber.c`、Lua `coroutine`、JS `Promise`、PHP `Generator` |
| `pal_dl.h` | `LoadLibraryW` / `GetProcAddress` / `FreeLibrary` | `dlopen` / `dlsym` / `dlclose` | `raw.loadDll`、Linux `.so`、外置 `dit-tls.{dll,so}` |
| `pal_vmem.h` | `VirtualAlloc` + `VirtualProtect` + `FlushInstructionCache` | `mmap` + `mprotect` + `__builtin___clear_cache` | FFI 回调跳板 + 档 B x64 JIT W^X 代码页 |
| `pal_fs.h` | UTF-8 ↔ UTF-16 Win32 文件/目录/路径/进程管道/控制台 TTY 检测 | POSIX `open`/`stat`/`opendir`/`fork+exec`/`pipe`/`isatty` | `io`、`lib/<lang>/` 解析、`import`/`require`、`dit build` |
| `pal_net.h` | Winsock2 环回/TCP Socket 抽象 | POSIX BSD Socket | `dit serve` 环回 WebSocket/HTTP 网关 |
| `pal_aio.h` | Windows IOCP + `getaddrinfo` 域名解析回退 | Linux `io_uring` / `epoll` Proactor | `src/vm/vm_aio.c`、多核 `aio.workers`、`hpsocket` |
| `pal_tls.h` | 优先 `pal_dl` 懒加载 `dit-tls.dll`（`DitTlsPluginV1`），回退 Schannel (`Secur32.dll`) | 优先 `pal_dl` 懒加载 `dit-tls.so`，回退 `libssl.so` | `AioConn.startTls`、`hpsocket.ssl`、DNS DoT/DoH |
| `pal_sys.h` | `BCryptGenRandom` / `RtlGenRandom` 等系统原语 | `getrandom()` / `/dev/urandom` 等系统原语 | `src/core/rt_crypto.c` CSPRNG、系统信息采集 |
| `pal_crash.h` | Win32 SEH 异常捕获与堆栈输出 | `sigaction` (`SIGSEGV`/`SIGBUS`/`SIGFPE`) + 信号栈 | 崩溃诊断与回归定位 |

---

## 4. FFI 跨平台分层与 4 套 ABI 后端

- **跨平台通用层**：签名解析与调用计划（`src/ffi/ffi_common.c`）、C 结构体对齐与布局（`src/core/rt_layout.c`）、值与原生内存封送（`src/core/rt_marshal.c`）、aardio 侧 `raw.*` 适配（`src/langs/aardio/aau_raw_ffi.c`）。
- **分架构 ABI 后端（`src/ffi/`，按构建目标选编其一）**：
  - `ffi_abi_win64.c`：Windows x64 fastcall（4 整参 `rcx/rdx/r8/r9` + `xmm0..3` + 32B shadow space）；
  - `ffi_abi_win32.c`：Windows x86 `stdcall` / `cdecl` / `fastcall`；
  - `ffi_abi_sysv_x64.c`：Linux x86_64 System V AMD64 ABI（6 整参 + 8 浮点）；
  - `ffi_abi_arm64.c`：Linux AArch64 AAPCS64 ABI（`x0..x7` + `v0..v7`）。
- **性能与隔离**：支持直调快路径、缓存 stub 与原生回调（C 微基准约 `12~26 ns/call`，x64 JIT 标量内联约 `3.5 ns/call`）；Windows PE 内存加载由 `DIT_MOD_MEMDLL` 独立门控。

---

## 5. `lang/aardio` 功能的平台归属分级

每个 aardio 规格（`lang/aardio/function/<族>/<slug>.md`）均标注 `platform_scope`：

| `platform_scope` | 含义 | Linux Headless 行为要求 |
|---|---|---|
| `portable_core` | 纯语言/算法/容器/字符串/数学/元表/协程 | 与 Windows 100% 行为与报错一致 |
| `posix_adapt` | 文件 IO、路径、线程、动态库 FFI、时间、网络、进程管道 | 核心契约一致；路径分隔符、OS 错误码、ABI 遵循 POSIX 规则 |
| `win32_only` | Win32 GUI/消息循环/`setprivilege`/`_HAPPICON`/`Kernel32` 等 | Linux 不注册该符号或调用时返回可控 `E_UNSUPPORTED_PLATFORM` |
| `com_only` | `com.*`、`VARIANT`、`IDispatch`、类型库 | Linux 关闭 `DIT_MOD_COM`，不注册或报 `E_UNSUPPORTED_PLATFORM` |

---

## 6. 跨平台编译与门禁矩阵

- **构建工具**：[tools/build.py](../../tools/build.py) 使用 Zig CC 冷热分层编译（热点文件 `-O3`，冷路径 `-Os`，全链路 `-flto=thin`，Linux 目标自动 `-s` strip）。
- **强制门禁**：
  1. UTF-8 无 BOM 检查（`src/**`、`tests/**` 0 违规）与 PAL 隔离检查（L0 零 `windows.h` 引用）；
  2. **6 目标 × 4 二进制 + 2 Studio 薄壳 + 1 智能启动器 = 27 产物全部 `-Wall -Wextra` 0 告警**；
  3. Windows `x64` / `x64-jit` / `x86` 自动运行 20 项 C 单测、CLI/IDE/M2–M5 E2E 与 C 微基准。
