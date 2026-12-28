// DIT Standard Library: toml (TOML v1.0 subset parser & serializer)

function stripComment(line) {
    let inStr = false;
    let quote = "";
    for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (inStr) {
            if (c === "\\" && quote === "\"") { i++; continue; }
            if (c === quote) inStr = false;
        } else {
            if (c === "\"" || c === "'") { inStr = true; quote = c; }
            else if (c === "#") return line.slice(0, i).trim();
        }
    }
    return line.trim();
}

function splitTop(str, sep) {
    const parts = [];
    let cur = "";
    let depth = 0;
    let inStr = false;
    let quote = "";
    for (let i = 0; i < str.length; i++) {
        const c = str[i];
        if (inStr) {
            cur += c;
            if (c === "\\" && quote === "\"" && i + 1 < str.length) { cur += str[++i]; continue; }
            if (c === quote) inStr = false;
        } else {
            if (c === "\"" || c === "'") { inStr = true; quote = c; cur += c; }
            else if (c === "[" || c === "{") { depth++; cur += c; }
            else if (c === "]" || c === "}") { depth--; cur += c; }
            else if (c === sep && depth === 0) { parts.push(cur.trim()); cur = ""; }
            else cur += c;
        }
    }
    if (cur.trim().length > 0) parts.push(cur.trim());
    return parts;
}

function parseValue(raw) {
    const s = raw.trim();
    if (s === "true") return true;
    if (s === "false") return false;
    if (s.startsWith("\"") && s.endsWith("\"")) return JSON.parse(s);
    if (s.startsWith("'") && s.endsWith("'")) return s.slice(1, -1);
    if (s.startsWith("[") && s.endsWith("]")) {
        const inner = s.slice(1, -1).trim();
        if (!inner) return [];
        return splitTop(inner, ",").map(parseValue);
    }
    if (s.startsWith("{") && s.endsWith("}")) {
        const inner = s.slice(1, -1).trim();
        const obj = {};
        if (!inner) return obj;
        const kvs = splitTop(inner, ",");
        for (let i = 0; i < kvs.length; i++) {
            const eq = kvs[i].indexOf("=");
            if (eq > 0) obj[kvs[i].slice(0, eq).trim()] = parseValue(kvs[i].slice(eq + 1));
        }
        return obj;
    }
    const cleanNum = s.replace(/_/g, "");
    const n = Number(cleanNum);
    if (!isNaN(n) && cleanNum.length > 0) return n;
    return s;
}

function ensurePath(root, path) {
    let cur = root;
    const segs = path.split(".");
    for (let i = 0; i < segs.length; i++) {
        const k = segs[i].trim().replace(/^["']|["']$/g, "");
        if (!cur[k] || typeof cur[k] !== "object") cur[k] = {};
        cur = cur[k];
    }
    return cur;
}

export function parse(text) {
    const root = {};
    let cur = root;
    const lines = String(text || "").split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
        const line = stripComment(lines[i]);
        if (!line) continue;
        if (line.startsWith("[") && line.endsWith("]")) {
            const sec = line.slice(1, -1).trim();
            cur = ensurePath(root, sec);
            continue;
        }
        const eq = line.indexOf("=");
        if (eq > 0) {
            const key = line.slice(0, eq).trim().replace(/^["']|["']$/g, "");
            const val = parseValue(line.slice(eq + 1));
            cur[key] = val;
        }
    }
    return root;
}

function fmtVal(v) {
    if (typeof v === "string") return JSON.stringify(v);
    if (typeof v === "number" || typeof v === "boolean") return String(v);
    if (Array.isArray(v)) return "[" + v.map(fmtVal).join(", ") + "]";
    if (v && typeof v === "object") {
        return "{ " + Object.keys(v).map(k => k + " = " + fmtVal(v[k])).join(", ") + " }";
    }
    return "\"\"";
}

export function stringify(obj) {
    const lines = [];
    const sections = [];
    const keys = Object.keys(obj || {});
    for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const v = obj[k];
        if (v && typeof v === "object" && !Array.isArray(v)) sections.push([k, v]);
        else lines.push(k + " = " + fmtVal(v));
    }
    for (let i = 0; i < sections.length; i++) {
        const [sec, sub] = sections[i];
        if (lines.length > 0) lines.push("");
        lines.push("[" + sec + "]");
        const sk = Object.keys(sub);
        for (let j = 0; j < sk.length; j++) {
            lines.push(sk[j] + " = " + fmtVal(sub[sk[j]]));
        }
    }
    return lines.join("\n");
}

export default { parse, stringify };
