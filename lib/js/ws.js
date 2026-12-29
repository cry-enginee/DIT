// DIT pure-JS Concurrent WebSocket Server (RFC 6455) backed by L1 vm_aio Proactor
import { EventEmitter } from "events";

const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

function encodeWsFrame(opcode, payloadStr) {
    const len = payloadStr.length;
    let hdr;
    if (len < 126) {
        hdr = Buffer.from([0x80 | (opcode & 0x0f), len]);
    } else if (len < 65536) {
        hdr = Buffer.from([0x80 | (opcode & 0x0f), 126, (len >> 8) & 0xff, len & 0xff]);
    } else {
        hdr = Buffer.from([
            0x80 | (opcode & 0x0f), 127,
            0, 0, 0, 0,
            (len >>> 24) & 0xff, (len >>> 16) & 0xff, (len >>> 8) & 0xff, len & 0xff
        ]);
    }
    return hdr.toString("latin1") + payloadStr;
}

function readExact(conn, state, n) {
    while (state.buf.length < n) {
        const chunk = conn.recv(Math.max(4096, n - state.buf.length));
        if (!chunk || chunk.length === 0) return null;
        state.buf += chunk;
    }
    const out = state.buf.slice(0, n);
    state.buf = state.buf.slice(n);
    return out;
}

export class WebSocketServer extends EventEmitter {
    constructor(opts = {}, cb) {
        super();
        this._aioSrv = null;
        this._closed = false;
        this._port = opts.port || 0;
        this._host = opts.host || "127.0.0.1";
        this.clients = new Set();
        if (opts.port !== undefined) this._start(cb);
    }
    _start(cb) {
        if (typeof cb === "function") this.once("listening", cb);
        this._aioSrv = aio.listen(this._host, this._port);
        this._port = this._aioSrv.port();
        queueMicrotask(() => this.emit("listening"));
        const self = this;
        aio.spawn(() => {
            while (!self._closed && self._aioSrv) {
                const conn = self._aioSrv.accept();
                if (!conn) break;
                aio.spawn(() => self._handleConn(conn));
            }
        });
    }
    _handleConn(conn) {
        try {
            let buf = "";
            while (buf.indexOf("\r\n\r\n") < 0 && buf.length < 16384) {
                const c = conn.recv(4096);
                if (!c || c.length === 0) { conn.close(); return; }
                buf += c;
            }
            const sep = buf.indexOf("\r\n\r\n");
            if (sep < 0) { conn.close(); return; }
            const parsed = aio.parseHttpRequest(buf.slice(0, sep + 4));
            const hdrs = (parsed && parsed.headers) ? parsed.headers : {};
            const key = hdrs["sec-websocket-key"] || hdrs["Sec-WebSocket-Key"];
            if (!key) { conn.close(); return; }
            const accept = Buffer.from(crypto.hash("sha1", key.trim() + WS_GUID), "hex").toString("base64");
            conn.send(
                "HTTP/1.1 101 Switching Protocols\r\n" +
                "Upgrade: websocket\r\n" +
                "Connection: Upgrade\r\n" +
                "Sec-WebSocket-Accept: " + accept + "\r\n\r\n"
            );

            const ws = new EventEmitter();
            ws.readyState = 1;
            ws.send = (data) => {
                if (ws.readyState !== 1) return;
                const isBin = Buffer.isBuffer(data) || data instanceof Uint8Array;
                const raw = isBin ? Buffer.from(data).toString("latin1") : String(data);
                aio.spawn(() => { try { conn.send(encodeWsFrame(isBin ? 2 : 1, raw)); } catch (_) {} });
            };
            ws.close = () => {
                if (ws.readyState >= 2) return;
                ws.readyState = 3;
                try { conn.send(encodeWsFrame(8, "")); } catch (_) {}
                try { conn.close(); } catch (_) {}
                this.clients.delete(ws);
                ws.emit("close");
            };

            this.clients.add(ws);
            this.emit("connection", ws, { url: (parsed && parsed.path) || "/", headers: hdrs });

            const state = { buf: buf.slice(sep + 4) };
            while (ws.readyState === 1) {
                const h2 = readExact(conn, state, 2);
                if (!h2) break;
                const b0 = h2.charCodeAt(0) & 0xff;
                const b1 = h2.charCodeAt(1) & 0xff;
                const opcode = b0 & 0x0f;
                const masked = (b1 & 0x80) !== 0;
                let plen = b1 & 0x7f;
                if (plen === 126) {
                    const ext = readExact(conn, state, 2);
                    if (!ext) break;
                    plen = ((ext.charCodeAt(0) & 0xff) << 8) | (ext.charCodeAt(1) & 0xff);
                } else if (plen === 127) {
                    const ext = readExact(conn, state, 8);
                    if (!ext) break;
                    plen = ((ext.charCodeAt(4) & 0xff) * 16777216) +
                           (((ext.charCodeAt(5) & 0xff) << 16) | ((ext.charCodeAt(6) & 0xff) << 8) | (ext.charCodeAt(7) & 0xff));
                }
                let mask = null;
                if (masked) {
                    mask = readExact(conn, state, 4);
                    if (!mask) break;
                }
                const payload = plen > 0 ? readExact(conn, state, plen) : "";
                if (payload === null) break;
                const pb = Buffer.from(payload);
                if (mask) {
                    const m = [mask.charCodeAt(0) & 0xff, mask.charCodeAt(1) & 0xff, mask.charCodeAt(2) & 0xff, mask.charCodeAt(3) & 0xff];
                    for (let i = 0; i < pb.length; i++) pb[i] = pb[i] ^ m[i & 3];
                }
                if (opcode === 8) break;
                if (opcode === 9) {
                    conn.send(encodeWsFrame(10, pb.toString("latin1")));
                    continue;
                }
                if (opcode === 1) ws.emit("message", pb.toString("utf8"), false);
                else if (opcode === 2) ws.emit("message", pb, true);
            }
            ws.close();
        } catch (_) {
            try { conn.close(); } catch (__) {}
        }
    }
    address() { return { address: this._host, port: this._port, family: "IPv4" }; }
    close(cb) {
        this._closed = true;
        for (const ws of this.clients) ws.close();
        if (this._aioSrv) { try { this._aioSrv.close(); } catch (_) {} this._aioSrv = null; }
        if (typeof cb === "function") queueMicrotask(cb);
        this.emit("close");
    }
}

