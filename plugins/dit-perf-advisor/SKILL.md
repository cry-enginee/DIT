---
name: dit-perf-advisor
description: Measure and optimize hot loops across Lua 5.5, aardio-jit, Teal, and PHP 8 Tier B x64 Loop JIT inside DIT.
---

# DIT Performance Advisor Skill

- Prefer `aardio-jit` (`.aarjit`), `Lua 5.5` (`.lua`), `Teal` (`.tl`), or `PHP 8` (`.php`) for compute-heavy numeric loops to trigger Tier B x64 Loop JIT.
- Keep loop accumulators typed (integer/float) and avoid mixed-type table mutations inside hot loops to maintain `deopts = 0`.
- Call `dit_perf_benchmark` to verify real elapsed milliseconds and `M ops/sec`.
