// DIT Standard Library: http_router (Lightweight HTTP path router with :params)

function compilePattern(pattern) {
    const segs = String(pattern || "/").split("/").filter(Boolean);
    return segs;
}

function matchPattern(segs, path) {
    const clean = String(path || "/").split("?")[0];
    const parts = clean.split("/").filter(Boolean);
    const params = {};
    for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (s === "*") {
            params["*"] = parts.slice(i).join("/");
            return params;
        }
        if (i >= parts.length) return null;
        if (s.startsWith(":")) {
            params[s.slice(1)] = decodeURIComponent(parts[i]);
        } else if (s !== parts[i]) {
            return null;
        }
    }
    return parts.length === segs.length ? params : null;
}

export function createRouter() {
    const routes = [];
    const middlewares = [];

    function add(method, pattern, handler) {
        routes.push({ method: method.toUpperCase(), segs: compilePattern(pattern), handler });
        return router;
    }

    const router = {
        get:    (p, h) => add("GET", p, h),
        post:   (p, h) => add("POST", p, h),
        put:    (p, h) => add("PUT", p, h),
        delete: (p, h) => add("DELETE", p, h),
        patch:  (p, h) => add("PATCH", p, h),
        use(mw) { middlewares.push(mw); return router; },
        match(method, url) {
            const m = String(method || "GET").toUpperCase();
            for (let i = 0; i < routes.length; i++) {
                const r = routes[i];
                if (r.method !== m && r.method !== "*") continue;
                const params = matchPattern(r.segs, url);
                if (params !== null) return { handler: r.handler, params };
            }
            return null;
        },
        handle(req, res) {
            for (let i = 0; i < middlewares.length; i++) {
                if (middlewares[i](req, res) === false) return;
            }
            const hit = router.match(req.method, req.url);
            if (!hit) {
                res.status(404).end("Not Found");
                return;
            }
            req.params = hit.params;
            hit.handler(req, res);
        }
    };
    return router;
}

export default { createRouter };
