// DIT Standard Library: csv (RFC 4180 CSV parser & serializer)

export function parse(text, opts = {}) {
    const delim = opts.delimiter || ",";
    const useHeaders = !!opts.headers;
    const src = String(text || "");
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;
    let i = 0;

    while (i < src.length) {
        const ch = src[i];
        if (inQuotes) {
            if (ch === "\"") {
                if (i + 1 < src.length && src[i + 1] === "\"") {
                    field += "\"";
                    i += 2;
                } else {
                    inQuotes = false;
                    i++;
                }
            } else {
                field += ch;
                i++;
            }
        } else {
            if (ch === "\"" && field.length === 0) {
                inQuotes = true;
                i++;
            } else if (ch === delim) {
                row.push(field);
                field = "";
                i++;
            } else if (ch === "\r" || ch === "\n") {
                if (ch === "\r" && i + 1 < src.length && src[i + 1] === "\n") i++;
                row.push(field);
                rows.push(row);
                row = [];
                field = "";
                i++;
            } else {
                field += ch;
                i++;
            }
        }
    }
    if (field.length > 0 || row.length > 0) {
        row.push(field);
        rows.push(row);
    }
    if (!useHeaders || rows.length === 0) return rows;
    const hdr = rows[0];
    const objs = [];
    for (let r = 1; r < rows.length; r++) {
        const o = {};
        for (let c = 0; c < hdr.length; c++) {
            o[hdr[c]] = rows[r][c] !== undefined ? rows[r][c] : "";
        }
        objs.push(o);
    }
    return objs;
}

function escapeField(val, delim) {
    const s = val === null || val === undefined ? "" : String(val);
    if (s.includes(delim) || s.includes("\"") || s.includes("\n") || s.includes("\r")) {
        return "\"" + s.replace(/\"/g, "\"\"") + "\"";
    }
    return s;
}

export function stringify(rows, opts = {}) {
    const delim = opts.delimiter || ",";
    const nl = opts.newline || "\n";
    if (!Array.isArray(rows) || rows.length === 0) return "";
    if (!Array.isArray(rows[0]) && typeof rows[0] === "object" && rows[0] !== null) {
        const cols = opts.columns || Object.keys(rows[0]);
        const lines = [cols.map(c => escapeField(c, delim)).join(delim)];
        for (let i = 0; i < rows.length; i++) {
            lines.push(cols.map(c => escapeField(rows[i][c], delim)).join(delim));
        }
        return lines.join(nl);
    }
    return rows.map(r => r.map(v => escapeField(v, delim)).join(delim)).join(nl);
}

export default { parse, stringify };
