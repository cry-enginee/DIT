# 06. 并发与安全底座、`DITPK01` 独立打包与多语言标准库架构

> **状态**：已全部落地，补齐 DIT 2.0 在高并发网络/加密、跨平台单文件发布与多语言分目录标准库三大维度的系统级架构设计。

---

## 1. 并发、网络与安全底座（零重型外部依赖）

### 1.1 进程级只读共享池与原子同步（`src/core/rt_shared.{c,h}`）
- 跨线程/多 `RtProject` 共享只读字节码与大字符串池，显著降低并发多项目场景的内存占用；
- 为全语言提供轻量跨线程原子与同步原语（如 `sync.atomic`），支撑多核无锁计数与协作。

### 1.2 跨语言 Proactor AIO（`src/pal/pal_aio_*.c` + `src/vm/vm_aio.{c,h}`）
- **底层事件模型**：Windows 采用 **IOCP**，Linux 采用 **`io_uring` / `epoll`**，通过 `pal_aio` 统一暴露异步 TCP/UDP/定时器/域名解析（`getaddrinfo` 回退）接口；
- **多核工作池**：`aio.workers(n, lang, code)` 支持在原生 OS 线程池上并行跑 Lua / aardio 等多语言计算或 IO 任务；
- **上层生态复用**：零外部 DLL 的纯 aardio `lib/aardio/hpsocket/` 全协议栈（TCP Pack/Pull/Agent、UDP、HTTP/WebSocket）直接建立在 `aio` 之上，在 Windows 与 Linux Headless 均可运行。

### 1.3 可外置 TLS 抽象（`src/pal/pal_tls_*.c`）
- 定义极简内存 BIO 插件 ABI `DitTlsPluginV1` 与可复用引用计数上下文 `PalSslCtx`：
  1. 优先经 `pal_dl_open` 懒加载外置 `dit-tls.{dll,so}`（支持 `DIT_TLS_LIB` 环境变量、同目录或 `lib/tls/`）；
  2. 无外置插件时，零依赖自动回退至 **Windows `Secur32.dll` + `Crypt32.dll` + `NCrypt.dll`（Schannel 客户端 & 服务端）** 或 **Linux / macOS `libssl.so` / `libcrypto.so`（OpenSSL `dlopen` 客户端 & 服务端）**；
  3. 双平台原生支持 **PEM 证书链/私钥**（文件或内存字符串，含 RSA PKCS#1/PKCS#8、ECDSA SEC1/PKCS#8 及加密私钥）与 **PFX/PKCS#12**（文件或内存字节 + 密码，Windows 临时 CNG 容器销毁时自动零残留删除）、**自定义 CA 校验**（`caFile`/`caPem`）与 **ALPN 协商**；
- 在 `vm_aio.c` 中透出 `aio.tlsBackend()`、`aio.tlsContext(opts)`、`aio.parseClientHello(data)` 及 `AioConn` 方法 `conn.startTls(opts)`、`conn.acceptTls(opts)`、`conn.tlsAlpn()`、`conn.peek([n [, exact]])`，并内置全双工写锁与读协调队列，驱动纯脚本 `hpsocket.ssl`、DNS DoT/DoH、**SNI 透传代理**与 **HTTPS MITM 中间人代理**。

### 1.4 精简纯 C 密码学内核（`src/core/rt_crypto.{c,h}`）
- 全语言共享 `crypto` 表，仅增加约 **+48~51 KB**（`-Os -flto=thin`），零外部 OpenSSL 静态链接膨胀；
- 内置：OS CSPRNG（经 `pal_sys`）、常量时间比较/清零、MD5 / SHA-1 / SHA-256 / SHA-512、HMAC、ChaCha20 / Poly1305 / RFC 8439 AEAD（含 OpenSSH 分包）、AES-128/192/256 CTR & GCM、X25519、Ed25519、`bcrypt_pbkdf`（BBP Pi 生成免静表）、4096-bit 蒙哥马利 `modPow`；
- 直接激活跨平台 `lib/aardio/crypt/`、DNS 客户端（`lib/aardio/dns/`）与纯 aardio RFC 4251–4254 SSH-2 / SFTP v3 客户端（`lib/aardio/ssh/`）。

---

