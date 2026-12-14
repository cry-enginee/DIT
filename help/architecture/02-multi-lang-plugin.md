# 02. 多语言插件化架构设计（6 大语言族 / 8 套插件）

> **状态**：一、二期及多语言扩展已全面落地（6 语言族 / 8 套插件静注册于同一纯 C 微内核，支持同 VM 零拷贝互调与统一 `lib/<lang>/` 自动去前缀映射）。

---

## 1. 架构总览与核心约束

1. **前端与标准库插件化**：词法/语法分析、代码生成、标准库装配、模块加载器、错误渲染与未闭合续行检测全部收口于 `src/langs/<lang>/`。
2. **VM 热路径零插件虚调用**：绝不在字节码主循环内对算术/表读写/真值判断做外部函数指针回调；语言微语义差异通过 `RtProto.dialect_flags` 与超集 opcode 静态门控。
3. **同 VM 零拷贝互调**：同一 `RtProject` 内，不同语言拥有各自隔离的全局环境表（`RtProjectLangSlot.env`），但共享同一 `RtVM`、GC 堆与 `project_shared` 数据总线，闭包可直接跨语言互调且各自保持本语言 `dialect_flags`。
4. **统一 `lib/<lang>/` 自动去前缀映射**：所有语言标准库按语言目录存放于 `lib/<lang>/`，运行时通过 `rt_lang_collect_lib_dirs()` / `rt_lang_resolve_lib_file()` 自动解析，用户代码无需写语言前缀。

```text
+-----------------------------------------------------------------------------+
| 宿主层: src/app/ (CLI / REPL / Debug / RPC / MCP / dit_runner) + src/ide/    |
+-----------------------------------------------------------------------------+
| 语言插件层 (src/langs/, RtLangPlugin 静态注册表 + lib/<lang>/ 解析底座)       |
|  aardio (.aau) | aardio-jit (JIT) | lua (5.5) | lua54 | teal | starlark | js | php |
+-----------------------------------------------------------------------------+
| 跨平台统一核心: src/pal/ + src/core/ + src/vm/ + src/ffi/ + src/jit/ + debug |
|  - 统一 16B Value / Shape+IC RtTable / 三色 GC / 连续值栈 RtFiber             |
|  - 超集寄存器字节码 (RT_OP_*) + 61 指令 .aau ISA 兼容路径 + Dialect 门控       |
+-----------------------------------------------------------------------------+
| 条件平台模块: src/mods/{win32, com, posix} (受 DIT_MOD_* 门控)               |
+-----------------------------------------------------------------------------+
```

---

## 2. 已落地 8 套语言插件与语义边界

| 插件名 | 扩展名 | `RtDialectFlags` 核心组合 | 编译路径与运行模式 |
|---|---|---|---|
| `aardio` | `.aardio`, `.aau` | `ZERO_IS_FALSY \| UNDERSCORE_RO \| CONSTS_RO \| OWNER_R0 \| AAU_ISA` | `aau_compile` → 61 操作码 `.aau` 字节码对齐引擎（支持 `dumpcode`/`loadcode` `=aardio\x10` 与全量 `lib/aardio/`） |
| `aardio-jit` | `.aarjit` | `ZERO_IS_FALSY \| UNDERSCORE_RO \| CONSTS_RO \| OWNER_R0` | `aardio_spec_compile` → 直出 DIT 超集 `RT_OP_*`，享单态 IC 与 **Tier B x64 JIT** |
| `lua` | `.lua` | `META_DOUBLE_US \| LUA_INT64 \| LUA_TBC \| LUA55` | 惰性 `expdesc` 编译器（Lua 5.5 默认：`global`、只读 `for`、`...t`、`table.create`、`<close>`）+ **Tier B x64 JIT** |
| `lua54` | `.lua54` | `META_DOUBLE_US \| LUA_INT64 \| LUA_TBC \| LUA54_COMPAT` | Lua 5.4 兼容模式（`global` 作标识符、可变 `for` 变量）+ **Tier B x64 JIT** |
| `teal` | `.tl`, `.d.tl` | `META_DOUBLE_US \| LUA_INT64 \| LUA_TBC \| LUA55 \| TEAL` | 静态类型检查 + 行号 1:1 保留类型擦除，100% 复用 `lang-lua` 运行时与 **Tier B x64 JIT** |
| `starlark` | `.star`, `.bzl` | `PY_TRUTHY \| STARLARK` | 缩进词法/AST、0-based 切片、推导式、`load()` 缓存与递归 `RtTable.frozen` 冻结 |
| `js` | `.js`, `.mjs` | `JS_SEMANTICS` | ES5 + 核心 ES6 子集、词法 `this`、`class`/`extends`、`RtFiber` 驱动 `Promise`/`async`/`await`、ESM 与轻量 `RegExp` |
| `php` | `.php`, `.phtml` | `PHP`（`vm_truthy_php()`） | PHP 8 模板/脚本双模、保序 CoW `PhpArray`/`&$ref`、OOP/Trait/LSB/`Generator`、纯 C PCRE + **Tier B x64 JIT** |

---

