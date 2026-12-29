// DIT pure-JS Proactor Async HTTP/HTTPS Server, Async TCP & Streaming Fetch (SSE) backed by L1 vm_aio
import { EventEmitter } from "events";
import { ReadableStream } from "stream";

function parseUrlParts(rawUrl) {
    const u = new URL(rawUrl);
    const isHttps = u.protocol === "https:";
    const port = u.port ? parseInt(u.port, 10) : (isHttps ? 443 : 80);
    const path = (u.pathname || "/") + (u.search || "");
    return { protocol: u.protocol, isHttps, host: u.hostname, port, path, href: u.href };
}

function toRawStr(chunk) {
    if (typeof chunk === "string") return chunk;
    if (chunk === null || chunk === undefined) return "";
    return Buffer.from(chunk).toString("latin1");
}

// Concurrent Proactor HTTP/HTTPS server backed by aio.listen + aio.spawn
export function createAsyncServer(optsOrHandler, maybeHandler) {
    let tlsOpts = null;
    let handler = optsOrHandler;
    if (typeof optsOrHandler === "object" && optsOrHandler !== null) {
        tlsOpts = optsOrHandler;
        handler = maybeHandler;
    }
    const srv = new EventEmitter();
    if (typeof handler === "function") srv.on("request", handler);
    let aioSrv = null;
    let closed = false;
    let boundPort = 0;

    srv.listen = function (port = 0, host = "127.0.0.1", cb) {
        if (typeof host === "function") { cb = host; host = "127.0.0.1"; }
        if (typeof cb === "function") srv.once("listening", cb);
        aioSrv = aio.listen(host, port);
        if (!aioSrv) {
            srv.emit("error", new Error("aio.listen failed on " + host + ":" + port));
            return srv;
        }
        boundPort = aioSrv.port();
        queueMicrotask(() => srv.emit("listening"));

        aio.spawn(() => {
            while (!closed && aioSrv) {
                const conn = aioSrv.accept();
                if (!conn) break;
                aio.spawn(() => {
                    try {
                        if (tlsOpts) {
                            const cfg = {
                                certFile: tlsOpts.certFile,
                                keyFile: tlsOpts.keyFile,
                                certPem: tlsOpts.cert || tlsOpts.certPem,
                                keyPem: tlsOpts.key || tlsOpts.keyPem,
                                pfxFile: tlsOpts.pfxFile,
                                pfxData: tlsOpts.pfx || tlsOpts.pfxData,
                                password: tlsOpts.passphrase || tlsOpts.password
                            };
                            if (!conn.acceptTls(cfg)) { conn.close(); return; }
                        }
                        let buf = "";
                        while (buf.indexOf("\r\n\r\n") < 0 && buf.length < 65536) {
                            const chunk = conn.recv(8192);
                            if (!chunk || chunk.length === 0) { conn.close(); return; }
                            buf += chunk;
                        }
                        const sep = buf.indexOf("\r\n\r\n");
                        if (sep < 0) { conn.close(); return; }
                        const parsed = aio.parseHttpRequest(buf);
                        if (!parsed) { conn.close(); return; }
                        let bodyStr = buf.slice(sep + 4);
                        const clen = parsed.contentLength || 0;
                        while (bodyStr.length < clen) {
                            const more = conn.recv(Math.min(65536, clen - bodyStr.length));
                            if (!more || more.length === 0) break;
                            bodyStr += more;
                        }
                        const req = {
                            method: parsed.method || "GET",
                            url: parsed.path || "/",
                            headers: parsed.headers || {},
                            body: bodyStr
                        };
                        let statusCode = 200;
                        const respHeaders = {};
                        let headSent = false;
                        let chunked = false;
                        let finished = false;
                        const flushHead = (explicitLen) => {
                            if (headSent) return;
                            headSent = true;
                            if (explicitLen < 0) {
                                chunked = true;
                                respHeaders["Transfer-Encoding"] = "chunked";
                            }
                            const head = aio.buildHttpResponseHead(statusCode, respHeaders, explicitLen);
                            conn.send(head);
                        };
                        const res = {
                            statusCode: 200,
                            setHeader(k, v) { respHeaders[k] = String(v); },
                            writeHead(code, hdrs) {
                                statusCode = code;
                                this.statusCode = code;
                                if (hdrs) {
                                    for (const k of Object.keys(hdrs)) respHeaders[k] = String(hdrs[k]);
                                }
                            },
                            write(data) {
                                if (finished) return false;
                                statusCode = this.statusCode || statusCode;
                                flushHead(-1);
                                const raw = toRawStr(data);
                                if (raw.length > 0) {
                                    conn.send(raw.length.toString(16) + "\r\n" + raw + "\r\n");
                                }
                                return true;
                            },
                            end(data) {
                                if (finished) return;
                                finished = true;
                                statusCode = this.statusCode || statusCode;
                                const raw = data !== undefined && data !== null ? toRawStr(data) : "";
                                if (!headSent) {
                                    flushHead(raw.length);
                                    if (raw.length > 0) conn.send(raw);
                                } else {
                                    if (raw.length > 0) {
                                        if (chunked) conn.send(raw.length.toString(16) + "\r\n" + raw + "\r\n");
                                        else conn.send(raw);
                                    }
                                    if (chunked) conn.send("0\r\n\r\n");
                                }
                                conn.close();
                            }
                        };
                        const ret = srv.emit("request", req, res);
                        if (!ret && !finished) res.end("");
                    } catch (_) {
                        try { conn.close(); } catch (__) {}
                    }
                });
            }
        });
        return srv;
    };

    srv.address = function () { return { address: "127.0.0.1", port: boundPort, family: "IPv4" }; };
    srv.close = function (cb) {
        closed = true;
        if (aioSrv) { try { aioSrv.close(); } catch (_) {} aioSrv = null; }
        if (typeof cb === "function") queueMicrotask(cb);
        srv.emit("close");
    };
    return srv;
}

