# DIT 多语言性能基准示例库 (`example/dit/`)

本目录包含 DIT 多语言统一运行时与 Tier B x64 Loop JIT 的开箱即跑性能测试脚本：

| 脚本 | 考察内容 | 运行命令 |
|---|---|---|
| `01_polyglot_compute_bench.aardio` | **8 语言同 VM 算术热循环同台对比**（Lua 5.5 / Lua 5.4 / Teal / aardio-spec / aardio / PHP 8 / JS / Starlark） | `dit run example\dit\01_polyglot_compute_bench.aardio` |
| `02_lua55_jit_bench.lua` | **Lua 5.5 综合 6 项基准**（整数循环、浮点 π、分支、数组读写、表字段 IC、质数筛） | `dit run example\dit\02_lua55_jit_bench.lua` |
| `03_aardio_spec_jit_bench.aaspec` | **aardio-spec Tier B x64 JIT 专项基准**（可用 `dit profile` 查看 JIT OSR 与 0 Deopt） | `dit profile example\dit\03_aardio_spec_jit_bench.aaspec` |
| `04_cross_lang_zero_copy_bench.aardio` | **跨语言零拷贝 `shared` 总线互调与大表共享基准** | `dit run example\dit\04_cross_lang_zero_copy_bench.aardio` |
| `05_multicore_workers_bench.lua` | **多核 `aio.workers` 并发 + `sync.atomic` 无锁计数基准** | `dit run example\dit\05_multicore_workers_bench.lua` |

在 **DIT Studio IDE** 中，点击右侧活动栏 **`🧪 测试用例 → dit`** 即可一键查看源码、编译检查、单条或批量运行全部基准脚本。
