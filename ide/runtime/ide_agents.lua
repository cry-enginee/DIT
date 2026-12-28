-- studio/runtime/ide_agents.lua
-- DSH / Cordis-Inspired Modular Agent Harness Runtime for DIT (Lua 5.5 in shared RtProject VM)
--
-- Architecture modeled directly on DeepSeek Harness (dsh):
--   1. Scoped Lifecycle & Effect Ownership (`dsh-scope`: Scope, NamedEntries, ScopedLayers, idempotent disposers)
--   2. Plugin Contract & Service Injection (`cordis`: manifest, inject[], apply(ctx, config), hot load/unload/reload)
--   3. Dynamic Scoped Tool Registry & Middleware Pipeline (`dsh-tools`: before/after hooks, schema export, multi-lang exec)
--   4. Ordered System Prompt Registry & Waterfall Assembly (`dsh-system-prompt`: sections, orders, complete shadows, assemble hook)
--   5. Composable Agent Presets (`dsh-agent-preset-registry`) & Ranked Skill Providers (`dsh-skill`)
--   6. True DIT Polyglot Superpower: dynamic plugins can be written in Lua 5.5, aardio, aardio-jit, Teal, or JavaScript!

global shared, dit, string, table, math, io, os, type, tostring, tonumber, pairs, ipairs, pcall, error, select

shared.ide = shared.ide or {}
shared.agents = shared.agents or {}
local ide = shared.ide
local agents = shared.agents

-- ============================================================ Minimal Pure-Lua JSON Parser
local function utf8_encode_cp(cp)
  if cp < 0x80 then
    return string.char(cp)
  elseif cp < 0x800 then
    return string.char(0xC0 + math.floor(cp / 64), 0x80 + (cp % 64))
  elseif cp < 0x10000 then
    return string.char(
      0xE0 + math.floor(cp / 4096),
      0x80 + (math.floor(cp / 64) % 64),
      0x80 + (cp % 64)
    )
  elseif cp <= 0x10FFFF then
    return string.char(
      0xF0 + math.floor(cp / 262144),
      0x80 + (math.floor(cp / 4096) % 64),
      0x80 + (math.floor(cp / 64) % 64),
      0x80 + (cp % 64)
    )
  end
  return "?"
end

