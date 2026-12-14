# 03. 多项目托管（`RtProjectHub`）与会话执行引擎（`RtVmSession`）

> **状态**：已全面落地，现为 DIT CLI `repl`、JSON-RPC 2.0、MCP v2、DIT Studio 运行时管理器与单进程多 VM 自动化测试框架的统一内核基础。

---

## 1. 核心架构：共享 VM vs 独享 VM 双模式

DIT 在 `src/vm/` 层将**项目生命周期（`RtProjectHub` / `RtProject`）**与**交互会话（`RtVmSession`）**解耦，使单个 OS 进程可同时托管多个强隔离或共享协作的脚本世界：

| 运行模式 | `project_id` 传入方式 | 行为与资源模型 | 典型场景 |
|---|---|---|---|
| **共享命名项目（Shared VM）** | 非空字符串（如 `"demo"`、`"aardio-win"`） | 多个会话/多种语言共享同一个 `RtProject`（同一 `RtVM`、GC 堆、`shared_data`、`import_cache`、`dll_cache` 与预热标准库），以每项目独立 `PalMutex` 保护并发 | REPL 跨语言切换、Studio 常驻项目、AI Agent 多轮调试、高复用批量测试（实测 89.8% 复用率） |
| **独享匿名项目（Isolated VM）** | `NULL` 或 `""` | 创建完全私有的匿名 `RtProject`，零数据共享、零污染，会话关闭（`ref_count == 0`）时立即完整销毁回收 | 互不干扰的单文件运行、沙箱任务、隔离语义回归测试 |

---

## 2. 四层职责划分

| 层 | 目录 | 实际职责 |
|---|---|---|
| **核心层** | `src/core/` | `rt_resident_seed_proto` 增量登记 UTF 驻留串；`rt_gc_destroy` / `rt_arena_free` 零泄漏释放；`rt_shared` 进程级只读池 |
| **语言插件层** | `src/langs/*/` | 编译入口、`RT_LANG_COMPILE_INCOMPLETE` 精确续行判断、`RT_COMPILE_F_AUTO_EXPR` 表达式自动求值、按语言环境表 `install_stdlib` 与 `format_error` |
| **VM 托管层（主体）** | `src/vm/vm_project.{c,h}` + `src/vm/vm_session.{c,h}` | `RtProjectHub` 线程安全注册表与引用计数、`RtProject`（每语言隔离 `env` + `shared_data` + `cross_root` 沙箱）、`RtVmSession`（`open`/`eval`/`reset`/`close`）、跨轮错误卫生复原 |
| **应用与协议层** | `src/app/` + `src/ide/ide_ws.c` | CLI `dit repl`；`dit rpc` / `dit mcp` / `dit serve` 的 `sessionId`/`projectId` 路由、输出捕获、运行时遥测（项目数/线程/RSS/GC/Arena）与前端控制 |

---

## 3. 核心接口契约

与 [src/vm/vm_project.h](../../src/vm/vm_project.h) 及 [src/vm/vm_session.h](../../src/vm/vm_session.h) 一致：

```c
typedef struct RtVmSessionOpts {
    RtProjectHub *hub;           /* 可选命名项目注册表（NULL -> 独立匿名项目） */
    const char   *project_id;    /* NULL/"" -> 独享隔离 VM；非空 -> 共享命名 VM */
    const char   *default_lang;  /* 默认语言插件名（"lua" / "aardio" / "php" ...） */
    uint64_t      max_steps;     /* 单轮执行步数预算 */
    const char   *app_base;      /* 应用/项目基准目录 */
    uint32_t      flags;         /* AUTO_EXPR / DRAIN_PER_TURN / PERSIST_TOP_VAR */
    RtPrintHook   print_hook;
    void         *print_ud;
} RtVmSessionOpts;

RtVmSession  *rt_vm_session_open(const RtVmSessionOpts *opt, RtError *err);
RtVmSessionRc rt_vm_session_eval(RtVmSession *s, const char *lang_override,
                                 const char *src, size_t len,
                                 const char *chunkname, Value *out, uint32_t cap,
                                 int *nout, RtError *err);
int           rt_vm_session_reset(RtVmSession *s, RtError *err);
void          rt_vm_session_close(RtVmSession *s);
```

---

## 4. 关键工程保证（已全部落地）

1. **零泄漏销毁闭环**：`rt_vm_destroy` / `rt_project_destroy` 按「后台线程收敛 → 锁与句柄释放 → `rt_gc_destroy` → 托管 chunk 释放 → `rt_arena_free`」严格回收，常驻服务单进程执行数千次独享/共享 VM 切换无内存泄漏。
2. **跨轮错误卫生复原**：单轮抛出运行时错误或触发 `max_steps` 预算中止后，自动重置 `guard_steps`、恢复帧栈与纤程状态并清理异常标记，同一共享 VM 可无缝继续下一轮求值。
3. **精确多行续行与表达式求值**：由各语言编译器返回 `RT_LANG_COMPILE_INCOMPLETE` 驱动 REPL 续行；交互模式启用 `RT_SESSION_F_AUTO_EXPR` 支持单表达式直出结果，文件执行模式显式关闭 `auto_expr=0`。
4. **单进程多 VM 自动化测试底座**：[tests/dit_vm_harness.py](../../tests/dit_vm_harness.py) 基于单个常驻 `dit serve` 进程，通过 WebSocket JSON-RPC 驱动共享/独享 VM 与 Win32 GUI 自动闭环，支撑 [test_dit_vm_suite.py](../../tests/test_dit_vm_suite.py) 与全量 1,095 例官方 aardio 矩阵回归。
