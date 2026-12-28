// DIT Standard Library: path (Node-compatible POSIX & Windows path utilities)

const isWin = (typeof process !== "undefined" && process.platform === "win32");
export const sep = isWin ? "\\" : "/";
export const delimiter = isWin ? ";" : ":";

function toSlash(p) {
    return String(p).replace(/\\/g, "/");
}

function splitDrive(p) {
    if (p.length >= 2 && p[1] === ":" && /[A-Za-z]/.test(p[0])) {
        return [p.slice(0, 2), p.slice(2)];
    }
    return ["", p];
}

export function isAbsolute(p) {
    const s = toSlash(p);
    if (s.startsWith("/")) return true;
    return s.length >= 3 && s[1] === ":" && s[2] === "/" && /[A-Za-z]/.test(s[0]);
}

export function normalize(p) {
    if (!p) return ".";
    const raw = toSlash(p);
    const [drive, rest] = splitDrive(raw);
    const abs = rest.startsWith("/");
    const parts = rest.split("/");
    const stack = [];
    for (let i = 0; i < parts.length; i++) {
        const seg = parts[i];
        if (!seg || seg === ".") continue;
        if (seg === "..") {
            if (stack.length > 0 && stack[stack.length - 1] !== "..") {
                stack.pop();
            } else if (!abs) {
                stack.push("..");
            }
        } else {
            stack.push(seg);
        }
    }
    let out = (abs ? "/" : "") + stack.join("/");
    if (!out) out = abs ? "/" : ".";
    return drive + out;
}

export function join(...segments) {
    const filtered = [];
    for (let i = 0; i < segments.length; i++) {
        const s = String(segments[i]);
        if (s.length > 0) filtered.push(s);
    }
    if (filtered.length === 0) return ".";
    return normalize(filtered.join("/"));
}

export function resolve(...segments) {
    let resolved = "";
    for (let i = segments.length - 1; i >= 0; i--) {
        const seg = toSlash(segments[i]);
        if (!seg) continue;
        resolved = resolved ? seg + "/" + resolved : seg;
        if (isAbsolute(resolved)) break;
    }
    if (!isAbsolute(resolved)) {
        const cwd = (typeof process !== "undefined" && typeof process.cwd === "function") ? process.cwd() : "/";
        resolved = resolved ? toSlash(cwd) + "/" + resolved : toSlash(cwd);
    }
    return normalize(resolved);
}

export function dirname(p) {
    const s = toSlash(p);
    const [drive, rest] = splitDrive(s);
    let end = rest.length;
    while (end > 1 && rest[end - 1] === "/") end--;
    const trimmed = rest.slice(0, end);
    const idx = trimmed.lastIndexOf("/");
    if (idx < 0) return drive ? drive + "." : ".";
    if (idx === 0) return drive + "/";
    return drive + trimmed.slice(0, idx);
}

export function basename(p, ext) {
    const s = toSlash(p);
    let end = s.length;
    while (end > 1 && s[end - 1] === "/") end--;
    const trimmed = s.slice(0, end);
    const idx = trimmed.lastIndexOf("/");
    let base = idx >= 0 ? trimmed.slice(idx + 1) : trimmed;
    if (ext && base.endsWith(ext) && base.length > ext.length) {
        base = base.slice(0, base.length - ext.length);
    }
    return base;
}

export function extname(p) {
    const base = basename(p);
    const idx = base.lastIndexOf(".");
    if (idx <= 0) return "";
    return base.slice(idx);
}

export function parse(p) {
    const s = toSlash(p);
    const [drive, rest] = splitDrive(s);
    const root = drive + (rest.startsWith("/") ? "/" : "");
    const dir = dirname(p);
    const base = basename(p);
    const ext = extname(p);
    const name = ext ? base.slice(0, base.length - ext.length) : base;
    return { root, dir, base, ext, name };
}

export function format(obj) {
    const dir = obj.dir || obj.root || "";
    const base = obj.base || ((obj.name || "") + (obj.ext || ""));
    if (!dir) return base;
    if (dir.endsWith("/") || dir.endsWith("\\")) return dir + base;
    return dir + "/" + base;
}

export default {
    sep, delimiter, isAbsolute, normalize, join, resolve,
    dirname, basename, extname, parse, format
};