// True non-blocking streaming fetch (supports Transfer-Encoding: chunked & SSE text/event-stream)
export function fetchStream(url, opts = {}) {
    return new Promise((resolve, reject) => {
        const u = parseUrlParts(url);
        const method = (opts.method || "GET").toUpperCase();
        const hdrs = Object.assign({ Host: u.host + ((u.port !== 80 && u.port !== 443) ? ":" + u.port : ""), Connection: "close" }, opts.headers || {});
        const bodyRaw = opts.body !== undefined && opts.body !== null ? toRawStr(opts.body) : "";
        if (bodyRaw.length > 0 && !hdrs["Content-Length"] && !hdrs["content-length"]) {
            hdrs["Content-Length"] = String(bodyRaw.length);
        }

        aio.spawn(() => {
            let conn = null;
            try {
                conn = aio.connect(u.host, u.port);
                if (!conn) throw new Error("fetchStream connect failed: " + u.host + ":" + u.port);
                if (u.isHttps) {
                    const ok = conn.startTls({ serverName: u.host, insecure: !!opts.insecure });
                    if (!ok) throw new Error("fetchStream TLS handshake failed: " + u.host);
                }
                const head = aio.buildHttpRequestHead(method, u.path, hdrs);
                conn.send(head);
                if (bodyRaw.length > 0) conn.send(bodyRaw);

                let rawBuf = "";
                while (rawBuf.indexOf("\r\n\r\n") < 0 && rawBuf.length < 65536) {
                    const c = conn.recv(8192);
                    if (!c || c.length === 0) break;
                    rawBuf += c;
                }
                const sep = rawBuf.indexOf("\r\n\r\n");
                if (sep < 0) throw new Error("Invalid HTTP response headers");
                const headPart = rawBuf.slice(0, sep + 4);
                let rem = rawBuf.slice(sep + 4);
                const parsed = aio.parseHttpResponse(headPart) || { status: 200, reason: "OK", headers: {} };
                const rHeaders = new Headers();
                const ph = parsed.headers || {};
                for (const k of Object.keys(ph)) rHeaders.set(k, String(ph[k]));

                const te = (rHeaders.get("transfer-encoding") || "").toLowerCase();
                const isChunked = te.indexOf("chunked") >= 0;
                const clHeader = rHeaders.get("content-length");
                const contentLen = clHeader !== null && clHeader !== undefined ? parseInt(clHeader, 10) : -1;

                let streamCtrl = null;
                const bodyStream = new ReadableStream({
                    start(ctrl) { streamCtrl = ctrl; },
                    cancel() { if (conn) { try { conn.close(); } catch (_) {} conn = null; } }
                });

                const response = {
                    status: parsed.status || 200,
                    statusText: parsed.reason || "OK",
                    ok: (parsed.status || 200) >= 200 && (parsed.status || 200) < 300,
                    url: u.href,
                    headers: rHeaders,
                    body: bodyStream,
                    async text() {
                        const rdr = bodyStream.getReader();
                        const dec = new TextDecoder();
                        let out = "";
                        while (true) {
                            const { value, done } = await rdr.read();
                            if (done) break;
                            out += dec.decode(value);
                        }
                        return out;
                    },
                    async json() { return JSON.parse(await this.text()); }
                };

                resolve(response);

                // Pump response body chunks asynchronously into ReadableStream
                if (isChunked) {
                    let cbuf = rem;
                    while (true) {
                        while (cbuf.indexOf("\r\n") < 0) {
                            const more = conn.recv(16384);
                            if (!more || more.length === 0) { cbuf = ""; break; }
                            cbuf += more;
                        }
                        const crlf = cbuf.indexOf("\r\n");
                        if (crlf < 0) break;
                        const sizeHex = cbuf.slice(0, crlf).split(";")[0].trim();
                        const csize = parseInt(sizeHex, 16);
                        cbuf = cbuf.slice(crlf + 2);
                        if (!csize || csize <= 0) break;
                        while (cbuf.length < csize + 2) {
                            const more = conn.recv(Math.max(4096, csize + 2 - cbuf.length));
                            if (!more || more.length === 0) break;
                            cbuf += more;
                        }
                        const dataChunk = cbuf.slice(0, csize);
                        cbuf = cbuf.slice(csize + 2);
                        if (dataChunk.length > 0) streamCtrl.enqueue(new Uint8Array(Buffer.from(dataChunk)));
                    }
                } else {
                    let got = 0;
                    if (rem.length > 0) {
                        got += rem.length;
                        streamCtrl.enqueue(new Uint8Array(Buffer.from(rem)));
                    }
                    while (contentLen < 0 || got < contentLen) {
                        const want = contentLen > 0 ? Math.min(32768, contentLen - got) : 32768;
                        const more = conn.recv(want);
                        if (!more || more.length === 0) break;
                        got += more.length;
                        streamCtrl.enqueue(new Uint8Array(Buffer.from(more)));
                    }
                }
                streamCtrl.close();
                if (conn) { try { conn.close(); } catch (_) {} conn = null; }
            } catch (err) {
                if (conn) { try { conn.close(); } catch (_) {} conn = null; }
                reject(err);
            }
        });
    });
}