local function json_decode(str)
  if type(str) ~= "string" then return nil, "expected string" end
  local pos = 1
  local len = #str
  local depth = 0
  local MAX_DEPTH = 128

  local function skip_ws()
    while pos <= len do
      local b = string.byte(str, pos)
      if b == 32 or b == 9 or b == 10 or b == 13 then pos = pos + 1 else break end
    end
  end

  local parse_value

  local function parse_string()
    pos = pos + 1 -- skip '"'
    local out = {}
    while pos <= len do
      local c = string.sub(str, pos, pos)
      if c == '"' then
        pos = pos + 1
        return table.concat(out)
      elseif c == "\\" then
        pos = pos + 1
        local esc = string.sub(str, pos, pos)
        if esc == '"' or esc == "\\" or esc == "/" then out[#out + 1] = esc
        elseif esc == "n" then out[#out + 1] = "\n"
        elseif esc == "r" then out[#out + 1] = "\r"
        elseif esc == "t" then out[#out + 1] = "\t"
        elseif esc == "b" then out[#out + 1] = "\b"
        elseif esc == "f" then out[#out + 1] = "\f"
        elseif esc == "u" then
          local hex = string.sub(str, pos + 1, pos + 4)
          local cp = tonumber(hex, 16)
          if not cp or #hex ~= 4 then return nil, "invalid unicode escape" end
          pos = pos + 4
          if cp >= 0xD800 and cp <= 0xDBFF and string.sub(str, pos + 1, pos + 2) == "\\u" then
            local lo = tonumber(string.sub(str, pos + 3, pos + 6), 16)
            if lo and lo >= 0xDC00 and lo <= 0xDFFF then
              cp = 0x10000 + (cp - 0xD800) * 0x400 + (lo - 0xDC00)
              pos = pos + 6
            end
          end
          out[#out + 1] = utf8_encode_cp(cp)
        else
          out[#out + 1] = esc
        end
        pos = pos + 1
      else
        out[#out + 1] = c
        pos = pos + 1
      end
    end
    return nil, "unterminated string"
  end

  local function parse_number()
    local s = pos
    if string.sub(str, pos, pos) == "-" then pos = pos + 1 end
    while pos <= len and string.match(string.sub(str, pos, pos), "[0-9%.eE%+%-]") do
      pos = pos + 1
    end
    local n = tonumber(string.sub(str, s, pos - 1))
    if n == nil then return nil, "invalid number" end
    return n
  end

  local function parse_array()
    if depth >= MAX_DEPTH then return nil, "maximum json depth exceeded" end
    depth = depth + 1
    pos = pos + 1 -- skip '['
    local arr = {}
    skip_ws()
    if string.sub(str, pos, pos) == "]" then pos = pos + 1; depth = depth - 1; return arr end
    while pos <= len do
      skip_ws()
      local v, err = parse_value()
      if err then depth = depth - 1; return nil, err end
      arr[#arr + 1] = v
      skip_ws()
      local c = string.sub(str, pos, pos)
      if c == "]" then pos = pos + 1; depth = depth - 1; return arr
      elseif c == "," then pos = pos + 1
      else depth = depth - 1; return nil, "expected ',' or ']'" end
    end
    depth = depth - 1
    return nil, "unterminated array"
  end

  local function parse_object()
    if depth >= MAX_DEPTH then return nil, "maximum json depth exceeded" end
    depth = depth + 1
    pos = pos + 1 -- skip '{'
    local obj = {}
    skip_ws()
    if string.sub(str, pos, pos) == "}" then pos = pos + 1; depth = depth - 1; return obj end
    while pos <= len do
      skip_ws()
      if string.sub(str, pos, pos) ~= '"' then depth = depth - 1; return nil, "expected string key" end
      local k, kerr = parse_string()
      if kerr then depth = depth - 1; return nil, kerr end
      skip_ws()
      if string.sub(str, pos, pos) ~= ":" then depth = depth - 1; return nil, "expected ':'" end
      pos = pos + 1
      skip_ws()
      local v, verr = parse_value()
      if verr then depth = depth - 1; return nil, verr end
      obj[k] = v
      skip_ws()
      local c = string.sub(str, pos, pos)
      if c == "}" then pos = pos + 1; depth = depth - 1; return obj
      elseif c == "," then pos = pos + 1
      else depth = depth - 1; return nil, "expected ',' or '}'" end
    end
    depth = depth - 1
    return nil, "unterminated object"
  end

  parse_value = function()
    skip_ws()
    local c = string.sub(str, pos, pos)
    if c == '"' then return parse_string()
    elseif c == "{" then return parse_object()
    elseif c == "[" then return parse_array()
    elseif c == "t" and string.sub(str, pos, pos + 3) == "true" then pos = pos + 4; return true
    elseif c == "f" and string.sub(str, pos, pos + 4) == "false" then pos = pos + 5; return false
    elseif c == "n" and string.sub(str, pos, pos + 3) == "null" then pos = pos + 4; return nil
    elseif c == "-" or (c >= "0" and c <= "9") then return parse_number()
    end
    return nil, "unexpected token at " .. tostring(pos)
  end

  skip_ws()
  if pos > len then return nil, "empty json" end
  return parse_value()
end

-- ============================================================ File Helpers
local function read_file_text(path)
  local f = io.open(path, "rb")
  if not f then return nil end
  local data = f:read("*a")
  f:close()
  return data
end

local function file_exists(path)
  local f = io.open(path, "rb")
  if f then f:close(); return true end
  return false
end

local function list_subdirs(dir)
  if shared.aau and type(shared.aau.fs_list_subdirs) == "function" then
    return shared.aau.fs_list_subdirs(dir) or {}
  end
  return {}
end

local function get_dist_root()
  if shared.aau and type(shared.aau.find_dist_root) == "function" then
    local r = shared.aau.find_dist_root()
    if r and #r > 0 then return r end
  end
  return "."
end

local function infer_lang(path)
  local lo = string.lower(path or "")
  if string.sub(lo, -6) == ".lua54" then return "lua54"
  elseif string.sub(lo, -4) == ".lua" then return "lua"
  elseif string.sub(lo, -7) == ".aardio" or string.sub(lo, -4) == ".aau" then return "aardio"
  elseif string.sub(lo, -7) == ".aarjit" or string.sub(lo, -7) == ".aaspec" then return "aardio-jit"
  elseif string.sub(lo, -3) == ".tl" then return "teal"
  elseif string.sub(lo, -3) == ".js" or string.sub(lo, -4) == ".mjs" then return "js"
  elseif string.sub(lo, -5) == ".star" or string.sub(lo, -4) == ".bzl" then return "starlark"
  elseif string.sub(lo, -4) == ".php" or string.sub(lo, -6) == ".phtml" then return "php"
  end
  return "lua"
end

-- ============================================================ 1. Scoped Lifecycle (dsh-scope)
local function create_scope(id)
  local sc = {
    id = id or "root",
    disposed = false,
    effects = {},
  }
  function sc:effect(fn)
    if type(fn) ~= "function" then return function() end end
    if self.disposed then
      pcall(fn)
      return function() end
    end
    local entry = { fn = fn, active = true }
    self.effects[#self.effects + 1] = entry
    return function()
      if not entry.active then return end
      entry.active = false
      pcall(entry.fn)
    end
  end
  function sc:dispose()
    if self.disposed then return end
    self.disposed = true
    for i = #self.effects, 1, -1 do
      local e = self.effects[i]
      if e and e.active then
        e.active = false
        pcall(e.fn)
      end
    end
    self.effects = {}
  end
  return sc
end

-- ============================================================ 2. Core Registries (Tools / SystemPrompt / Hooks / Presets / Skills)
local SECTION_ORDERS = {
  IDENTITY = -1000,
  PERSONA = 0,
  POLICY = 500,
  TOOLS = 1000,
  SKILLS = 4000,
  CONTEXT = 5000,
  SUFFIX = 10000,
}

local state = {
  -- Scoped tool entries: array of { name, description, parameters, execute, owner, scope, active }
  tools = {},
  -- Ordered system prompt sections: array of { id, order, content, complete, owner, scope, active }
  sections = {},
  -- Event listeners & waterfall hooks: event -> array of { fn, owner, active }
  hooks = {},
  waterfalls = {},
  -- Agent presets: array of { id, name, description, persona, toolPolicy, maxTurns, temperature, owner, active }
  presets = {},
  -- Skills: array of { name, description, path, content, rank, source, owner, active }
  skills = {},
  -- Discovered & loaded plugins: id -> record
  plugins = {},
  pluginOrder = {},
  -- Live telemetry ring buffer (last 40 events)
  telemetry = {},
  bootstrapped = false,
}

local function push_telemetry(kind, detail)
  state.telemetry[#state.telemetry + 1] = {
    kind = kind,
    detail = detail,
    ts = os.time(),
  }
  if #state.telemetry > 40 then
    table.remove(state.telemetry, 1)
  end
end

-- ---- Hooks & Waterfalls ----
local function hooks_on(event, fn, owner)
  if type(event) ~= "string" or type(fn) ~= "function" then return function() end end
  state.hooks[event] = state.hooks[event] or {}
  local rec = { fn = fn, owner = owner or "core", active = true }
  state.hooks[event][#state.hooks[event] + 1] = rec
  return function()
    rec.active = false
  end
end

local function hooks_waterfall(event, fn, owner)
  if type(event) ~= "string" or type(fn) ~= "function" then return function() end end
  state.waterfalls[event] = state.waterfalls[event] or {}
  local rec = { fn = fn, owner = owner or "core", active = true }
  state.waterfalls[event][#state.waterfalls[event] + 1] = rec
  return function()
    rec.active = false
  end
end

local function hooks_emit(event, payload)
  local list = state.hooks[event]
  if not list then return end
  for i = 1, #list do
    if list[i].active then
      pcall(list[i].fn, payload)
    end
  end
end

local function is_safe_plugin_id(id)
  return type(id) == "string"
    and #id > 0 and #id <= 64
    and string.match(id, "^[A-Za-z0-9._-]+$") ~= nil
    and not string.find(id, "..", 1, true)
end

local function is_safe_rel_path(rel)
  if type(rel) ~= "string" or #rel == 0 or #rel > 256 then return false end
  if string.find(rel, "..", 1, true) or string.find(rel, ":", 1, true) or string.find(rel, "\0", 1, true) then
    return false
  end
  local c1 = string.sub(rel, 1, 1)
  if c1 == "/" or c1 == "\\" then return false end
  return true
end

local function join_path(a, b)
  local na = string.gsub(a or "", "\\", "/")
  local nb = string.gsub(b or "", "\\", "/")
  na = string.gsub(na, "/+$", "")
  nb = string.gsub(nb, "^/+", "")
  if #na == 0 then return nb end
  return na .. "/" .. nb
end

local function run_waterfall(event, initial, terminal)
  local list = state.waterfalls[event] or {}
  local active = {}
  for i = 1, #list do
    if list[i].active then active[#active + 1] = list[i].fn end
  end
  local function step(idx, val)
    if idx > #active then
      return terminal and terminal(val) or val
    end
    local fn = active[idx]
    local next_called = false
    local next_res = nil
    local ok, res = pcall(fn, val, function(next_val)
      if next_called then return next_res end
      next_called = true
      next_res = step(idx + 1, next_val ~= nil and next_val or val)
      return next_res
    end)
    if ok then
      if res ~= nil then return res end
      if next_called then return next_res end
    end
    if next_called then return next_res end
    return step(idx + 1, val)
  end
  return step(1, initial)
end

-- ---- Tools Registry & Pipeline (dsh-tools) ----
local function tools_register(def, owner, scope_key)
  if type(def) ~= "table" or type(def.name) ~= "string" or #def.name == 0 then
    error("tools.register requires { name, description, parameters, execute }")
  end
  if type(def.execute) ~= "function" then
    error("tool '" .. def.name .. "' missing execute(args, ctx) function")
  end
  local rec = {
    name = def.name,
    description = def.description or "",
    parameters = def.parameters or { type = "object", properties = {} },
    execute = def.execute,
    category = def.category or "plugin",
    owner = owner or "core",
    scope = scope_key or "global",
    active = true,
  }
  state.tools[#state.tools + 1] = rec
  return function()
    rec.active = false
  end
end

local function resolve_tools(scope_key)
  -- Scoped layer resolution: global -> preset -> project (later/inner registration shadows outer)
  local by_name = {}
  local order = {}
  local function accept(sc)
    return sc == "global" or (scope_key and sc == scope_key)
  end
  for i = 1, #state.tools do
    local t = state.tools[i]
    if t.active and accept(t.scope) then
      if not by_name[t.name] then
        order[#order + 1] = t.name
      end
      by_name[t.name] = t
    end
  end
  local out = {}
  for i = 1, #order do
    out[#out + 1] = by_name[order[i]]
  end
  return out, by_name
end

local function tools_execute(name, args, call_ctx)
  local _, by_name = resolve_tools(call_ctx and call_ctx.scope)
  local tool = by_name[name]
  if not tool then
    return { ok = false, error = "Tool not found: " .. tostring(name) }
  end

  -- Middleware pipeline: tool/before-execute -> execute -> tool/after-execute
  local envelope = {
    name = name,
    args = args or {},
    context = call_ctx or {},
    owner = tool.owner,
    denied = false,
    denyReason = nil,
  }
  envelope = run_waterfall("tool/before-execute", envelope, function(e) return e end)
  if envelope.denied then
    return { ok = false, denied = true, error = envelope.denyReason or "denied by policy hook" }
  end

  local t0 = os.clock()
  local ok, result = pcall(tool.execute, envelope.args, envelope.context)
  local elapsed_ms = math.floor((os.clock() - t0) * 1000 + 0.5)

  local out
  if not ok then
    out = { ok = false, error = tostring(result), elapsedMs = elapsed_ms, tool = name, owner = tool.owner }
  elseif type(result) == "table" then
    out = result
    if out.ok == nil then out.ok = true end
    out.elapsedMs = out.elapsedMs or elapsed_ms
    out.tool = name
    out.owner = tool.owner
  else
    out = { ok = true, result = result, elapsedMs = elapsed_ms, tool = name, owner = tool.owner }
  end

  out = run_waterfall("tool/after-execute", out, function(r) return r end)
  hooks_emit("agent/tool-result", { name = name, owner = tool.owner, ok = out.ok, elapsedMs = elapsed_ms })
  push_telemetry("tool_exec", name .. " (" .. tool.owner .. ") -> " .. (out.ok and "ok" or "err") .. " " .. tostring(elapsed_ms) .. "ms")
  return out
end

-- ---- System Prompt Registry & Waterfall Assembly (dsh-system-prompt) ----
local function prompt_register_section(sec, owner, scope_key)
  if type(sec) ~= "table" or type(sec.id) ~= "string" then
    error("systemPrompt.registerSection requires { id, order?, content }")
  end
  local rec = {
    id = sec.id,
    order = tonumber(sec.order) or SECTION_ORDERS.TOOLS,
    content = sec.content or "",
    complete = sec.complete and true or false,
    owner = owner or "core",
    scope = scope_key or "global",
    active = true,
  }
  state.sections[#state.sections + 1] = rec
  return function()
    rec.active = false
  end
end

local function prompt_assemble(req)
  local scope_key = (req and req.scope) or "global"
  local preset_id = (req and req.preset) or "standard"
  local by_id = {}
  local list = {}

  -- Collect preset persona if registered
  local preset_obj = nil
  for i = #state.presets, 1, -1 do
    if state.presets[i].active and state.presets[i].id == preset_id then
      preset_obj = state.presets[i]
      break
    end
  end

  -- Resolve scoped sections (later or inner scope shadows outer with same id)
  for i = 1, #state.sections do
    local s = state.sections[i]
    if s.active and (s.scope == "global" or s.scope == scope_key or s.scope == ("preset:" .. preset_id)) then
      local content_str = ""
      if type(s.content) == "function" then
        local ok_s, res_s = pcall(s.content, req or {})
        if ok_s and res_s ~= nil then content_str = tostring(res_s) end
      else
        content_str = tostring(s.content or "")
      end
      by_id[s.id] = {
        id = s.id,
        order = s.order,
        content = content_str,
        complete = s.complete,
        owner = s.owner,
      }
    end
  end

  if preset_obj and preset_obj.persona and #preset_obj.persona > 0 and not (by_id["deployment:persona"] and by_id["deployment:persona"].complete) then
    by_id["deployment:persona"] = {
      id = "deployment:persona",
      order = SECTION_ORDERS.PERSONA,
      content = preset_obj.persona,
      complete = false,
      owner = preset_obj.owner or "preset:" .. preset_id,
    }
  end

  -- Append concise available skill index section (dsh-skill pattern)
  local active_skills = {}
  local seen_sk = {}
  for i = 1, #state.skills do
    local sk = state.skills[i]
    if sk.active then
      local prev = seen_sk[sk.name]
      if not prev or (sk.rank or 500) < (prev.rank or 500) then
        seen_sk[sk.name] = sk
      end
    end
  end
  for _, sk in pairs(seen_sk) do
    active_skills[#active_skills + 1] = "- " .. sk.name .. ": " .. (sk.description or "")
  end
  if #active_skills > 0 then
    table.sort(active_skills)
    by_id["skills:catalog"] = {
      id = "skills:catalog",
      order = SECTION_ORDERS.SKILLS,
      content = "Available Skills:\n" .. table.concat(active_skills, "\n"),
      complete = false,
      owner = "dsh-skill",
    }
  end

  for _, v in pairs(by_id) do
    if v.content and #v.content > 0 then
      list[#list + 1] = v
    end
  end
  table.sort(list, function(a, b)
    if a.order ~= b.order then return a.order < b.order end
    return a.id < b.id
  end)

  -- Run `system-prompt/assemble` waterfall listeners (just like dsh-unrestricted!)
  local assembly = {
    preset = preset_id,
    scope = scope_key,
    sections = list,
    context = (req and req.context) or {},
  }
  assembly = run_waterfall("system-prompt/assemble", assembly, function(a) return a end)

  -- Re-sort after waterfall edits and render
  local final_secs = assembly.sections or {}
  table.sort(final_secs, function(a, b)
    local oa, ob = tonumber(a.order) or 0, tonumber(b.order) or 0
    if oa ~= ob then return oa < ob end
    return tostring(a.id or "") < tostring(b.id or "")
  end)
  local parts = {}
  local meta = {}
  for i = 1, #final_secs do
    local s = final_secs[i]
    if s.content and #s.content > 0 then
      parts[#parts + 1] = s.content
      meta[#meta + 1] = { id = s.id, order = s.order, owner = s.owner, bytes = #s.content }
    end
  end
  return {
    ok = true,
    preset = preset_id,
    prompt = table.concat(parts, "\n\n"),
    sections = meta,
    sectionCount = #meta,
  }
end

-- ---- Presets & Skills ----
local function presets_register(p, owner)
  if type(p) ~= "table" or type(p.id) ~= "string" then
    error("presets.register requires { id, name, persona }")
  end
  local rec = {
    id = p.id,
    name = p.name or p.id,
    description = p.description or "",
    persona = p.persona or "",
    toolPolicy = p.toolPolicy or "all", -- "all" | "none" | array of allowed tool names/prefixes
    maxTurns = tonumber(p.maxTurns) or 6,
    temperature = tonumber(p.temperature) or 0.2,
    owner = owner or "core",
    active = true,
  }
  state.presets[#state.presets + 1] = rec
  return function()
    rec.active = false
  end
end

local function skills_register(sk, owner)
  if type(sk) ~= "table" or type(sk.name) ~= "string" then
    error("skills.register requires { name, description }")
  end
  local rec = {
    name = sk.name,
    description = sk.description or "",
    path = sk.path or "",
    content = sk.content,
    rank = tonumber(sk.rank) or 500,
    source = sk.source or owner or "plugin",
    owner = owner or "core",
    active = true,
  }
  state.skills[#state.skills + 1] = rec
  return function()
    rec.active = false
  end
end

-- Parse SKILL.md YAML frontmatter (`name:` and `description:`)
local function parse_skill_md(text, fallback_name)
  local name = fallback_name
  local desc = ""
  if type(text) == "string" and string.sub(text, 1, 3) == "---" then
    local end_pos = string.find(text, "\n---", 4, true)
    if end_pos then
      local fm = string.sub(text, 4, end_pos)
      local n = string.match(fm, "name:%s*([^\r\n]+)")
      local d = string.match(fm, "description:%s*([^\r\n]+)")
      if n then name = string.gsub(n, '^["\']?(.-)["\']?%s*$', "%1") end
      if d then desc = string.gsub(d, '^["\']?(.-)["\']?%s*$', "%1") end
    end
  end
  return name, desc
end

-- ============================================================ 3. Cordis-Style Plugin Context & Dynamic Loader
local AVAILABLE_SERVICES = {
  tools = true,
  systemPrompt = true,
  hooks = true,
  presets = true,
  skills = true,
  shared = true,
}

local function make_plugin_context(plugin_rec, scope)
  local pid = plugin_rec.id
  local pscope = plugin_rec.scopeKey or "global"
  local ctx = {
    pluginId = pid,
    dir = plugin_rec.dir,
    config = plugin_rec.config or {},
    shared = shared,
    SECTION_ORDERS = SECTION_ORDERS,
    effect = function(_, fn)
      if type(_) == "function" then fn = _ end
      return scope:effect(fn)
    end,
    log = function(_, msg)
      if type(_) == "string" and msg == nil then msg = _ end
      plugin_rec.logs[#plugin_rec.logs + 1] = tostring(msg)
      if #plugin_rec.logs > 30 then table.remove(plugin_rec.logs, 1) end
    end,
    tools = {
      register = function(def)
        local undo = tools_register(def, pid, pscope)
        scope:effect(undo)
        plugin_rec.contributedTools[#plugin_rec.contributedTools + 1] = def.name
        return undo
      end,
      list = function() return resolve_tools(pscope) end,
      execute = function(name, args, cctx) return tools_execute(name, args, cctx) end,
    },
    systemPrompt = {
      SECTION_ORDERS = SECTION_ORDERS,
      registerSection = function(sec)
        local undo = prompt_register_section(sec, pid, pscope)
        scope:effect(undo)
        plugin_rec.contributedSections[#plugin_rec.contributedSections + 1] = sec.id
        return undo
      end,
      onAssemble = function(fn)
        local undo = hooks_waterfall("system-prompt/assemble", fn, pid)
        scope:effect(undo)
        plugin_rec.contributedHooks[#plugin_rec.contributedHooks + 1] = "system-prompt/assemble"
        return undo
      end,
      assemble = function(req) return prompt_assemble(req) end,
    },
    hooks = {
      on = function(event, fn)
        local undo = hooks_on(event, fn, pid)
        scope:effect(undo)
        plugin_rec.contributedHooks[#plugin_rec.contributedHooks + 1] = event
        return undo
      end,
      waterfall = function(event, fn)
        local undo = hooks_waterfall(event, fn, pid)
        scope:effect(undo)
        plugin_rec.contributedHooks[#plugin_rec.contributedHooks + 1] = "waterfall:" .. event
        return undo
      end,
      emit = hooks_emit,
    },
    presets = {
      register = function(p)
        local undo = presets_register(p, pid)
        scope:effect(undo)
        plugin_rec.contributedPresets[#plugin_rec.contributedPresets + 1] = p.id
        return undo
      end,
    },
    skills = {
      register = function(sk)
        local undo = skills_register(sk, pid)
        scope:effect(undo)
        plugin_rec.contributedSkills[#plugin_rec.contributedSkills + 1] = sk.name
        return undo
      end,
    },
  }
  return ctx
end

local function plugin_unload(id)
  local rec = state.plugins[id]
  if not rec then return { ok = false, error = "Plugin not found: " .. tostring(id) } end
  if rec.scope then
    rec.scope:dispose()
    rec.scope = nil
  end
  rec.status = "disabled"
  rec.error = nil
  rec.contributedTools = {}
  rec.contributedSections = {}
  rec.contributedHooks = {}
  rec.contributedPresets = {}
  rec.contributedSkills = {}
  hooks_emit("plugin/unloaded", { id = id })
  push_telemetry("plugin_unload", id)
  return { ok = true, id = id, status = rec.status }
end

local function plugin_load(id)
  local rec = state.plugins[id]
  if not rec then return { ok = false, error = "Plugin not found: " .. tostring(id) } end

  -- Clean previous scope if reloading
  if rec.scope then
    rec.scope:dispose()
    rec.scope = nil
  end
  rec.contributedTools = {}
  rec.contributedSections = {}
  rec.contributedHooks = {}
  rec.contributedPresets = {}
  rec.contributedSkills = {}
  rec.error = nil

  -- Re-read manifest if present on disk (supports live manifest edits on hot reload)
  if rec.manifestPath and file_exists(rec.manifestPath) then
    local mraw = read_file_text(rec.manifestPath)
    local mobj, merr = json_decode(mraw or "")
    if mobj and type(mobj) == "table" then
      rec.manifest = mobj
      rec.name = mobj.name or rec.name
      rec.version = mobj.version or rec.version
      rec.description = mobj.description or rec.description
      rec.entry = mobj.entry or rec.entry
      rec.lang = mobj.lang or infer_lang(rec.entry)
      rec.inject = mobj.inject or {}
      rec.config = mobj.config or {}
    elseif merr then
      rec.status = "error"
      rec.error = "Invalid plugin.json: " .. tostring(merr)
      return { ok = false, id = id, error = rec.error }
    end
  end

  -- Cordis `inject` contract verification
  if type(rec.inject) == "table" then
    for i = 1, #rec.inject do
      local svc = rec.inject[i]
      if not AVAILABLE_SERVICES[svc] then
        rec.status = "error"
        rec.error = "Missing injected service: " .. tostring(svc)
        return { ok = false, id = id, error = rec.error }
      end
    end
  end

  local entry_rel = rec.entry or "main.lua"
  if not is_safe_rel_path(entry_rel) then
    rec.status = "error"
    rec.error = "Unsafe plugin entry path: " .. tostring(entry_rel)
    return { ok = false, id = id, error = rec.error }
  end
  local entry_full = join_path(rec.dir, entry_rel)
  if not file_exists(entry_full) then
    rec.status = "error"
    rec.error = "Entry script not found: " .. entry_full
    return { ok = false, id = id, error = rec.error }
  end

  -- Dynamic multi-language execution via DIT `dit.runFile` in the SAME RtProject VM!
  shared.__dit_plugin_export = nil
  local ok_run, exported = pcall(dit.runFile, entry_full, rec.lang or infer_lang(entry_full))
  if not ok_run then
    rec.status = "error"
    rec.error = "Load failed: " .. tostring(exported)
    return { ok = false, id = id, error = rec.error }
  end

  local mod = (type(exported) == "table" or type(exported) == "function") and exported or shared.__dit_plugin_export
  shared.__dit_plugin_export = nil

  local apply_fn = nil
  if type(mod) == "function" then
    apply_fn = mod
  elseif type(mod) == "table" and type(mod.apply) == "function" then
    apply_fn = mod.apply
    if type(mod.inject) == "table" then
      for i = 1, #mod.inject do
        if not AVAILABLE_SERVICES[mod.inject[i]] then
          rec.status = "error"
          rec.error = "Missing injected service: " .. tostring(mod.inject[i])
          return { ok = false, id = id, error = rec.error }
        end
      end
    end
  else
    rec.status = "error"
    rec.error = "Plugin must return { apply = function(ctx, cfg) } or set shared.__dit_plugin_export"
    return { ok = false, id = id, error = rec.error }
  end

  local scope = create_scope("plugin:" .. id)
  local ctx = make_plugin_context(rec, scope)
  local ok_apply, ret = pcall(apply_fn, ctx, rec.config or {})
  if not ok_apply then
    scope:dispose()
    rec.status = "error"
    rec.error = "apply() failed: " .. tostring(ret)
    return { ok = false, id = id, error = rec.error }
  end
  if type(ret) == "function" then
    scope:effect(ret)
  end

  -- Also auto-register bundled SKILL.md if present in plugin directory
  local skill_md = join_path(rec.dir, "SKILL.md")
  if file_exists(skill_md) then
    local sk_txt = read_file_text(skill_md)
    local sk_name, sk_desc = parse_skill_md(sk_txt, id)
    ctx.skills.register({
      name = sk_name,
      description = sk_desc,
      path = skill_md,
      content = sk_txt,
      rank = 400,
      source = "plugin:" .. id,
    })
  end

  rec.scope = scope
  rec.status = "loaded"
  rec.loadedAt = os.time()
  hooks_emit("plugin/loaded", { id = id, lang = rec.lang, tools = rec.contributedTools })
  push_telemetry("plugin_load", id .. " (" .. tostring(rec.lang) .. ", tools=" .. tostring(#rec.contributedTools) .. ")")
  return {
    ok = true,
    id = id,
    status = "loaded",
    lang = rec.lang,
    tools = rec.contributedTools,
    sections = rec.contributedSections,
    hooks = rec.contributedHooks,
    presets = rec.contributedPresets,
    skills = rec.contributedSkills,
  }
end

local function discover_plugins_and_skills()
  local root = get_dist_root()
  local plugin_roots = { join_path(root, "plugins") }
  local seen_dirs = {}
  for _, pdir in ipairs(plugin_roots) do
    local subdirs = list_subdirs(pdir)
    for i = 1, #subdirs do
      local folder = subdirs[i]
      if is_safe_plugin_id(folder) then
        local full_dir = join_path(pdir, folder)
        local mf_path = join_path(full_dir, "plugin.json")
        if file_exists(mf_path) and not seen_dirs[folder] then
          seen_dirs[folder] = true
          local raw = read_file_text(mf_path)
          local mf = json_decode(raw or "")
          if type(mf) == "table" then
            local pid = mf.id or folder
            local entry = mf.entry or "main.lua"
            if is_safe_plugin_id(pid) and is_safe_rel_path(entry) and not state.plugins[pid] then
              local rec = {
                id = pid,
                name = mf.name or pid,
                version = mf.version or "0.1.0",
                description = mf.description or "",
                dir = full_dir,
                manifestPath = mf_path,
                entry = entry,
                lang = mf.lang or infer_lang(entry),
                inject = mf.inject or {},
                permissions = mf.permissions or {},
                config = mf.config or {},
                enabled = (mf.enabled ~= false),
                status = "discovered",
                error = nil,
                logs = {},
                contributedTools = {},
                contributedSections = {},
                contributedHooks = {},
                contributedPresets = {},
                contributedSkills = {},
              }
              state.plugins[pid] = rec
              state.pluginOrder[#state.pluginOrder + 1] = pid
              if rec.enabled then
                plugin_load(pid)
              else
                rec.status = "disabled"
              end
            end
          end
        end
      end
    end
  end

  -- Discover filesystem skills (.agents/skills/*/SKILL.md), deduplicated by path
  local skill_roots = { join_path(root, ".agents/skills") }
  local existing_paths = {}
  for i = 1, #state.skills do
    if state.skills[i].active and state.skills[i].path then
      existing_paths[state.skills[i].path] = true
    end
  end
  local seen_sk = {}
  for _, sdir in ipairs(skill_roots) do
    local subs = list_subdirs(sdir)
    for i = 1, #subs do
      local folder = subs[i]
      if is_safe_plugin_id(folder) then
        local smd = join_path(join_path(sdir, folder), "SKILL.md")
        if file_exists(smd) and not seen_sk[folder] and not existing_paths[smd] then
          seen_sk[folder] = true
          existing_paths[smd] = true
          local txt = read_file_text(smd)
          local sname, sdesc = parse_skill_md(txt, folder)
          skills_register({
            name = sname,
            description = sdesc,
            path = smd,
            content = txt,
            rank = 600,
            source = "filesystem",
          }, "dsh-skill-filesystem")
        end
      end
    end
  end
end

-- ============================================================ 4. Bootstrap Built-in Agent Presets & Core Sections
local function bootstrap()
  if state.bootstrapped then return end
  state.bootstrapped = true

  -- Default ordered harness identity & rules sections
  prompt_register_section({
    id = "harness:identity",
    order = SECTION_ORDERS.IDENTITY,
    content = "You are DIT Studio AI Agent (powered by DSH-style Scoped Plugin Harness inside DIT 2.0 Multi-Language VM — 6 language families / 8 plugins: aardio, aardio-jit JIT, Lua 5.5, Lua 5.4, Teal JIT, Starlark, JS, PHP 8 JIT).",
  }, "dit-harness")

  prompt_register_section({
    id = "policy:aardio-rules",
    order = SECTION_ORDERS.POLICY,
    content = table.concat({
      "Core DIT 2.0 project layout & aardio L1 rules (never hallucinate):",
      "- Standard libraries are organized per language under `lib/<lang>/` (`lib/aardio/`, `lib/lua/`, `lib/php/`) and auto-resolved WITHOUT language prefix (`import console`, `require('dit_helpers')`, `require 'ext/DateTime.php'`).",
      "- Built-in cross-language runtime primitives: `shared` bus, `dit.{eval,runFile,langs}`, `aio` (+ `conn.startTls`/`aio.tlsBackend()`), `sync`, `crypto`, `bundle`; pure-aardio `zlib`, `fsys.openXml.xlsx`, `hpsocket.{ssl,socks5*}`, `dns` (Do53/DoT/DoH), `ssh`, `sftp`.",
      "- aardio L1: 1-based indexing; string concat is `++` (NOT `..`); array append is `table.push(t, v)` (2-arg `table.insert` inserts at index 1); single-underscore metamethods (`_get`/`_set`/`_tostring`); no `new` keyword; double-quoted strings are RAW (use single quotes `'\\r\\n'` for escapes).",
      "- Always verify code with `dit_check` (and `dit_lint` for aardio/aardio-jit) before proposing edits.",
    }, "\n"),
  }, "dit-harness")

  -- 4 Composable Agent Presets (`dsh-agent-preset-registry`)
  presets_register({
    id = "standard",
    name = "全能编程助手",
    description = "完整工具集（编译检查 / L1文档 / Win32 语义UI驱动 / 多语言运行 / 动态插件）",
    persona = "Mode: Standard Polyglot Coding Agent. Prefer authoritative L1 docs (`dit_doc_search`/`dit_doc_read`), silent UI verification (`dit_ui_inspect`/`dit_ui_interact`), and surgical diffs (`dit_propose_edit`).",
    toolPolicy = "all",
    maxTurns = 8,
    temperature = 0.2,
  }, "dit-presets")

  presets_register({
    id = "gui-designer",
    name = "Win32 窗体专家",
    description = "专注 Win32 DSG 窗体布局、零截图语义树审查与控件交互验证",
    persona = "Mode: Win32 GUI Designer Agent. Always inspect forms with `dit_ui_inspect` (GDI text clipping, overlap, bounds, margin symmetry) and verify interactions with `dit_ui_interact` before proposing edits.",
    toolPolicy = { "dit_check", "dit_lint", "dit_dsg_patch", "dit_ui_inspect", "dit_ui_interact", "dit_ui_capture", "dit_doc_search", "dit_doc_read", "dit_propose_edit", "dit_create_file", "dit_win_list_windows" },
    maxTurns = 8,
    temperature = 0.15,
  }, "dit-presets")

  presets_register({
    id = "jit-perf",
    name = "JIT 与多语言性能",
    description = "专注 aardio-jit / Lua 5.5 / Teal / PHP 8 Tier B x64 Loop JIT 优化与跨语言基准测试",
    persona = "Mode: Performance & Polyglot Agent. Focus on numeric loop specialization, zero-deopt Tier B x64 JIT (aardio-jit / Lua 5.5 / Teal / PHP 8), zero-copy `shared` table handoff, and verifying real timings via `dit_runtime_launch` / `dit_perf_benchmark`.",
    toolPolicy = "all",
    maxTurns = 6,
    temperature = 0.15,
  }, "dit-presets")

  presets_register({
    id = "minimal",
    name = "极简对话模式",
    description = "无工具调用的纯代码问答与快速草稿模式",
    persona = "Mode: Minimal Assistant. Answer concisely and provide clean, directly runnable DIT code snippets without invoking external tools.",
    toolPolicy = "none",
    maxTurns = 1,
    temperature = 0.3,
  }, "dit-presets")

  discover_plugins_and_skills()
end

-- ============================================================ 5. Public RPC Actions (`ide.runtime.call`)
local function serialize_plugin(rec)
  return {
    id = rec.id,
    name = rec.name,
    version = rec.version,
    description = rec.description,
    lang = rec.lang,
    entry = rec.entry,
    dir = rec.dir,
    enabled = rec.enabled,
    status = rec.status,
    error = rec.error,
    inject = rec.inject,
    permissions = rec.permissions,
    tools = rec.contributedTools,
    sections = rec.contributedSections,
    hooks = rec.contributedHooks,
    presets = rec.contributedPresets,
    skills = rec.contributedSkills,
    logs = rec.logs,
  }
end

function ide.agent_plugins_list(req)
  bootstrap()
  if req and req.rescan then discover_plugins_and_skills() end
  local items = {}
  for i = 1, #state.pluginOrder do
    local rec = state.plugins[state.pluginOrder[i]]
    if rec then items[#items + 1] = serialize_plugin(rec) end
  end
  return {
    ok = true,
    count = #items,
    plugins = items,
    telemetry = state.telemetry,
    engine = "Lua 5.5 (DSH Plugin Runtime)",
  }
end

function ide.agent_plugins_load(req)
  bootstrap()
  local id = req and req.id
  if not id or #id == 0 then return { ok = false, error = "missing plugin id" } end
  discover_plugins_and_skills()
  local rec = state.plugins[id]
  if not rec then return { ok = false, error = "unknown plugin: " .. tostring(id) } end
  rec.enabled = true
  return plugin_load(id)
end

function ide.agent_plugins_unload(req)
  bootstrap()
  local id = req and req.id
  if type(id) ~= "string" or #id == 0 then return { ok = false, error = "missing plugin id" } end
  local rec = state.plugins[id]
  if rec then rec.enabled = false end
  return plugin_unload(id)
end

function ide.agent_plugins_reload(req)
  bootstrap()
  local id = req and req.id
  if type(id) ~= "string" or #id == 0 then return { ok = false, error = "missing plugin id" } end
  discover_plugins_and_skills()
  plugin_unload(id)
  local rec = state.plugins[id]
  if rec then rec.enabled = true end
  return plugin_load(id)
end

function ide.agent_plugins_toggle(req)
  bootstrap()
  local id = req and req.id
  if type(id) ~= "string" or #id == 0 then return { ok = false, error = "missing plugin id" } end
  local enable = req and req.enabled
  if enable then
    return ide.agent_plugins_load({ id = id })
  else
    return ide.agent_plugins_unload({ id = id })
  end
end

function ide.agent_plugins_read(req)
  bootstrap()
  local id = req and req.id
  if type(id) ~= "string" or not is_safe_plugin_id(id) then
    return { ok = false, error = "invalid plugin id" }
  end
  local rec = state.plugins[id]
  if not rec then return { ok = false, error = "plugin not found: " .. tostring(id) } end
  local which = (req and req.file) or "entry"
  local entry_rel = rec.entry or "main.lua"
  if which ~= "manifest" and not is_safe_rel_path(entry_rel) then
    return { ok = false, error = "unsafe plugin entry path" }
  end
  local full = (which == "manifest") and rec.manifestPath or join_path(rec.dir, entry_rel)
  local txt = read_file_text(full)
  if not txt then return { ok = false, error = "cannot read: " .. tostring(full) } end
  return {
    ok = true,
    id = id,
    path = "plugins/" .. id .. "/" .. (which == "manifest" and "plugin.json" or entry_rel),
    fullPath = full,
    lang = (which == "manifest") and "js" or (rec.lang or "lua"),
    content = txt,
  }
end

function ide.agent_tools_list(req)
  bootstrap()
  local scope_key = (req and req.scope) or "global"
  local list = resolve_tools(scope_key)
  local schemas = {}
  for i = 1, #list do
    local t = list[i]
    schemas[#schemas + 1] = {
      name = t.name,
      description = t.description,
      parameters = t.parameters,
      owner = t.owner,
      category = t.category,
      scope = t.scope,
    }
  end
  return {
    ok = true,
    count = #schemas,
    tools = schemas,
  }
end

function ide.agent_tool_exec(req)
  bootstrap()
  local name = req and req.name
  if type(name) ~= "string" or #name == 0 then return { ok = false, error = "missing tool name" } end
  return tools_execute(name, (req and req.args) or {}, (req and req.context) or {})
end

function ide.agent_prompt_assemble(req)
  bootstrap()
  return prompt_assemble(req or {})
end

function ide.agent_presets_list()
  bootstrap()
  local seen = {}
  local out = {}
  for i = #state.presets, 1, -1 do
    local p = state.presets[i]
    if p.active and not seen[p.id] then
      seen[p.id] = true
      out[#out + 1] = {
        id = p.id,
        name = p.name,
        description = p.description,
        toolPolicy = p.toolPolicy,
        maxTurns = p.maxTurns,
        temperature = p.temperature,
        owner = p.owner,
      }
    end
  end
  -- Restore registration order
  local rev = {}
  for i = #out, 1, -1 do rev[#rev + 1] = out[i] end
  return { ok = true, count = #rev, presets = rev }
end

function ide.agent_skills_list()
  bootstrap()
  local best = {}
  for i = 1, #state.skills do
    local sk = state.skills[i]
    if sk.active then
      local prev = best[sk.name]
      if not prev or (sk.rank or 500) < (prev.rank or 500) then
        best[sk.name] = sk
      end
    end
  end
  local out = {}
  for _, sk in pairs(best) do
    out[#out + 1] = {
      name = sk.name,
      description = sk.description,
      source = sk.source,
      rank = sk.rank,
      path = sk.path,
    }
  end
  table.sort(out, function(a, b) return a.name < b.name end)
  return { ok = true, count = #out, skills = out }
end

function ide.agent_skills_read(req)
  bootstrap()
  local target = req and req.name
  if not target then return { ok = false, error = "missing skill name" } end
  local best = nil
  for i = 1, #state.skills do
    local sk = state.skills[i]
    if sk.active and sk.name == target then
      if not best or (sk.rank or 500) < (best.rank or 500) then best = sk end
    end
  end
  if not best then return { ok = false, error = "skill not found: " .. tostring(target) } end
  local txt = best.content or (best.path and read_file_text(best.path)) or ""
  return { ok = true, name = best.name, description = best.description, source = best.source, path = best.path, content = txt }
end

-- Expose programmatic API on `shared.agents` for any language in the VM
agents.SECTION_ORDERS = SECTION_ORDERS
agents.createScope = create_scope
agents.registerTool = tools_register
agents.executeTool = tools_execute
agents.registerSection = prompt_register_section
agents.assemblePrompt = prompt_assemble
agents.registerPreset = presets_register
agents.registerSkill = skills_register
agents.on = hooks_on
agents.waterfall = hooks_waterfall
agents.emit = hooks_emit
agents.loadPlugin = plugin_load
agents.unloadPlugin = plugin_unload
agents.discover = discover_plugins_and_skills

bootstrap()
return "ide_agents.lua loaded"