## 2. `DITPK01` 零解压跨语言打包与发行架构

### 2.1 三件套解耦设计
| 组件 | 路径 | 职责 |
|---|---|---|
| **打包格式与内存 VFS** | `src/core/rt_bundle.{c,h}` | 定义 `DITPK01` 尾部追加格式、CRC-32 全量校验与只读内存 VFS，向所有语言暴露 `bundle.{info,exists,read,list,exec}` |
| **精简独立运行宿主** | `src/app/dit_runner.c` → `dit-runner-*` | 剥离全部 `src/ide/`（LSP/DAP/WS/MCP/DSG/UI）代码，仅保留核心 VM + 8 语言插件，体积极简 |
| **交叉打包器与校验器** | `src/ide/ide_build.c`（`dit build`） | 将入口脚本、`--preload` 跨语言脚本与 `--asset` 静态资源直接压接至目标平台 `dit-runner-*` 尾部；支持 Windows 毫秒级产出 Linux x64 / ARM64 ELF，并用 `dit build --inspect <bin>` 校验清单与 CRC-32 |

### 2.2 标准分发树（`tools/package_dist.py` → `runtime/distribuild/`）
- **根智能入口 `dit.exe`**：由 `studio/host/dit_launcher.c` 编译为 x86 CUI 单文件（~17.5 KB），按 `GetNativeSystemInfo` 自动择优：双击启动对应位数 `ide/dit-studio-win-{x64,x86}.exe`，CMD 无参进 REPL，CMD 带参自动按 `bin/dit-win-x64-jit.exe > bin/dit-win-x64.exe > bin/dit.exe > bin/dit-win-x86.exe` 执行并透传退出码与 `Ctrl+C`。
- **完整目录分工**：`bin/`（6 平台核心 + `runners/`）、`ide/`（完全外置 Studio 源码 + 薄壳 + VS Code 插件）、`lib/`（`aardio/` + `lua/` + `php/`）、`example/`（精选跨语言示例与基准）、`help/`（手册 + 18 份 `aardio-ai-docs` + 架构文档）。

---

## 3. 多语言分目录标准库体系（`lib/<lang>/`）

### 3.1 硬规范与目录隔离
- `D:\dit\lib\` 严格按语言分目录存放（禁止在 `lib/` 根目录散落任何语言模块）：
  - `lib/aardio/`：DIT 统一净室 x86/x64 aardio 标准库（`builtin/` 8 文件 + `win/`、`hpsocket/`、`zlib/`、`fsys/openXml/`、`crypt/`、`dns/`、`ssh/`、`console/` 等 50+ 包）；
  - `lib/php/`：PHP 8 瘦 C 内核配套外置纯 PHP 库（`builtin/` 5 自举文件 + `ext/` `spl_autoload_register` 懒加载扩展）；
  - `lib/lua/`、`lib/teal/`、`lib/js/`、`lib/starlark/`：各对应语言扩展库（按需扩展）。
- **自动去语言前缀**：所有语言插件统一调用 `rt_lang_collect_lib_dirs()` / `rt_lang_resolve_lib_file()`，脚本中一律写 `import console`、`require("dit_helpers")`、`require "ext/DateTime.php"`，无需写 `<lang>/` 前缀。

### 3.2 `lib/aardio/` 专属加载契约
1. **启动自举顺序（不可破坏）**：`"_" → "string" → "table" → "io" → "raw" → "thread" → "struct" → "math"`，`com` 按需导入；严禁在 C 层硬编码覆写 `lib/aardio/builtin/*.aardio` 已定义的标准库函数。
2. **4 层解析优先级**：
   - `x64`：DIT `lib/aardio/`（校验 DIT 源码头） → 项目本地 `lib/` → 回退官方转写 `lib-x64/`；
   - `x86`：DIT `lib/aardio/` → 项目本地 `lib/` → 传统官方 `lib/`。
3. **双架构统一**：DIT 净室 `lib/aardio/` 一份源码同时兼容 x86 与 x64（按 `_WIN64` / `raw.sizeof("pointer")` 处理指针与结构体差异），并支持通过 `tests/test_dit_lib.aardio`、`tests/test_xlsx_lib.aardio`、`tests/test_ssh_dns_crypto.aardio` 双架构全绿验证。
