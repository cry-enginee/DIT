// DIT Standard Library: querystring (URL query parsing & serialization)

export function escape(str) {
    return encodeURIComponent(String(str));
}

export function unescape(str) {
    return decodeURIComponent(String(str).replace(/\+/g, " "));
}

export function parse(str, sep = "&", eq = "=") {
    const out = {};
    if (!str) return out;
    const s = String(str).startsWith("?") ? String(str).slice(1) : String(str);
    if (!s) return out;
    const parts = s.split(sep);
    for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        if (!part) continue;
        const idx = part.indexOf(eq);
        const k = unescape(idx >= 0 ? part.slice(0, idx) : part);
        const v = idx >= 0 ? unescape(part.slice(idx + eq.length)) : "";
        if (Object.prototype.hasOwnProperty.call(out, k)) {
            if (Array.isArray(out[k])) out[k].push(v);
            else out[k] = [out[k], v];
        } else {
            out[k] = v;
        }
    }
    return out;
}

export function stringify(obj, sep = "&", eq = "=") {
    if (!obj || typeof obj !== "object") return "";
    const keys = Object.keys(obj);
    const pairs = [];
    for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const v = obj[k];
        if (Array.isArray(v)) {
            for (let j = 0; j < v.length; j++) {
                pairs.push(escape(k) + eq + escape(v[j]));
            }
        } else if (v !== undefined) {
            pairs.push(escape(k) + eq + escape(v));
        }
    }
    return pairs.join(sep);
}

export default { parse, stringify, escape, unescape };
