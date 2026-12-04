-- @lang lua
-- example/dit/02_lua55_jit_bench.lua
-- Lua 5.5 综合性能基准（涵盖整数热循环、浮点 π 逼近、分支预测、数组读写、表字段 IC、闭包调用、埃氏筛法）

local function bench(name, fn)
  local t0 = os.clock()
  local res = fn()
  local ms = (os.clock() - t0) * 1000.0
  print(string.format("  %-26s : %7.2f ms  (result=%s)", name, ms, tostring(res)))
  return ms, res
end

print("=== DIT Lua 5.5 Comprehensive Benchmark ===")

local _, r1 = bench("1. int_loop (5M)", function()
  local s = 0
  for i = 1, 5000000 do
    s = s + i
  end
  return s
end)
assert(r1 == 12500002500000)

local _, r2 = bench("2. float_leibniz_pi (2M)", function()
  local pi = 0.0
  local sign = 1.0
  for i = 0, 1999999 do
    pi = pi + sign / (2.0 * i + 1.0)
    sign = -sign
  end
  return string.format("%.6f", pi * 4.0)
end)
assert(r2 == "3.141592")

local _, r3 = bench("3. branch_loop (2M)", function()
  local s = 0
  for i = 1, 2000000 do
    if (i & 1) == 0 then s = s + i else s = s - (i >> 1) end
  end
  return s
end)
assert(r3 == 500001500000)

local _, r4 = bench("4. dense_array_rw (1M)", function()
  local a = {}
  for i = 1, 1000000 do a[i] = i end
  local s = 0
  for i = 1, 1000000 do s = s + a[i] end
  return s
end)
assert(r4 == 500000500000)

local _, r5 = bench("5. table_field_ic (2M)", function()
  local o = { x = 3, y = 4 }
  local s = 0
  for i = 1, 2000000 do
    s = s + o.x + o.y
  end
  return s
end)
assert(r5 == 14000000)

local _, r6 = bench("6. sieve_primes (100K)", function()
  local n = 100000
  local is_comp = {}
  local count = 0
  for i = 2, n do
    if not is_comp[i] then
      count = count + 1
      local j = i * i
      while j <= n do
        is_comp[j] = true
        j = j + i
      end
    end
  end
  return count
end)
assert(r6 == 9592)

print("=== LUA55_BENCH_OK ===")
