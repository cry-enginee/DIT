-- @lang teal
-- example/dit/06_teal_jit_bench.tl
-- Teal 静态类型 + Tier B x64 Loop JIT 综合性能基准

local function bench(name: string, fn: function(): any): any
  local t0: number = os.clock()
  local res: any = fn()
  local ms: number = (os.clock() - t0) * 1000.0
  print(string.format("  %-26s : %7.2f ms  (result=%s)", name, ms, tostring(res)))
  return res
end

print("=== DIT Teal Static-Typed Tier B JIT Benchmark ===")

local r1: any = bench("1. int_loop (5M)", function(): integer
  local s: integer = 0
  for i = 1, 5000000 do
    s = s + i
  end
  return s
end)
assert(r1 == 12500002500000)

local r2: any = bench("2. float_leibniz_pi (2M)", function(): string
  local pi: number = 0.0
  local sign: number = 1.0
  for i = 0, 1999999 do
    pi = pi + sign / (2.0 * i + 1.0)
    sign = -sign
  end
  return string.format("%.6f", pi * 4.0)
end)
assert(r2 == "3.141592")

local r3: any = bench("3. sieve_primes (100K)", function(): integer
  local n: integer = 100000
  local is_comp: {integer:boolean} = {}
  local count: integer = 0
  for i = 2, n do
    if not is_comp[i] then
      count = count + 1
      local j: integer = i * i
      while j <= n do
        is_comp[j] = true
        j = j + i
      end
    end
  end
  return count
end)
assert(r3 == 9592)

print("=== TEAL_BENCH_OK ===")
