// DIT pure-JS Node-compatible HTTPS module backed by L1 vm_aio + PAL TLS
import { createAsyncServer, fetchStream } from "aio_http";

export function createServer(opts, handler) {
    return createAsyncServer(opts, handler);
}

export function get(url, opts, cb) {
    if (typeof opts === "function") { cb = opts; opts = {}; }
    fetchStream(url, Object.assign({ method: "GET" }, opts || {})).then((resp) => {
        if (typeof cb === "function") cb(resp);
    });
}

export { fetchStream };
export default { createServer, get, fetchStream };
