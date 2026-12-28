-- studio/runtime/ide_core.lua
-- Self-hosted DIT Studio IDE Runtime (Lua 5.5)
-- Provides line-level Diff/Hunk engine, multi-language Formatter, and AI Context Assembler,
-- interoperating directly with studio/runtime/ide_aardio.aarjit via the shared RtProject table.

global shared, string, table, math, type, tostring, ipairs, pairs

shared.ide = shared.ide or {}
local ide = shared.ide

local function split_lines(text)
  local lines = {}
  if not text or text == "" then return lines end
  local pos = 1
  local n = #text
  while pos <= n do
    local nl = string.find(text, "\n", pos, true)
    if nl then
      local line = string.sub(text, pos, nl - 1)
      if string.sub(line, -1) == "\r" then
        line = string.sub(line, 1, -2)
      end
      lines[#lines + 1] = line
      pos = nl + 1
    else
      local line = string.sub(text, pos, n)
      if string.sub(line, -1) == "\r" then
        line = string.sub(line, 1, -2)
      end
      lines[#lines + 1] = line
      break
    end
  end
  return lines
end

-- Real LCS line diff returning unified diff text + added/removed counts
function ide.diff(old_text, new_text)
  local a = split_lines(old_text or "")
  local b = split_lines(new_text or "")
  local m, n = #a, #b

  -- Fast trim common prefix and suffix
  local prefix = 0
  while prefix < m and prefix < n and a[prefix + 1] == b[prefix + 1] do
    prefix = prefix + 1
  end
  local suffix = 0
  while suffix < (m - prefix) and suffix < (n - prefix) and a[m - suffix] == b[n - suffix] do
    suffix = suffix + 1
  end

  local am = m - prefix - suffix
  local bn = n - prefix - suffix
  local out = {}
  local added = 0
  local removed = 0

  if am == 0 and bn == 0 then
    return { changed = false, added = 0, removed = 0, unified = "" }
  end

  -- DP LCS over changed core (capped cleanly for huge files)
  if am * bn <= 250000 then
    local dp = {}
    for i = 0, am do
      local row = {}
      for j = 0, bn do row[j] = 0 end
      dp[i] = row
    end
    for i = am - 1, 0, -1 do
      local ai = a[prefix + i + 1]
      local dpi = dp[i]
      local dpi1 = dp[i + 1]
      for j = bn - 1, 0, -1 do
        if ai == b[prefix + j + 1] then
          dpi[j] = dpi1[j + 1] + 1
        else
          local v1, v2 = dpi1[j], dpi[j + 1]
          dpi[j] = v1 >= v2 and v1 or v2
        end
      end
    end

    out[#out + 1] = string.format("@@ -%d,%d +%d,%d @@", prefix + 1, am, prefix + 1, bn)
    local i, j = 0, 0
    while i < am and j < bn do
      if a[prefix + i + 1] == b[prefix + j + 1] then
        out[#out + 1] = " " .. a[prefix + i + 1]
        i = i + 1
        j = j + 1
      elseif dp[i + 1][j] >= dp[i][j + 1] then
        out[#out + 1] = "-" .. a[prefix + i + 1]
        removed = removed + 1
        i = i + 1
      else
        out[#out + 1] = "+" .. b[prefix + j + 1]
        added = added + 1
        j = j + 1
      end
    end
    while i < am do
      out[#out + 1] = "-" .. a[prefix + i + 1]
      removed = removed + 1
      i = i + 1
    end
    while j < bn do
      out[#out + 1] = "+" .. b[prefix + j + 1]
      added = added + 1
      j = j + 1
    end
  else
    out[#out + 1] = string.format("@@ -%d,%d +%d,%d @@", prefix + 1, am, prefix + 1, bn)
    for i = 1, am do
      out[#out + 1] = "-" .. a[prefix + i]
      removed = removed + 1
    end
    for j = 1, bn do
      out[#out + 1] = "+" .. b[prefix + j]
      added = added + 1
    end
  end

  return {
    changed = true,
    added = added,
    removed = removed,
    unified = table.concat(out, "\n")
  }
end

-- Normalize spacing outside string literals and comments for clean, idempotent formatting.
local function normalize_code_line(trimmed, is_lua)
  local out = {}
  local i = 1
  local n = #trimmed
  local in_dq, in_sq = false, false

  local function last_char()
    local cnt = #out
    if cnt == 0 then return "" end
    local s = out[cnt]
    return string.sub(s, -1)
  end

  local function trim_trailing_space()
    while #out > 0 and out[#out] == " " do
      out[#out] = nil
    end
  end

  local function push_space()
    if #out > 0 and out[#out] ~= " " and last_char() ~= "(" and last_char() ~= "[" then
      out[#out + 1] = " "
    end
  end

  while i <= n do
    local c = string.sub(trimmed, i, i)
    local nx = string.sub(trimmed, i + 1, i + 1)

    -- Line comments: copy remainder verbatim
    if not in_dq and not in_sq then
      if (not is_lua and c == "/" and nx == "/") or (is_lua and c == "-" and nx == "-") then
        if #out > 0 and out[#out] ~= " " then out[#out + 1] = " " end
        out[#out + 1] = string.sub(trimmed, i)
        break
      end
      if not is_lua and c == "/" and nx == "*" then
        local close = string.find(trimmed, "*/", i + 2, true)
        if close then
          out[#out + 1] = string.sub(trimmed, i, close + 1)
          i = close + 2
        else
          out[#out + 1] = string.sub(trimmed, i)
          break
        end
      elseif c == '"' then
        in_dq = true
        out[#out + 1] = c
        i = i + 1
      elseif c == "'" then
        in_sq = true
        out[#out + 1] = c
        i = i + 1
      elseif c == " " or c == "\t" then
        -- Peek next non-space char
        local j = i + 1
        while j <= n do
          local cj = string.sub(trimmed, j, j)
          if cj ~= " " and cj ~= "\t" then break end
          j = j + 1
        end
        local after = j <= n and string.sub(trimmed, j, j) or ""
        local prev = last_char()
        if prev ~= "(" and prev ~= "[" and after ~= ")" and after ~= "]" and after ~= "," and after ~= ";" then
          push_space()
        end
        i = j
      elseif c == "(" or c == "[" then
        out[#out + 1] = c
        i = i + 1
        while i <= n and (string.sub(trimmed, i, i) == " " or string.sub(trimmed, i, i) == "\t") do
          i = i + 1
        end
      elseif c == ")" or c == "]" then
        trim_trailing_space()
        out[#out + 1] = c
        i = i + 1
      elseif c == "," then
        trim_trailing_space()
        out[#out + 1] = ","
        i = i + 1
        while i <= n and (string.sub(trimmed, i, i) == " " or string.sub(trimmed, i, i) == "\t") do
          i = i + 1
        end
        if i <= n and string.sub(trimmed, i, i) ~= ")" and string.sub(trimmed, i, i) ~= "]" and string.sub(trimmed, i, i) ~= "}" then
          out[#out + 1] = " "
        end
      elseif c == "{" then
        local prev = last_char()
        if prev == ")" or string.match(prev, "[%w_]") then
          push_space()
        end
        out[#out + 1] = "{"
        i = i + 1
      else
        -- Preserve 3-char vararg `...` before 2-char `..`
        local three = string.sub(trimmed, i, i + 2)
        if three == "..." then
          out[#out + 1] = "..."
          i = i + 3
        else
        -- 2-char binary operators
        local two = c .. nx
        if two == "==" or two == "!=" or two == "~=" or two == "<=" or two == ">="
           or two == "++" or two == ".." or two == "&&" or two == "||"
           or two == "+=" or two == "-=" or two == "*=" or two == "/=" then
          trim_trailing_space()
          push_space()
          out[#out + 1] = two
          i = i + 2
          while i <= n and (string.sub(trimmed, i, i) == " " or string.sub(trimmed, i, i) == "\t") do
            i = i + 1
          end
          if i <= n then out[#out + 1] = " " end
        elseif c == "=" and nx ~= "=" then
          local prev = last_char()
          if prev ~= "!" and prev ~= "~" and prev ~= "<" and prev ~= ">" and prev ~= "="
             and prev ~= "+" and prev ~= "-" and prev ~= "*" and prev ~= "/" then
            trim_trailing_space()
            push_space()
            out[#out + 1] = "="
            i = i + 1
            while i <= n and (string.sub(trimmed, i, i) == " " or string.sub(trimmed, i, i) == "\t") do
              i = i + 1
            end
            if i <= n then out[#out + 1] = " " end
          else
            out[#out + 1] = c
            i = i + 1
          end
        else
          out[#out + 1] = c
          i = i + 1
        end
        end
      end
    else
      -- Inside string literal: copy verbatim, tracking consecutive backslash parity
      out[#out + 1] = c
      local function is_escaped_quote(pos)
        local bs = 0
        local k = pos - 1
        while k >= 1 and string.sub(trimmed, k, k) == "\\" do
          bs = bs + 1
          k = k - 1
        end
        return (bs % 2) == 1
      end
      if in_dq and c == '"' then
        if not (is_lua and is_escaped_quote(i)) then
          in_dq = false
        end
      elseif in_sq and c == "'" then
        if not is_escaped_quote(i) then
          in_sq = false
        end
      end
      i = i + 1
    end
  end

  local res = table.concat(out)
  return string.match(res, "^(.-)%s*$") or res
end

-- Idempotent multi-language code formatter (aardio / aardio-jit / Lua / Teal / JS / PHP / Starlark)
-- Preserves /*DSG{{*/ ... /*}}*/ sections verbatim (byte-exact protection!).
function ide.format(code, lang)
  local src = code or ""
  local eol = string.find(src, "\r\n", 1, true) and "\r\n" or "\n"
  local lines = split_lines(src)
  local is_lua = (lang == "lua" or lang == "lua54" or lang == "teal")
  local is_star = (lang == "starlark")
  local is_php = (lang == "php")
  local unit = (is_lua or lang == "js") and "  " or "\t"
  local out = {}
  local depth = 0
  local in_dsg = false
  local prev_blank = false

  for idx = 1, #lines do
    local raw = lines[idx]
    local trimmed = string.match(raw, "^%s*(.-)%s*$") or ""

    if string.find(trimmed, "/*DSG{{*/", 1, true) then
      in_dsg = true
      prev_blank = false
      out[#out + 1] = raw
    elseif in_dsg then
      out[#out + 1] = raw
      if string.find(trimmed, "/*}}*/", 1, true) then
        in_dsg = false
      end
    elseif trimmed == "" then
      if not prev_blank and #out > 0 then
        out[#out + 1] = ""
        prev_blank = true
      end
    elseif is_star then
      -- Starlark is indentation-sensitive: preserve leading indentation and only trim trailing whitespace
      prev_blank = false
      out[#out + 1] = string.match(raw, "^(.-)%s*$") or raw
    elseif is_php and (trimmed == "<?php" or trimmed == "?>" or string.sub(trimmed, 1, 5) == "<?php" or string.sub(trimmed, 1, 3) == "<?=") then
      prev_blank = false
      out[#out + 1] = trimmed
    elseif is_lua then
      prev_blank = false
      local norm = normalize_code_line(trimmed, true)
      local dedent = 0
      if string.match(norm, "^end%f[%W]") or
         string.match(norm, "^else%f[%W]") or
         string.match(norm, "^elseif%f[%W]") or
         string.match(norm, "^until%f[%W]") or
         string.sub(norm, 1, 1) == "}" then
        dedent = 1
      end
      local cur = depth - dedent
      if cur < 0 then cur = 0 end
      out[#out + 1] = string.rep(unit, cur) .. norm

      local opens = 0
      local closes = 0
      for w in string.gmatch(norm, "%f[%w_]([%a_][%w_]*)%f[^%w_]") do
        if w == "function" or w == "then" or w == "do" or w == "repeat" then
          opens = opens + 1
        elseif w == "end" or w == "until" then
          closes = closes + 1
        end
      end
      for _ in string.gmatch(norm, "{") do opens = opens + 1 end
      for _ in string.gmatch(norm, "}") do closes = closes + 1 end
      depth = depth + opens - closes
      if depth < 0 then depth = 0 end
    else
      -- aardio / aardio-jit brace-based formatting
      prev_blank = false
      local norm = normalize_code_line(trimmed, false)
      local lead_close = 0
      if string.sub(norm, 1, 1) == "}" or string.sub(norm, 1, 1) == ")" then
        lead_close = 1
      end
      local cur = depth - lead_close
      if cur < 0 then cur = 0 end
      local extra = (string.sub(norm, 1, 1) == ".") and unit or ""
      out[#out + 1] = string.rep(unit, cur) .. extra .. norm

      -- Count braces outside strings & line comments
      local opens, closes = 0, 0
      local in_dq, in_sq = false, false
      local i = 1
      local len = #norm
      while i <= len do
        local c = string.sub(norm, i, i)
        if not in_dq and not in_sq and c == "/" and string.sub(norm, i + 1, i + 1) == "/" then
          break
        elseif not in_sq and c == '"' then
          in_dq = not in_dq
        elseif not in_dq and c == "'" then
          if in_sq and string.sub(norm, i - 1, i - 1) == "\\" then
            -- escaped quote
          else
            in_sq = not in_sq
          end
        elseif not in_dq and not in_sq then
          if c == "{" then opens = opens + 1
          elseif c == "}" then closes = closes + 1 end
        end
        i = i + 1
      end
      depth = depth + opens - closes
      if depth < 0 then depth = 0 end
    end
  end

  while #out > 0 and out[#out] == "" do
    out[#out] = nil
  end

  local formatted = table.concat(out, eol)
  if string.sub(src, -1) == "\n" and formatted ~= "" then
    formatted = formatted .. eol
  end
  local d = ide.diff(src, formatted)
  return {
    formatted = formatted,
    changed = d.changed,
    added = d.added,
    removed = d.removed,
    unified = d.unified
  }
end

-- Structured line-level edit operations & grouped diff hunks for per-hunk Accept/Reject
local function compute_edit_ops(a, b)
  local m, n = #a, #b
  local prefix = 0
  while prefix < m and prefix < n and a[prefix + 1] == b[prefix + 1] do
    prefix = prefix + 1
  end
  local suffix = 0
  while suffix < (m - prefix) and suffix < (n - prefix) and a[m - suffix] == b[n - suffix] do
    suffix = suffix + 1
  end

  local ops = {}
  for i = 1, prefix do
    ops[#ops + 1] = { type = "ctx", oldLine = i, newLine = i, text = a[i] }
  end

  local am = m - prefix - suffix
  local bn = n - prefix - suffix
  if am > 0 or bn > 0 then
    if am * bn <= 250000 then
      local dp = {}
      for i = 0, am do
        local row = {}
        for j = 0, bn do row[j] = 0 end
        dp[i] = row
      end
      for i = am - 1, 0, -1 do
        local ai = a[prefix + i + 1]
        local dpi, dpi1 = dp[i], dp[i + 1]
        for j = bn - 1, 0, -1 do
          if ai == b[prefix + j + 1] then
            dpi[j] = dpi1[j + 1] + 1
          else
            local v1, v2 = dpi1[j], dpi[j + 1]
            dpi[j] = v1 >= v2 and v1 or v2
          end
        end
      end
      local i, j = 0, 0
      while i < am and j < bn do
        if a[prefix + i + 1] == b[prefix + j + 1] then
          ops[#ops + 1] = { type = "ctx", oldLine = prefix + i + 1, newLine = prefix + j + 1, text = a[prefix + i + 1] }
          i = i + 1
          j = j + 1
        elseif dp[i + 1][j] >= dp[i][j + 1] then
          ops[#ops + 1] = { type = "del", oldLine = prefix + i + 1, newLine = 0, text = a[prefix + i + 1] }
          i = i + 1
        else
          ops[#ops + 1] = { type = "add", oldLine = 0, newLine = prefix + j + 1, text = b[prefix + j + 1] }
          j = j + 1
        end
      end
      while i < am do
        ops[#ops + 1] = { type = "del", oldLine = prefix + i + 1, newLine = 0, text = a[prefix + i + 1] }
        i = i + 1
      end
      while j < bn do
        ops[#ops + 1] = { type = "add", oldLine = 0, newLine = prefix + j + 1, text = b[prefix + j + 1] }
        j = j + 1
      end
    else
      for i = 1, am do
        ops[#ops + 1] = { type = "del", oldLine = prefix + i, newLine = 0, text = a[prefix + i] }
      end
      for j = 1, bn do
        ops[#ops + 1] = { type = "add", oldLine = 0, newLine = prefix + j, text = b[prefix + j] }
      end
    end
  end

  for k = 1, suffix do
    local oi = m - suffix + k
    local ni = n - suffix + k
    ops[#ops + 1] = { type = "ctx", oldLine = oi, newLine = ni, text = a[oi] }
  end
  return ops
end

function ide.hunks(old_code, new_code)
  local a = split_lines(old_code or "")
  local b = split_lines(new_code or "")
  local ops = compute_edit_ops(a, b)
  local change_spans = {}
  local i = 1
  while i <= #ops do
    if ops[i].type ~= "ctx" then
      local s = i
      while i <= #ops and ops[i].type ~= "ctx" do i = i + 1 end
      change_spans[#change_spans + 1] = { s = s, e = i - 1 }
    else
      i = i + 1
    end
  end

  if #change_spans == 0 then
    return { changed = false, added = 0, removed = 0, hunks = {} }
  end

  -- Group nearby spans separated by <= 2 context lines
  local groups = {}
  local cur = { s = change_spans[1].s, e = change_spans[1].e }
  for k = 2, #change_spans do
    local sp = change_spans[k]
    if sp.s - cur.e <= 3 then
      cur.e = sp.e
    else
      groups[#groups + 1] = cur
      cur = { s = sp.s, e = sp.e }
    end
  end
  groups[#groups + 1] = cur

  local hunks = {}
  local total_add, total_del = 0, 0
  for hid, g in ipairs(groups) do
    local cs = math.max(1, g.s - 2)
    local ce = math.min(#ops, g.e + 2)
    local hlines = {}
    local ostart, ocount, nstart, ncount = 0, 0, 0, 0
    for idx = cs, ce do
      local op = ops[idx]
      hlines[#hlines + 1] = op
      if op.type == "ctx" or op.type == "del" then
        if ostart == 0 then ostart = op.oldLine end
        ocount = ocount + 1
      end
      if op.type == "ctx" or op.type == "add" then
        if nstart == 0 then nstart = op.newLine end
        ncount = ncount + 1
      end
      if op.type == "add" then total_add = total_add + 1 end
      if op.type == "del" then total_del = total_del + 1 end
    end
    hunks[#hunks + 1] = {
      id = hid,
      oldStart = ostart,
      oldCount = ocount,
      newStart = nstart,
      newCount = ncount,
      opStart = g.s,
      opEnd = g.e,
      lines = hlines
    }
  end

  return {
    changed = true,
    added = total_add,
    removed = total_del,
    hunks = hunks
  }
end

function ide.apply_hunks(old_code, new_code, accept_ids)
  local src = old_code or ""
  local dst = new_code or ""
  local eol = string.find(src, "\r\n", 1, true) and "\r\n" or "\n"
  local had_nl = (string.sub(dst, -1) == "\n" or string.sub(src, -1) == "\n")
  local a = split_lines(src)
  local b = split_lines(dst)
  local ops = compute_edit_ops(a, b)
  local info = ide.hunks(src, dst)
  if not info.changed then
    return { ok = true, changed = false, appliedCount = 0, code = src }
  end

  local accepted = {}
  if type(accept_ids) == "table" then
    for _, id in ipairs(accept_ids) do accepted[id] = true end
  else
    for _, h in ipairs(info.hunks) do accepted[h.id] = true end
  end

  -- Map op index -> hunk id for non-ctx ops
  local op_hunk = {}
  local applied_count = 0
  for _, h in ipairs(info.hunks) do
    if accepted[h.id] then applied_count = applied_count + 1 end
    for idx = h.opStart, h.opEnd do op_hunk[idx] = h.id end
  end

  local out_lines = {}
  for idx = 1, #ops do
    local op = ops[idx]
    local hid = op_hunk[idx]
    if op.type == "ctx" then
      out_lines[#out_lines + 1] = op.text
    elseif hid and accepted[hid] then
      if op.type == "add" then
        out_lines[#out_lines + 1] = op.text
      end
    else
      if op.type == "del" then
        out_lines[#out_lines + 1] = op.text
      end
    end
  end

  local result = table.concat(out_lines, eol)
  if had_nl and #out_lines > 0 then result = result .. eol end
  return {
    ok = true,
    changed = (result ~= src),
    appliedCount = applied_count,
    totalHunks = #info.hunks,
    code = result
  }
end

-- ============================================================
-- Pure Lua 5.5 IntelliSense (Completion & Hover) + Dynamic Router
-- Zero C edits needed to extend IDE intelligence!
-- ============================================================

local NS_MEMBERS = {
  string = {
    { "len", "func", "string.len(s) -> byte length" },
    { "left", "func", "string.left(s, n [, utf8]) -> left slice" },
    { "right", "func", "string.right(s, n [, utf8]) -> right slice" },
    { "slice", "func", "string.slice(s, i [, j, utf8]) -> 1-based slice" },
    { "find", "func", "string.find(s, pat [, init]) -> i, j" },
    { "match", "func", "string.match(s, pat [, init]) -> captures" },
    { "gmatch", "func", "string.gmatch(s, pat) -> iterator" },
    { "replace", "func", "string.replace(s, pat, rep [, n]) -> str" },
    { "indexOf", "func", "string.indexOf(s, sub [, init]) -> 1-based pos" },
    { "startsWith", "func", "string.startsWith(s, prefix) -> bool" },
    { "endsWith", "func", "string.endsWith(s, suffix) -> bool" },
    { "split", "func", "string.split(s, sep) -> array" },
    { "join", "func", "string.join(arr, sep) -> string" },
    { "trim", "func", "string.trim(s) -> trimmed string" },
    { "format", "func", "string.format(fmt, ...) -> formatted string" },
    { "lower", "func", "string.lower(s)" },
    { "upper", "func", "string.upper(s)" },
    { "sub", "func", "string.sub(s, i [, j]) (Lua)" },
    { "byte", "func", "string.byte(s [, i, j])" },
    { "char", "func", "string.char(...)" }
  },
  table = {
    { "push", "func", "table.push(t, v) -> append to end (aardio!)" },
    { "pop", "func", "table.pop(t) -> remove & return last" },
    { "insert", "func", "table.insert(t, v [, pos]) (Note: 2-arg inserts at 1 in aardio!)" },
    { "remove", "func", "table.remove(t [, pos])" },
    { "sort", "func", "table.sort(t [, cmp])" },
    { "concat", "func", "table.concat(t [, sep, i, j])" },
    { "slice", "func", "table.slice(t, i [, j])" },
    { "clone", "func", "table.clone(t)" },
    { "unpack", "func", "table.unpack(t [, i, j])" },
    { "mix", "func", "table.mix(dst, src)" },
    { "assign", "func", "table.assign(dst, src)" },
    { "tostring", "func", "table.tostring(t)" }
  },
  io = {
    { "print", "func", "io.print(...) -> stdout" },
    { "open", "func", "io.open([path, mode])" },
    { "exist", "func", "io.exist(path) -> path or null" },
    { "fullpath", "func", "io.fullpath(path)" },
    { "popen", "func", "io.popen(cmd [, mode])" },
    { "createDir", "func", "io.createDir(path)" },
    { "remove", "func", "io.remove(path)" },
    { "lines", "func", "io.lines(path)" }
  },
  math = {
    { "abs", "func", "math.abs(x)" },
    { "floor", "func", "math.floor(x)" },
    { "ceil", "func", "math.ceil(x)" },
    { "min", "func", "math.min(...)" },
    { "max", "func", "math.max(...)" },
    { "sqrt", "func", "math.sqrt(x)" },
    { "random", "func", "math.random([m, n])" },
    { "size64", "func", "math.size64(lo [, hi]) -> 64-bit int (aardio)" },
    { "pi", "const", "3.141592653589793" }
  },
  win = {
    { "form", "func", "win.form(text=...; right=...; bottom=...)" },
    { "loopMessage", "func", "win.loopMessage() -> start Win32 message loop" },
    { "quitMessage", "func", "win.quitMessage([code])" },
    { "msgbox", "func", "win.msgbox(text [, title])" },
    { "delay", "func", "win.delay(ms)" },
    { "setPos", "func", "win.setPos(hwnd, x, y, cx, cy)" }
  },
  raw = {
    { "loadDll", "func", "raw.loadDll(dllPath [, abi]) -> DLL proxy" },
    { "buffer", "func", "raw.buffer(size [, init]) -> mutable byte buffer" },
    { "sizeof", "func", "raw.sizeof(struct)" },
    { "convert", "func", "raw.convert(src, struct)" },
    { "toPointer", "func", "raw.toPointer(obj)" },
    { "tostdcall", "func", "raw.tostdcall(fn, proto [, owner])" },
    { "tocdecl", "func", "raw.tocdecl(fn, proto [, owner])" }
  },
  aio = {
    { "backend", "func", "aio.backend() -> 'iocp' | 'io_uring' | 'epoll'" },
    { "tlsBackend", "func", "aio.tlsBackend() -> active TLS backend ('schannel' | 'openssl' | plugin)" },
    { "run", "func", "aio.run(fn) -> run Proactor fiber event loop" },
    { "spawn", "func", "aio.spawn(fn, ...) -> launch async fiber" },
    { "sleep", "func", "aio.sleep(ms) -> non-blocking fiber sleep" },
    { "listen", "func", "aio.listen(host, port) -> async TCP server" },
    { "connect", "func", "aio.connect(host, port) -> async TCP client" },
    { "readFile", "func", "aio.readFile(path) -> async file read" },
    { "writeFile", "func", "aio.writeFile(path, data) -> async file write" },
    { "workers", "func", "aio.workers(n, lang, code) -> multi-thread worker pool" }
  },
  dit = {
    { "eval", "func", "dit.eval(lang, code [, chunkName]) -> execute another language in same RtProject VM" },
    { "runFile", "func", "dit.runFile(path [, lang]) -> load & execute file in same RtProject VM" },
    { "langs", "func", "dit.langs() -> array of registered DIT language plugins" }
  },
  crypto = {
    { "randomBytes", "func", "crypto.randomBytes(n) -> OS CSPRNG bytes" },
    { "md5", "func", "crypto.md5(data) -> hex/raw digest" },
    { "sha1", "func", "crypto.sha1(data) -> digest" },
    { "sha256", "func", "crypto.sha256(data) -> digest" },
    { "sha512", "func", "crypto.sha512(data) -> digest" },
    { "hmac", "func", "crypto.hmac(alg, key, data) -> HMAC digest" },
    { "aesCtr", "func", "crypto.aesCtr(key, iv, data) -> AES-128/192/256 CTR" },
    { "aesGcm", "func", "crypto.aesGcm(key, nonce, data [, aad]) -> AEAD" },
    { "chacha20Poly1305", "func", "crypto.chacha20Poly1305(key, nonce, data [, aad]) -> RFC 8439 AEAD" },
    { "x25519", "func", "crypto.x25519(priv, pub) -> RFC 7748 shared secret" },
    { "ed25519", "func", "crypto.ed25519(...) -> RFC 8032 keygen/sign/verify" },
    { "bcryptPbkdf", "func", "crypto.bcryptPbkdf(pass, salt, keyLen, rounds) -> OpenSSH KDF" }
  },
  zlib = {
    { "compress", "func", "zlib.compress(data [, level]) -> pure aardio RFC 1950" },
    { "uncompress", "func", "zlib.uncompress(data) -> decompressed bytes" },
    { "gzCompress", "func", "zlib.gzCompress(data) -> gzip bytes" },
    { "gzUncompress", "func", "zlib.gzUncompress(data) -> raw bytes" },
    { "crc32", "func", "zlib.crc32(data [, init]) -> uint32" }
  },
  dns = {
    { "query", "func", "dns.query(host [, qtype, opts]) -> Do53 / DoT 853 / DoH 443" },
    { "resolve", "func", "dns.resolve(host [, opts]) -> IP address list" }
  },
  ssh = {
    { "client", "func", "ssh.client(opts) -> pure aardio SSH-2 client (supports SOCKS5 proxy & DoT/DoH)" }
  },
  sftp = {
    { "client", "func", "sftp.client(opts) -> pure aardio SFTP v3 client (upload/download/resume/proxy)" },
    { "fromSsh", "func", "sftp.fromSsh(sshCli) -> attach SFTP subsystem to connected SSH client" }
  },
  sync = {
    { "atomic", "func", "sync.atomic(name [, init]) -> lock-free cross-thread int64" },
    { "buffer", "func", "sync.buffer(name, size) -> cross-thread shared memory" },
    { "channel", "func", "sync.channel(name, cap) -> thread-safe MPMC channel" },
    { "stats", "func", "sync.stats() -> process shared pool statistics" }
  },
  bundle = {
    { "info", "func", "bundle.info() -> DITPK01 polyglot bundle metadata" },
    { "exists", "func", "bundle.exists(vpath) -> bool (in-memory VFS)" },
    { "read", "func", "bundle.read(vpath) -> string (zero-extract VFS read)" },
    { "list", "func", "bundle.list() -> array of bundled paths" },
    { "exec", "func", "bundle.exec(vpath [, lang]) -> execute bundled script" }
  },
  JSON = {
    { "stringify", "func", "JSON.stringify(val [, pretty]) -> JSON string" },
    { "parse", "func", "JSON.parse(str) -> table/value" },
    { "tryParse", "func", "JSON.tryParse(str) -> value or null" }
  },
  console = {
    { "log", "func", "console.log(...) -> console output" },
    { "printf", "func", "console.printf(fmt, ...)" },
    { "dumpJson", "func", "console.dumpJson(val)" },
    { "pause", "func", "console.pause([wait])" }
  },
  time = {
    { "tick", "func", "time.tick() -> monotonic ms" },
    { "now", "func", "time.now() -> current time object" },
    { "iso8601", "func", "time.iso8601()" }
  },
  thread = {
    { "create", "func", "thread.create(fn, ...)" },
    { "invoke", "func", "thread.invoke(fn, ...)" },
    { "waitClose", "func", "thread.waitClose(h)" },
    { "set", "func", "thread.set(key, val)" },
    { "get", "func", "thread.get(key)" }
  }
}

local AAU_KWS = {
  "var", "function", "class", "ctor", "this", "owner", "namespace", "import",
  "if", "elseif", "else", "select", "case", "for", "while", "try", "catch",
  "return", "break", "continue", "null", "true", "false",
  "string", "table", "math", "io", "raw", "thread", "time", "win", "JSON",
  "console", "aio", "sync", "bundle", "crypto", "dit", "shared",
  "zlib", "dns", "ssh", "sftp", "fsys"
}
local LUA_KWS = {
  "local", "global", "function", "end", "if", "then", "elseif", "else",
  "for", "in", "while", "do", "repeat", "until", "return", "break",
  "nil", "true", "false", "and", "or", "not", "require", "print", "pairs",
  "ipairs", "pcall", "xpcall", "string", "table", "math", "io", "os",
  "coroutine", "debug", "aio", "sync", "bundle", "crypto", "dit", "shared"
}
local TEAL_KWS = {
  "local", "global", "record", "enum", "type", "interface", "function", "end",
  "if", "then", "elseif", "else", "for", "in", "while", "do", "repeat", "until",
  "return", "break", "as", "is", "nil", "true", "false", "and", "or", "not",
  "string", "number", "integer", "boolean", "any", "require", "print",
  "aio", "sync", "bundle", "crypto", "dit", "shared"
}
local STAR_KWS = {
  "def", "return", "if", "elif", "else", "for", "in", "and", "or", "not",
  "pass", "break", "continue", "load", "lambda", "True", "False", "None",
  "len", "range", "dict", "list", "tuple", "str", "int", "print", "dit"
}
local JS_KWS = {
  "const", "let", "var", "function", "async", "await", "return", "if", "else",
  "for", "while", "do", "switch", "case", "break", "continue", "try", "catch",
  "finally", "throw", "class", "extends", "new", "this", "typeof", "instanceof",
  "import", "export", "null", "undefined", "true", "false", "Promise", "JSON",
  "Math", "Array", "Object", "console", "crypto", "dit", "shared"
}
local PHP_KWS = {
  "function", "class", "interface", "trait", "extends", "implements", "namespace",
  "use", "public", "protected", "private", "static", "readonly", "const", "var",
  "if", "elseif", "else", "switch", "case", "match", "for", "foreach", "as",
  "while", "do", "try", "catch", "finally", "throw", "return", "yield", "fn",
  "new", "echo", "print", "require", "require_once", "include", "include_once",
  "array", "true", "false", "null", "dit_shared", "json_encode", "json_decode",
  "preg_match", "preg_replace", "strlen", "explode", "implode", "str_replace"
}

local function scan_doc_symbols(code)
  local syms = {}
  local seen = {}
  local dsg_ctrls = {}
  local in_dsg = false
  local lines = split_lines(code or "")
  for ln_no, raw in ipairs(lines) do
    if string.find(raw, "/*DSG{{*/", 1, true) then in_dsg = true
    elseif in_dsg then
      if string.find(raw, "/*}}*/", 1, true) then
        in_dsg = false
      else
        local cname, ccls = string.match(raw, "^%s*([%a_][%w_]*)%s*=%s*{.-cls%s*=%s*[\"']([^\"']+)[\"']")
        if cname then
          dsg_ctrls[#dsg_ctrls + 1] = { cname, "ctrl", "win.form control (" .. ccls .. ") L" .. ln_no }
        end
      end
    else
      local fn = string.match(raw, "local%s+function%s+([%a_][%w_]*)")
        or string.match(raw, "^%s*function%s+([%a_][%w_]*)")
        or string.match(raw, "var%s+([%a_][%w_]*)%s*=%s*function")
      if fn and not seen[fn] then
        seen[fn] = true
        syms[#syms + 1] = { fn, "func", "function (line " .. ln_no .. ")" }
      end
      local vn = string.match(raw, "^%s*var%s+([%a_][%w_]*)") or string.match(raw, "^%s*local%s+([%a_][%w_]*)")
      if vn and vn ~= "function" and not seen[vn] then
        seen[vn] = true
        syms[#syms + 1] = { vn, "var", "local variable (line " .. ln_no .. ")" }
      end
    end
  end
  return syms, dsg_ctrls
end

function ide.complete(code, line0, col0, lang)
  lang = lang or "aardio"
  local lines = split_lines(code or "")
  local ln = lines[(line0 or 0) + 1] or ""
  local c = math.min(#ln, math.max(0, col0 or #ln))
  local before = string.sub(ln, 1, c)
  local full = string.match(before, "([%a_][%w_%.]*)$") or ""
  local dot_ns, mem_pfx = string.match(full, "^([%a_][%w_]*)%.([%w_]*)$")
  local items = {}
  local replace_len = 0

  local syms, dsg_ctrls = scan_doc_symbols(code)

  if dot_ns then
    replace_len = #mem_pfx
    local low_pfx = string.lower(mem_pfx)
    local grp = NS_MEMBERS[dot_ns]
    if grp then
      for _, it in ipairs(grp) do
        if low_pfx == "" or string.sub(string.lower(it[1]), 1, #low_pfx) == low_pfx then
          items[#items + 1] = { label = it[1], kind = it[2], detail = it[3] }
        end
      end
    elseif dot_ns == "winform" or dot_ns == "mainForm" then
      for _, it in ipairs(dsg_ctrls) do
        if low_pfx == "" or string.sub(string.lower(it[1]), 1, #low_pfx) == low_pfx then
          items[#items + 1] = { label = it[1], kind = it[2], detail = it[3] }
        end
      end
      for _, base in ipairs({
        { "show", "func", "winform.show([flag])" },
        { "close", "func", "winform.close()" },
        { "add", "func", "winform.add(controls)" },
        { "text", "prop", "Form title text" },
        { "hwnd", "prop", "Native Win32 HWND" }
      }) do
        if low_pfx == "" or string.sub(string.lower(base[1]), 1, #low_pfx) == low_pfx then
          items[#items + 1] = { label = base[1], kind = base[2], detail = base[3] }
        end
      end
    end
  else
    replace_len = #full
    local low_pfx = string.lower(full)
    if #low_pfx >= 1 then
      for _, s in ipairs(syms) do
        if string.sub(string.lower(s[1]), 1, #low_pfx) == low_pfx then
          items[#items + 1] = { label = s[1], kind = s[2], detail = s[3] }
        end
      end
      local kws = AAU_KWS
      if lang == "lua" or lang == "lua54" then kws = LUA_KWS
      elseif lang == "teal" then kws = TEAL_KWS
      elseif lang == "starlark" then kws = STAR_KWS
      elseif lang == "js" then kws = JS_KWS
      elseif lang == "php" then kws = PHP_KWS
      end
      for _, kw in ipairs(kws) do
        if string.sub(string.lower(kw), 1, #low_pfx) == low_pfx then
          items[#items + 1] = { label = kw, kind = NS_MEMBERS[kw] and "ns" or "kw", detail = NS_MEMBERS[kw] and (kw .. ".* namespace") or (lang .. " keyword") }
        end
      end
    end
  end

  return {
    ok = true,
    prefix = dot_ns and mem_pfx or full,
    replaceLen = replace_len,
    items = items,
    engine = "Lua 5.5"
  }
end

local NS_DOC_MAP = {
  string = "functions/string.md",
  table = "functions/table.md",
  io = "functions/io-fsys.md",
  fsys = "functions/io-fsys.md",
  math = "functions/math.md",
  raw = "functions/raw-dll.md",
  thread = "functions/thread-fiber.md",
  fiber = "functions/thread-fiber.md",
  aio = "functions/thread-fiber.md",
  sync = "functions/thread-fiber.md",
  time = "functions/time.md",
  com = "functions/com.md",
  win = "functions/stdlib.md",
  JSON = "functions/stdlib.md",
  console = "functions/stdlib.md",
  bundle = "functions/stdlib.md"
}

local function scan_doc_functions(code)
  local funcs = {}
  local lines = split_lines(code or "")
  for ln_no, raw in ipairs(lines) do
    local name, params = string.match(raw, "local%s+function%s+([%a_][%w_]*)%s*%(([^%)]*)%)")
    if not name then
      name, params = string.match(raw, "^%s*function%s+([%a_][%w_%.]*)%s*%(([^%)]*)%)")
    end
    if not name then
      name, params = string.match(raw, "var%s+([%a_][%w_]*)%s*=%s*function%s*%(([^%)]*)%)")
    end
    if name and not funcs[name] then
      funcs[name] = {
        signature = name .. "(" .. (string.match(params or "", "^%s*(.-)%s*$") or "") .. ")",
        line = ln_no
      }
    end
  end
  return funcs
end

function ide.signature(code, line0, col0, lang)
  local lines = split_lines(code or "")
  local ln = lines[(line0 or 0) + 1] or ""
  local c = math.min(#ln, math.max(0, col0 or #ln))
  local before = string.sub(ln, 1, c)

  -- Scan backward for enclosing unclosed '('
  local depth = 0
  local commas = 0
  local open_pos = nil
  local in_dq, in_sq = false, false
  for i = #before, 1, -1 do
    local ch = string.sub(before, i, i)
    if ch == '"' and not in_sq then
      in_dq = not in_dq
    elseif ch == "'" and not in_dq then
      in_sq = not in_sq
    elseif not in_dq and not in_sq then
      if ch == ")" then
        depth = depth + 1
      elseif ch == "(" then
        if depth == 0 then
          open_pos = i
          break
        else
          depth = depth - 1
        end
      elseif ch == "," and depth == 0 then
        commas = commas + 1
      end
    end
  end

  if not open_pos then
    return { ok = false }
  end

  local head = string.sub(before, 1, open_pos - 1)
  local fn_name = string.match(head, "([%a_][%w_%.]*)%s*$")
  if not fn_name or fn_name == "" then
    return { ok = false }
  end

  local ns, mem = string.match(fn_name, "^([%a_][%w_]*)%.([%a_][%w_]*)$")
  if ns and mem and NS_MEMBERS[ns] then
    for _, it in ipairs(NS_MEMBERS[ns]) do
      if it[1] == mem then
        local sig, desc = string.match(it[3], "^(.-)%s*%->%s*(.+)$")
        return {
          ok = true,
          func = fn_name,
          signature = sig or it[3],
          doc = desc or it[3],
          activeParam = commas,
          docId = NS_DOC_MAP[ns] or "functions/global.md",
          engine = "Lua 5.5"
        }
      end
    end
  end

  local doc_funcs = scan_doc_functions(code)
  if doc_funcs[fn_name] then
    return {
      ok = true,
      func = fn_name,
      signature = doc_funcs[fn_name].signature,
      doc = "Local function defined at line " .. doc_funcs[fn_name].line,
      activeParam = commas,
      docId = "",
      engine = "Lua 5.5"
    }
  end

  return { ok = false, func = fn_name, activeParam = commas }
end

function ide.hover(code, line0, col0, lang)
  local lines = split_lines(code or "")
  local ln = lines[(line0 or 0) + 1] or ""
  local c = math.min(#ln, math.max(1, (col0 or 0) + 1))
  local s, e = c, c
  while s > 1 and string.match(string.sub(ln, s - 1, s - 1), "[%w_%.]") do s = s - 1 end
  while e < #ln and string.match(string.sub(ln, e + 1, e + 1), "[%w_]") do e = e + 1 end
  local tok = string.sub(ln, s, e)
  local ns, mem = string.match(tok, "^([%a_][%w_]*)%.([%a_][%w_]*)$")
  if ns and mem and NS_MEMBERS[ns] then
    for _, it in ipairs(NS_MEMBERS[ns]) do
      if it[1] == mem then
        return {
          ok = true,
          symbol = tok,
          docId = NS_DOC_MAP[ns] or "functions/global.md",
          content = "```" .. (lang or "aardio") .. "\n" .. it[3] .. "\n```\n标准库函数 `" .. tok .. "`（按 `F1` 查看完整 L1 文档）。",
          engine = "Lua 5.5"
        }
      end
    end
  end
  if NS_MEMBERS[tok] then
    local names = {}
    for i = 1, math.min(10, #NS_MEMBERS[tok]) do names[#names + 1] = "`" .. NS_MEMBERS[tok][i][1] .. "`" end
    return {
      ok = true,
      symbol = tok,
      docId = NS_DOC_MAP[tok] or "functions/global.md",
      content = "**" .. tok .. ".* 命名空间**\n\n常用成员：" .. table.concat(names, ", ") .. " …",
      engine = "Lua 5.5"
    }
  end
  local doc_funcs = scan_doc_functions(code)
  if doc_funcs[tok] then
    return {
      ok = true,
      symbol = tok,
      docId = "",
      content = "```" .. (lang or "aardio") .. "\n" .. doc_funcs[tok].signature .. "\n```\n当前文件定义函数（第 " .. doc_funcs[tok].line .. " 行）。",
      engine = "Lua 5.5"
    }
  end
  local syms, dsg_ctrls = scan_doc_symbols(code)
  for _, it in ipairs(syms) do
    if it[1] == tok then
      return { ok = true, symbol = tok, docId = "", content = "**" .. tok .. "** (`" .. it[2] .. "`)\n\n" .. it[3], engine = "Lua 5.5" }
    end
  end
  for _, it in ipairs(dsg_ctrls) do
    if it[1] == tok then
      return { ok = true, symbol = tok, docId = "functions/stdlib.md", content = "**" .. tok .. "**\n\n" .. it[3], engine = "Lua 5.5" }
    end
  end
  return { ok = false, symbol = tok, content = "", docId = "" }
end

local ALLOWED_IDE_ACTIONS = {
  status = true,
  agent_plugins_list = true,
  agent_plugins_load = true,
  agent_plugins_unload = true,
  agent_plugins_reload = true,
  agent_plugins_toggle = true,
  agent_plugins_read = true,
  agent_tools_list = true,
  agent_tool_exec = true,
  agent_prompt_assemble = true,
  agent_presets_list = true,
  agent_skills_list = true,
  agent_skills_read = true,
}

local ALLOWED_AAU_ACTIONS = {
  analyze = true,
  lint = true,
  stats = true,
  autofix = true,
  dsg_audit = true,
  launch_gui = true,
  gui_status = true,
  gui_window = true,
  gui_kill = true,
  ui_agent_run = true,
  llm_proxy = true,
  stdlib_tree = true,
  stdlib_list = true,
  stdlib_read = true,
  tests_list = true,
  tests_read = true,
  tests_run = true,
  pick_folder = true,
  pick_file = true,
  project_default_base = true,
  project_create = true,
  project_open = true,
  project_get_props = true,
  project_save_props = true,
  project_fs_list = true,
  project_fs_read = true,
  project_fs_write = true,
  project_build = true,
  project_inspect_exe = true,
  history_read_json = true,
  history_write_json = true,
  history_snapshot_save = true,
  history_snapshot_read = true,
  history_snapshot_delete = true,
  settings_read = true,
  settings_write = true,
  project_fs_mkdir = true,
  project_fs_rename = true,
  project_fs_delete = true,
  project_fs_reveal = true,
  project_fs_stat = true,
  project_fs_all_files = true,
  project_search = true,
  terminal_exec = true,
  git_status = true,
  git_diff = true,
  git_action = true,
  dap_start = true,
  dap_cmd = true,
  dap_poll = true,
  dap_stop = true,
  scratch_save_as = true,
  runtime_info = true,
  runtime_switch = true,
  runtime_handoff_save = true,
  runtime_handoff_take = true,
}

function ide.dispatch(req)
  if type(req) ~= "table" or type(req.action) ~= "string" then
    return { ok = false, error = "missing action" }
  end
  local act = req.action
  if act == "complete" then
    return ide.complete(req.code, req.line, req.col, req.lang)
  elseif act == "hover" then
    return ide.hover(req.code, req.line, req.col, req.lang)
  elseif act == "signature" then
    return ide.signature(req.code, req.line, req.col, req.lang)
  elseif act == "format" then
    return ide.format(req.code, req.lang)
  elseif act == "diff" then
    return ide.diff(req.oldCode, req.newCode)
  elseif act == "hunks" then
    return ide.hunks(req.oldCode, req.newCode)
  elseif act == "apply_hunks" then
    return ide.apply_hunks(req.oldCode, req.newCode, req.acceptIds)
  elseif ALLOWED_IDE_ACTIONS[act] and type(ide[act]) == "function" then
    return ide[act](req)
  elseif ALLOWED_AAU_ACTIONS[act] and type(shared.aau) == "table" and type(shared.aau[act]) == "function" then
    return shared.aau[act](req)
  end
  return { ok = false, error = "unknown ide action: " .. act }
end

-- Cross-language runtime status & self-check (calls into aardio-jit on shared.aau!)
function ide.status()
  local aau_ready = (type(shared.aau) == "table")
  local cross_ok = false
  if aau_ready and type(shared.aau.ping) == "function" then
    cross_ok = (shared.aau.ping(21) == 42)
  end
  return {
    ok = true,
    runtime = "Lua 5.5 + aardio-jit (shared RtProject VM)",
    lua_ready = true,
    aardio_jit_ready = aau_ready,
    cross_lang_interop = cross_ok
  }
end

return "ide_core.lua loaded"
