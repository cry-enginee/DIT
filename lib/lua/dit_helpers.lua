-- lib/lua/dit_helpers.lua
-- Standard Lua 5.5 helper module for DIT runtime (auto-resolved via `require("dit_helpers")`)
global shared, ipairs, pairs, type, tostring

local M = {}

function M.sum(arr)
  local s = 0
  for i = 1, #arr do s = s + arr[i] end
  return s
end

function M.share(key, val)
  shared[key] = val
  return val
end

function M.keys(t)
  local out = {}
  if type(t) == "table" then
    for k in pairs(t) do out[#out + 1] = k end
  end
  return out
end

return M
