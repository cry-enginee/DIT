// DIT pure-JS Node-compatible util module (promisify, format, inspect, isDeepStrictEqual)

export function promisify(fn) {
    return function (...args) {
        return new Promise((resolve, reject) => {
            fn.call(this, ...args, (err, ...results) => {
                if (err) reject(err);
                else resolve(results.length <= 1 ? results[0] : results);
            });
        });
    };
}

export function format(fmt, ...args) {
    if (typeof fmt !== "string") {
        return [fmt, ...args].map((v) => inspect(v)).join(" ");
    }
    let idx = 0;
    let out = "";
    for (let i = 0; i < fmt.length; i++) {
        if (fmt[i] === "%" && i + 1 < fmt.length && idx < args.length) {
            const spec = fmt[i + 1];
            if (spec === "%") { out += "%"; i++; continue; }
            if (spec === "s") { out += String(args[idx++]); i++; continue; }
            if (spec === "d" || spec === "i") { out += String(parseInt(args[idx++], 10)); i++; continue; }
            if (spec === "f") { out += String(Number(args[idx++])); i++; continue; }
            if (spec === "j") { out += JSON.stringify(args[idx++]); i++; continue; }
            if (spec === "o" || spec === "O") { out += inspect(args[idx++]); i++; continue; }
        }
        out += fmt[i];
    }
    while (idx < args.length) out += " " + inspect(args[idx++]);
    return out;
}

export function inspect(val) {
    if (val === null) return "null";
    if (val === undefined) return "undefined";
    if (typeof val === "string") return "'" + val + "'";
    if (typeof val === "function") return "[Function: " + (val.name || "anonymous") + "]";
    if (typeof val !== "object") return String(val);
    try { return JSON.stringify(val); } catch (_) { return "[Object]"; }
}

export function isDeepStrictEqual(a, b) {
    if (a === b) return true;
    if (typeof a === "number" && typeof b === "number" && Number.isNaN(a) && Number.isNaN(b)) return true;
    if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    if (Array.isArray(a)) {
        if (a.length !== b.length) return false;
        for (let i = 0; i < a.length; i++) {
            if (!isDeepStrictEqual(a[i], b[i])) return false;
        }
        return true;
    }
    const ka = Object.keys(a), kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    for (const k of ka) {
        if (!(k in b) || !isDeepStrictEqual(a[k], b[k])) return false;
    }
    return true;
}

export function inherits(ctor, superCtor) {
    ctor.super_ = superCtor;
    Object.setPrototypeOf(ctor.prototype, superCtor.prototype);
}

export { TextEncoder, TextDecoder };
export default { promisify, format, inspect, isDeepStrictEqual, inherits, TextEncoder, TextDecoder };
