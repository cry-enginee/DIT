// DIT pure-JS Node-compatible DNS module backed by PAL pal_net_resolve (__js_dns_lookup)

export function lookupSync(hostname, opts) {
    const fam = typeof opts === "number" ? opts : (opts && opts.family ? opts.family : 0);
    const all = !!(opts && typeof opts === "object" && opts.all);
    const rows = __js_dns_lookup(hostname, fam);
    if (!rows || rows.length === 0) throw new Error("ENOTFOUND: " + hostname);
    return all ? rows : rows[0];
}

export function lookup(hostname, opts, cb) {
    if (typeof opts === "function") { cb = opts; opts = {}; }
    queueMicrotask(() => {
        try {
            const res = lookupSync(hostname, opts);
            if (opts && opts.all) cb(null, res);
            else cb(null, res.address, res.family);
        } catch (err) {
            cb(err);
        }
    });
}

export function resolve4(hostname, cb) {
    queueMicrotask(() => {
        try {
            const rows = __js_dns_lookup(hostname, 4);
            cb(null, rows.map((r) => r.address));
        } catch (err) {
            cb(err);
        }
    });
}

export function resolve6(hostname, cb) {
    queueMicrotask(() => {
        try {
            const rows = __js_dns_lookup(hostname, 6);
            cb(null, rows.map((r) => r.address));
        } catch (err) {
            cb(err);
        }
    });
}

export const promises = {
    async lookup(hostname, opts) {
        return lookupSync(hostname, opts);
    },
    async resolve(hostname) {
        return __js_dns_lookup(hostname, 0).map((r) => r.address);
    },
    async resolve4(hostname) {
        return __js_dns_lookup(hostname, 4).map((r) => r.address);
    },
    async resolve6(hostname) {
        return __js_dns_lookup(hostname, 6).map((r) => r.address);
    }
};

export default { lookupSync, lookup, resolve: resolve4, resolve4, resolve6, promises };
