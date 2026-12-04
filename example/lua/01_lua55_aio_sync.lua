-- @lang lua
-- Lua 5.5 + Proactor Async IO + Cross-Thread Sync Demo
print('AIO backend:', aio.backend())
local ctr = sync.atomic('dist_demo_ctr', 0)
ctr:set(0)
aio.workers(4, 'lua', [[
  local c = sync.atomic('dist_demo_ctr')
  for i = 1, 1000 do c:add(1) end
  return WORKER_ID
]])
print('LUA_SYNC_OK', ctr:get())
assert(ctr:get() == 4000)