## 3. 实际 `RtLangPlugin` 与 `RtDialectFlags` 契约

与 [src/core/proto.h](../../src/core/proto.h) 和 [src/langs/lang_plugin.h](../../src/langs/lang_plugin.h) 严格一致：

```c
typedef enum RtDialectFlags {
    RT_DIALECT_NONE           = 0u,
    RT_DIALECT_ZERO_IS_FALSY  = 1u << 0, /* aardio: 0 为假 */
    RT_DIALECT_UNDERSCORE_RO  = 1u << 1, /* aardio: _field 只读保护 */
    RT_DIALECT_CONSTS_RO      = 1u << 2, /* aardio: ::Const 只读保护 */
    RT_DIALECT_OWNER_R0       = 1u << 3, /* aardio: 隐式 owner 在 R0 */
    RT_DIALECT_META_DOUBLE_US = 1u << 4, /* Lua: __index/__add; aardio: _get/_add */
    RT_DIALECT_LUA_INT64      = 1u << 5, /* Lua 5.4+: 64 位整型与位运算 */
    RT_DIALECT_LUA_TBC        = 1u << 6, /* Lua 5.4+: <close> 作用域清理 */
    RT_DIALECT_LUA55          = 1u << 7, /* Lua 5.5 特性集 */
    RT_DIALECT_LUA54_COMPAT   = 1u << 8, /* Lua 5.4 兼容开关 */
    RT_DIALECT_AAU_ISA        = 1u << 9, /* aardio 61 操作码 .aau ISA */
    RT_DIALECT_TEAL           = 1u << 10,
    RT_DIALECT_PY_TRUTHY      = 1u << 11,
    RT_DIALECT_STARLARK       = 1u << 12,
    RT_DIALECT_JS_SEMANTICS   = 1u << 13,
    RT_DIALECT_PHP            = 1u << 14
} RtDialectFlags;

typedef struct RtLangPlugin {
    const char *name;
    const char *const *exts;
    uint32_t dialect_flags;

    RtLangCompileRc (*compile)(RtArena *arena, const char *src, size_t len,
                               const char *chunkname, uint32_t compile_flags,
                               RtProto **out_proto, RtError *err);
    int  (*install_stdlib)(struct RtVM *vm, RtTable *lang_env,
                           RtTable *project_shared, RtError *err);
    void (*format_error)(struct RtVM *vm, const RtError *err, char *buf, size_t cap);
} RtLangPlugin;
```

---

## 4. 跨语言互调与安全门控

- **数据共享**：各语言通过 `shared`（PHP 中为 `dit_shared()`）访问同一个 `RtProject.shared_data` 表，对象与函数闭包零拷贝传递。
- **动态求值原语**：支持 `dit.eval(lang, code)`、`dit.runFile(path)`、`dit.langs()` 等安全受控互调原语；受 `RtProject.deny_cross_exec`、`cross_root` 沙箱根与 `cross_depth` 重入深度保护。
- **跨语言错误栈**：`src/debug/rt_debug.c` 统一采集跨越 `lua ↔ aardio ↔ aardio-jit ↔ teal ↔ starlark ↔ js ↔ php` 的完整调用链，按帧标注语言标签渲染 Python 风格 Traceback。

---

## 5. `lib/<lang>/` 自动去语言前缀映射

`src/langs/lang_plugin.c` 提供统一搜索底座：
- `rt_lang_collect_lib_dirs(vm, lang_name, out_dirs, max_dirs)`：按 `script_dir → app_base → . → exe → exe/.. → exe/../..` 探测存在的 `<base>/lib/<lang_name>/` 目录并自动去重；
- `rt_lang_resolve_lib_file(vm, lang_name, rel_path, suffixes, out_path, out_cap)`：统一按候选后缀解析模块文件。

各语言插件均已接入该底座：
- **aardio**：`import console` / `~/lib/builtin/_.aardio` 自动解析至 `lib/aardio/`（x64 校验 DIT 源码头 → 本地 `lib/` → 回退官方 `lib-x64/`）；
- **Lua / Teal**：`package.path` 自动追加 `lib/lua/?.lua;lib/lua/?/init.lua`（Teal 同步追加 `lib/teal/?.tl;lib/teal/?/init.tl`）；
- **PHP / JS / Starlark**：`require`/`include`、`import`、`load()` 相对路径未命中时自动回退至 `lib/<lang>/`。

---

## 6. 扩展语言准入分级（长期原则）

| 档位 | 代表语言 | 状态 / 准入策略 |
|---|---|---|
| **T1（同源高复用）** | `lua` (5.5/5.4)、`aardio`/`aardio-jit`、`teal` | **已全部落地**；原生共享 16B `Value`、表/IC 与 Tier B x64 JIT |
| **T2（实用脚本子集）** | `starlark`、`js`（ES5/核心 ES6）、`php`（PHP 8 精简现代子集） | **已全部落地**；按轻量嵌入式场景裁剪，不盲目追求 100% 浏览器/CPython 历史包袱 |
| **T3（原生生态）** | C / Rust / Go / C# / Java | 不做成 VM 语法插件，统一经 `src/ffi/`（4 ABI）或桥接库互调 |
