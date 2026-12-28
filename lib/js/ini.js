// DIT Standard Library: ini (INI config parser & serializer)

export function parse(text) {
    const out = {};
    let cur = out;
    const lines = String(text || "").split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line || line.startsWith(";") || line.startsWith("#")) continue;
        if (line.startsWith("[") && line.endsWith("]")) {
            const sec = line.slice(1, -1).trim();
            if (!out[sec] || typeof out[sec] !== "object") out[sec] = {};
            cur = out[sec];
            continue;
        }
        const eq = line.indexOf("=");
        if (eq > 0) {
            const k = line.slice(0, eq).trim();
            let v = line.slice(eq + 1).trim();
            if ((v.startsWith("\"") && v.endsWith("\"")) || (v.startsWith("'") && v.endsWith("'"))) {
                v = v.slice(1, -1);
            }
            cur[k] = v;
        }
    }
    return out;
}

export function stringify(obj) {
    const lines = [];
    const sections = [];
    const keys = Object.keys(obj || {});
    for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const v = obj[k];
        if (v && typeof v === "object" && !Array.isArray(v)) sections.push([k, v]);
        else lines.push(k + "=" + String(v));
    }
    for (let i = 0; i < sections.length; i++) {
        const [sec, sub] = sections[i];
        if (lines.length > 0) lines.push("");
        lines.push("[" + sec + "]");
        const sk = Object.keys(sub);
        for (let j = 0; j < sk.length; j++) {
            lines.push(sk[j] + "=" + String(sub[sk[j]]));
        }
    }
    return lines.join("\n");
}

export default { parse, stringify };