// Async Proactor TCP server & client
export function createAsyncTcpServer(onConn) {
    const srv = new EventEmitter();
    if (typeof onConn === "function") srv.on("connection", onConn);
    let aioSrv = null;
    let closed = false;
    let boundPort = 0;
    srv.listen = function (port = 0, host = "127.0.0.1", cb) {
        if (typeof host === "function") { cb = host; host = "127.0.0.1"; }
        if (typeof cb === "function") srv.once("listening", cb);
        aioSrv = aio.listen(host, port);
        boundPort = aioSrv.port();
        queueMicrotask(() => srv.emit("listening"));
        aio.spawn(() => {
            while (!closed && aioSrv) {
                const c = aioSrv.accept();
                if (!c) break;
                const sock = wrapAioSocket(c);
                srv.emit("connection", sock);
                sock._startRead();
            }
        });
        return srv;
    };
    srv.address = () => ({ address: "127.0.0.1", port: boundPort, family: "IPv4" });
    srv.close = (cb) => {
        closed = true;
        if (aioSrv) { try { aioSrv.close(); } catch (_) {} aioSrv = null; }
        if (typeof cb === "function") queueMicrotask(cb);
    };
    return srv;
}

function wrapAioSocket(conn) {
    const sock = new EventEmitter();
    sock._conn = conn;
    sock._closed = false;
    sock._startRead = function () {
        aio.spawn(() => {
            while (!sock._closed && sock._conn) {
                const d = sock._conn.recv(65536);
                if (!d || d.length === 0) break;
                sock.emit("data", Buffer.from(d));
            }
            if (!sock._closed) {
                sock._closed = true;
                sock.emit("end");
                sock.emit("close");
            }
        });
    };
    sock.write = function (data, cb) {
        if (sock._closed || !sock._conn) return false;
        const raw = toRawStr(data);
        aio.spawn(() => {
            try { sock._conn.send(raw); if (cb) cb(null); } catch (e) { if (cb) cb(e); else sock.emit("error", e); }
        });
        return true;
    };
    sock.end = function (data) {
        if (data !== undefined && data !== null) sock.write(data);
        aio.spawn(() => { aio.sleep(1); sock.destroy(); });
    };
    sock.destroy = function () {
        if (sock._closed) return;
        sock._closed = true;
        if (sock._conn) { try { sock._conn.close(); } catch (_) {} sock._conn = null; }
        sock.emit("close");
    };
    return sock;
}

export function asyncConnect(port, host = "127.0.0.1", cb) {
    if (typeof port === "object" && port !== null) {
        cb = host; host = port.host || "127.0.0.1"; port = port.port;
    } else if (typeof host === "function") {
        cb = host; host = "127.0.0.1";
    }
    const sock = wrapAioSocket(null);
    if (typeof cb === "function") sock.once("connect", cb);
    aio.spawn(() => {
        try {
            const c = aio.connect(host, port);
            if (!c) throw new Error("asyncConnect failed to " + host + ":" + port);
            sock._conn = c;
            sock.emit("connect");
            sock._startRead();
        } catch (e) {
            sock.emit("error", e);
        }
    });
    return sock;
}

export default { createAsyncServer, fetchStream, createAsyncTcpServer, asyncConnect };
