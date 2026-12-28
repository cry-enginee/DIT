-- plugins/dit-perf-advisor/main.lua
-- Example DSH/Cordis-style dynamic Agent plugin written in Lua 5.5!
-- Demonstrates: `inject`, `ctx.tools.register`, `ctx.systemPrompt.registerSection`,
-- `ctx.hooks.waterfall`, and automatic scope cleanup (`ctx.effect`) on hot unload/reload.

global dit, math, os, string, tonumber, tostring, type, pcall

return {
  name = "dit-perf-advisor",
  version = "1.0.0",
  inject = { "tools", "systemPrompt", "hooks" },

  apply = function(ctx, config)
    local stats = { calls = 0, totalMs = 0 }

    -- 1. Register a dynamic Agent tool callable by AI & RPC
    ctx.tools.register({
      name = "dit_perf_benchmark",
      category = "performance",
      description = "Run a quick multi-language compute micro-benchmark in the active DIT VM (lua / aardio-jit / aardio / teal / php / js) and return elapsed milliseconds and ops/sec.",
      parameters = {
        type = "object",
        properties = {
          lang = { type = "string", enum = { "lua", "aardio-jit", "aardio", "teal", "php", "js" } },
          iterations = { type = "integer" },
        },
      },
      execute = function(args)
        local lang = (args and type(args.lang) == "string") and args.lang or "aardio-jit"
        if lang ~= "lua" and lang ~= "aardio-jit" and lang ~= "aardio" and lang ~= "teal" and lang ~= "php" and lang ~= "js" then
          return { ok = false, lang = lang, error = "unsupported language: " .. tostring(lang) }
        end
        local n = tonumber(args and args.iterations) or (config and config.defaultIterations) or 200000
        if n ~= n or n == math.huge or n == -math.huge then n = 200000 end
        n = math.floor(n)
        if n < 1000 then n = 1000 end
        if n > 2000000 then n = 2000000 end

        local code
        if lang == "lua" then
          code = string.format("local s = 0; for i = 1, %d do s = s + i end; return s", n)
        elseif lang == "teal" then
          code = string.format("local s: integer = 0; for i = 1, %d do s = s + i end; return s", n)
        elseif lang == "php" then
          code = string.format("<?php $s = 0; for ($i = 1; $i <= %d; $i++) { $s += $i; } return $s;", n)
        elseif lang == "js" then
          code = string.format("let s = 0; for (let i = 1; i <= %d; i++) s += i; return s;", n)
        else
          code = string.format("var s = 0; for(i = 1; %d; 1){ s = s + i; }; return s;", n)
        end

        local t0 = os.clock()
        local ok, res = pcall(dit.eval, lang, code, "<dit_perf_benchmark>")
        local ms = (os.clock() - t0) * 1000.0
        if not ok then
          return { ok = false, lang = lang, error = tostring(res) }
        end
        local mops = ms > 0.001 and ((n / ms) / 1000.0) or 0
        return {
          ok = true,
          lang = lang,
          iterations = n,
          result = res,
          elapsedMs = tonumber(string.format("%.2f", ms)),
          mopsPerSec = tonumber(string.format("%.1f", mops)),
        }
      end,
    })

    -- 2. Register an ordered System Prompt section (dsh-system-prompt pattern)
    ctx.systemPrompt.registerSection({
      id = "plugin:perf-advisor",
      order = 4200,
      content = "Performance Plugin (`dit-perf-advisor`): Use `dit_perf_benchmark` to compare live Tier B x64 Loop JIT vs interpreter throughput across `lua`, `aardio-jit`, `teal`, `php`, `aardio`, and `js`.",
    })

    -- 3. Register a tool-execution middleware hook (auto-cleaned on unload!)
    ctx.hooks.waterfall("tool/after-execute", function(res, next)
      stats.calls = stats.calls + 1
      stats.totalMs = stats.totalMs + (tonumber(res and res.elapsedMs) or 0)
      return next(res)
    end)

    ctx.log("dit-perf-advisor loaded (defaultIterations=" .. tostring((config and config.defaultIterations) or 200000) .. ")")

    -- Optional explicit disposer returned from apply()
    return function()
      stats.calls = 0
      stats.totalMs = 0
    end
  end,
}