function encodeWsClientFrame(opcode, payloadStr) {
    const len = payloadStr.length;
    const mask = crypto.randomBytes(4);
    let hdr;
    if (len < 126) {
        hdr = Buffer.from([0x80 | (opcode & 0x0f), 0x80 | len, mask[0], mask[1], mask[2], mask[3]]);
    } else if (len < 65536) {
        hdr = Buffer.from([0x80 | (opcode & 0x0f), 0x80 | 126, (len >> 8) & 0xff, len & 0xff, mask[0], mask[1], mask[2], mask[3]]);
    } else {
        hdr = Buffer.from([
            0x80 | (opcode & 0x0f), 0x80 | 127,
            0, 0, 0, 0,
            (len >>> 24) & 0xff, (len >>> 16) & 0xff, (len >>> 8) & 0xff, len & 0xff,
            mask[0], mask[1], mask[2], mask[3]
        ]);
    }
    const pb = Buffer.from(payloadStr);
    for (let i = 0; i < pb.length; i++) pb[i] = pb[i] ^ mask[i & 3];
    return hdr.toString("latin1") + pb.toString("latin1");
}

// Non-blocking Proactor WebSocket Client (compatible with npm `ws` event API)
export class AsyncWebSocket extends EventEmitter {
    constructor(url, opts = {}) {
        super();
        this.url = url;
        this.readyState = 0;
        this._conn = null;
        this._connect(url, opts);
    }
    _connect(rawUrl, opts) {
        const self = this;
        const u = new URL(rawUrl);
        const isWss = u.protocol === "wss:";
        const port = u.port ? parseInt(u.port, 10) : (isWss ? 443 : 80);
        const path = (u.pathname || "/") + (u.search || "");
        aio.spawn(() => {
            try {
                const conn = aio.connect(u.hostname, port);
                if (!conn) throw new Error("WebSocket connect failed: " + rawUrl);
                if (isWss) {
                    if (!conn.startTls({ serverName: u.hostname, insecure: !!opts.insecure })) {
                        conn.close();
                        throw new Error("WebSocket TLS handshake failed");
                    }
                }
                const key = crypto.randomBytes(16).toString("base64");
                const req =
                    "GET " + path + " HTTP/1.1\r\n" +
                    "Host: " + u.hostname + ":" + port + "\r\n" +
                    "Upgrade: websocket\r\nConnection: Upgrade\r\n" +
                    "Sec-WebSocket-Key: " + key + "\r\nSec-WebSocket-Version: 13\r\n\r\n";
                conn.send(req);
                let buf = "";
                while (buf.indexOf("\r\n\r\n") < 0 && buf.length < 16384) {
                    const c = conn.recv(4096);
                    if (!c || c.length === 0) break;
                    buf += c;
                }
                const sep = buf.indexOf("\r\n\r\n");
                if (sep < 0 || buf.indexOf(" 101 ") < 0) {
                    conn.close();
                    throw new Error("WebSocket upgrade rejected");
                }
                self._conn = conn;
                self.readyState = 1;
                self.emit("open");

                const state = { buf: buf.slice(sep + 4) };
                while (self.readyState === 1) {
                    const h2 = readExact(conn, state, 2);
                    if (!h2) break;
                    const opcode = h2.charCodeAt(0) & 0x0f;
                    const b1 = h2.charCodeAt(1) & 0xff;
                    const masked = (b1 & 0x80) !== 0;
                    let plen = b1 & 0x7f;
                    if (plen === 126) {
                        const ext = readExact(conn, state, 2);
                        if (!ext) break;
                        plen = ((ext.charCodeAt(0) & 0xff) << 8) | (ext.charCodeAt(1) & 0xff);
                    } else if (plen === 127) {
                        const ext = readExact(conn, state, 8);
                        if (!ext) break;
                        plen = ((ext.charCodeAt(4) & 0xff) * 16777216) +
                               (((ext.charCodeAt(5) & 0xff) << 16) | ((ext.charCodeAt(6) & 0xff) << 8) | (ext.charCodeAt(7) & 0xff));
                    }
                    let mask = null;
                    if (masked) { mask = readExact(conn, state, 4); if (!mask) break; }
                    const payload = plen > 0 ? readExact(conn, state, plen) : "";
                    if (payload === null) break;
                    const pb = Buffer.from(payload);
                    if (mask) {
                        const m = [mask.charCodeAt(0) & 0xff, mask.charCodeAt(1) & 0xff, mask.charCodeAt(2) & 0xff, mask.charCodeAt(3) & 0xff];
                        for (let i = 0; i < pb.length; i++) pb[i] = pb[i] ^ m[i & 3];
                    }
                    if (opcode === 8) break;
                    if (opcode === 9) { conn.send(encodeWsClientFrame(10, pb.toString("latin1"))); continue; }
                    if (opcode === 1) self.emit("message", pb.toString("utf8"), false);
                    else if (opcode === 2) self.emit("message", pb, true);
                }
                self.close();
            } catch (e) {
                self.emit("error", e);
                self.close();
            }
        });
    }
    send(data) {
        if (this.readyState !== 1 || !this._conn) return;
        const isBin = Buffer.isBuffer(data) || data instanceof Uint8Array;
        const raw = isBin ? Buffer.from(data).toString("latin1") : String(data);
        const self = this;
        aio.spawn(() => { try { self._conn.send(encodeWsClientFrame(isBin ? 2 : 1, raw)); } catch (_) {} });
    }
    close() {
        if (this.readyState >= 2) return;
        this.readyState = 3;
        if (this._conn) {
            try { this._conn.send(encodeWsClientFrame(8, "")); } catch (_) {}
            try { this._conn.close(); } catch (_) {}
            this._conn = null;
        }
        this.emit("close");
    }
}

export { AsyncWebSocket as WebSocket };
export default { WebSocket: AsyncWebSocket, AsyncWebSocket, WebSocketServer };
