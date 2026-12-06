# 04. 性能主线与档 B（x64 Loop JIT）架构说明

> **状态**：解释器优化（冷热分层编译 + Phase A/B + 连续值栈 + 单态 IC）与 **档 B x64 Loop JIT（一～三期）均已落地**，覆盖 Windows x64 与 Linux x64，实测 Lua 5.5 综合基准反超官方 Lua 5.5.0 **1.72x**、PHP 数值热点循环加速 **~30x+**。

---

## 1. 性能路线硬决策

1. **纯 C11 + Zig CC/Clang 主线**：冷热分层编译（[tools/build.py](../../tools/build.py) `HOT_SRCS` 用 `-O3`，其余冷路径用 `-Os`，全链路 `-flto=thin`），在压缩二进制体积的同时吃满热路径优化。
2. **跳过低性价比 Baseline JIT（档 A）**：直接先做完解释器高收益底座，再落地 **档 B（仅 x64 类型特化 Loop JIT）**；Windows x86 与 Linux ARM64 自动回落纯解释器，保证 100% 语义同源。
3. **跨语言共享红利**：所有发射到 DIT 统一超集字节码（`RT_OP_*`）的语言自动共享解释器与 JIT 优化——当前已覆盖 **`lua`、`lua54`、`teal`、`aardio-jit`、`php`**。

---

## 2. 解释器核心优化底座（全架构共享）

- **computed-goto 线程化分发**：`src/vm/vm_exec.c` + `src/vm/vm_exec_body.inc` 采用双循环分离——未启调试时走零开销 `vm_exec_run_fast`，开启断点/单步时切入 `vm_exec_run_debug`。
- **每纤程连续值栈 + 非递归 `CallInfo`**：`src/core/fiber.c` 为主线程与每个 `RtFiber` 维护连续可扩容 `RtExecStack` 与侵入式降序打开态 `open_uvs` 链表，消除逐帧堆分配并支撑 5 万+ 深度真尾递归。
- **Shape 版本号 + 单态内联缓存（IC）**：`GETGLOBAL` / `SETGLOBAL` / `GETFIELD` / `SETFIELD` 命中缓存槽位时 O(1) 直访表项。
- **热指令特化与安全点收敛**：`EQ`/`LT`/`LE`/`TEST` 数值内联 + 后继前向 `JMP` 融合、`ADD_RR`/`FORLOOP_INT` 特化、`(INT64, INT)` 混合快路径、`VM_SAFEPOINT` 仅挂堆分配点。
- **Lua Phase A 惰性 `expdesc` 编译器**：RK 常量直操、单左值目标重定向、表访问零多余 `MOVE`。

---

## 3. 已落地的档 B x64 Loop JIT 架构（`src/jit/jit_x64.c`）

1. **多槽位 OSR 与黑名单快跳**：
   - 每个 `RtProto` 内置 **4 槽多循环 JIT 缓存**；回边达到热度阈值后自动触发 OSR 编译切入原生机器码，黑名单循环在解释器内联快跳避免重复尝试编译。
2. **跨平台 W^X 代码页（`src/pal/pal_vmem.h`）**：
   - 统一通过 `pal_vmem` 申请可写页 → 发射 x64 机器码 → 切换 `RX` 只读可执行并刷新指令缓存（Windows `VirtualAlloc`/`VirtualProtect`，Linux `mmap`/`mprotect`），杜绝常驻 `RWX` 页；
   - 外部 C helper 调用自动按目标平台适配 **Win64** 与 **Linux SysV AMD64** ABI。
3. **寄存器晋升与双数值模式**：
   - 最高晋升 **10 个热点寄存器**：I64 模式（4 GPR + 6 L1 栈槽）与 F64 模式（6 XMM + 4 L1 栈槽）；
   - 自动识别 Lua/PHP 64 位整数循环与 aardio-jit/Lua 浮点循环，支持 `ADD`/`SUB`/`MUL`/`DIV`/`IDIV`/`MOD`/`UNM` 以及原生 `BAND`/`BOR`/`BXOR` 位运算降级。
4. **表、数组、分支与标量 FFI 原生内联**：
   - 支持前向 DAG 分支、`arr_dense` 密集数组读写、表别名消除、多字段 `GETFIELD`/`SETFIELD`、通用索引 `GETTABLE`/`SETTABLE`/`SETI`、`RK` 布尔常量写；
   - 支持标量 `RtFfiBound` 原生内联直调（脚本层 FFI 循环达 **~3.5 ns/call**）。
5. **守卫（Guard）与精准反优化（Deopt）**：
   - 原生循环严格校验类型标签、`arr_dense`、无元表、边界与当前 `dialect_flags`；
   - 任意守卫失败立即将寄存器状态精确装箱写回 `regs[]`、同步 `pc` 与 `steps` 并无缝接回解释器，保证异常行号、调用栈、`try`/`pcall` 与纯解释器 100% 一致；
   - 开启调试模式或 `--max-steps` 越界时安全退回解释器。
6. **内置 JIT 剖析工具（`dit profile`）**：
   - `dit profile <script> [--lang ...]` 直接输出 JSON 剖析报告（`jitActive`、`compilesOk`、`deopts`、`codeBytes`、`elapsedMs` 与 GC 统计），并接入 DIT Studio 视图。

---

## 4. 实测加速收益概览

| 负载 | 纯解释器 (`JIT=0`) | 档 B x64 JIT (`JIT=1`) | 加速比 / 对照 |
|---|---:|---:|---|
| C 微基准 `lua55_src_loop (5M)` | 42.73 ms | **3.31 ms** | **12.9x** |
| C 微基准 `table_field_ic (2M)` | 21.26 ms | **1.88 ms** | **11.3x** |
| C 微基准 `script_ffi_loop (2M)` | 70.37 ms (35.2 ns) | **7.03 ms (3.5 ns)** | **10.0x** |
| Lua 综合 9 项基准 (`tests/bench_lua.lua`) | 642.57 ms | **291.06 ms** | 反超官方 Lua 5.5（500 ms）**1.72x** |
| PHP 8 10M 整数循环 (`php_stress.php`) | 437.5 ms | **0.0–15.5 ms** | **~30x+**（`deopts=0`） |

---

## 5. 后续可选优化（四期）

1. **解释器 Phase C（全架构共享）**：`CALL` 滑动参数窗口、小表 `NEWTABLE` 合并分配、模式匹配字符类位图查表。
2. **JIT 四期（可选）**：针对短小叶闭包（如 `bench_call_closure`）探索单态内联，进一步贴近 LuaJIT 极限。
