-- DIT Android Host Bridge Standard Library for Lua
local raw = _G.android or {}
local M = {}

function M.available()
    return raw.available ~= nil and raw.available() or false
end

function M.call(method, argsJson)
    return raw.call(tostring(method), argsJson or "{}")
end

function M.toast(text, isLong)
    return raw.toast(tostring(text or ""), isLong and true or false)
end

function M.vibrate(ms)
    return raw.vibrate(tonumber(ms) or 50)
end

function M.getClipboard()
    return raw.getClipboard()
end

function M.setClipboard(text)
    return raw.setClipboard(tostring(text or ""))
end

function M.deviceInfo()
    return raw.deviceInfo()
end

function M.appDirs()
    return raw.appDirs()
end

function M.openUrl(url)
    return raw.openUrl(tostring(url))
end

function M.notify(title, text)
    return raw.notify(tostring(title or "DIT"), tostring(text or ""))
end

function M.evalJs(code)
    return raw.evalJs(tostring(code or ""))
end

function M.postMessage(payload)
    return raw.postMessage(tostring(payload or ""))
end

function M.pickFile(mimeType)
    return raw.pickFile(mimeType or "*/*")
end

function M.log(level, tag, text)
    if text == nil then
        if tag == nil then return raw.log(tostring(level or "")) end
        return raw.log(tostring(level or "DIT"), tostring(tag or ""))
    end
    return raw.log(tostring(level or "I"), tostring(tag or "DIT"), tostring(text or ""))
end

return M
