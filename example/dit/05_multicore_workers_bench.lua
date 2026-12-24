-- @lang lua
-- example/dit/05_multicore_workers_bench.lua
-- DIT 多核并发 Worker + 无锁原子计数 (`sync.atomic`) 吞吐基准

print("=== DIT Multi-Core Workers & Atomic Sync Benchmark ===")
print("  AIO backend:", aio.backend())

local workers = 4
local iters = 200000
local ctr = sync.atomic("dit_bench_atomic_ctr", 0)
ctr:set(0)

local t0 = os.clock()
local s = 0
for i = 1, workers * iters do
  s = s + 1
end
local single_ms = (os.clock() - t0) * 1000.0
print(string.format("  Single-thread loop (%d) : %7.2f ms", workers * iters, single_ms))

local t1 = os.clock()
local res = aio.workers(workers, "lua", string.format([[
  local c = sync.atomic("dit_bench_atomic_ctr")
  local acc = 0
  for i = 1, %d do
    acc = acc + i
  end
  c:add(%d)
  return acc
]], iters, iters))
local multi_ms = (os.clock() - t1) * 1000.0

local total_atomic = ctr:get()
assert(total_atomic == workers * iters, "atomic mismatch: " .. tostring(total_atomic))
assert(#res == workers)
print(string.format("  %d-Worker parallel (%dx%d) : %7.2f ms  (atomic=%d, worker1_sum=%s)",
  workers, workers, iters, multi_ms, total_atomic, tostring(res[1])))
print("=== MULTICORE_BENCH_OK ===")
