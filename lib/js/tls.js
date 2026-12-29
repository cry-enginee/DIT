// DIT pure-JS Node-compatible TLS module backed by L1 vm_aio + PAL TLS (Schannel/OpenSSL/SecureTransport)
import { EventEmitter } from "events";

export class TLSSocket extends EventEmitter {
    constructor(conn) {
        super();
        this._conn = conn;
        this._closed = false;
        this.encrypted = true;
        this.authorized = true;
    }
    _startReadLoop() {
        const self = this;
        aio.spawn(() => {
            while (!self._closed && self._conn) {
                const data = self._conn.recv(65536);
                if (!data || data.length === 0) break;
                self.emit("data", Buffer.from(data));
            }
            if (!self._closed) {
                self._closed = true;
                self.emit("end");
                self.emit("close");
            }
        });
    }
    write(data, cb) {
        if (this._closed || !this._conn) return false;
        const raw = typeof data === "string" ? data : Buffer.from(data).toString("latin1");
        const self = this;
        aio.spawn(() => {
            try {
                self._conn.send(raw);
                if (typeof cb === "function") cb(null);
            } catch (e) {
                if (typeof cb === "function") cb(e); else self.emit("error", e);
            }
        });
        return true;
    }
    end(data) {
        if (data !== undefined && data !== null) this.write(data);
        const self = this;
        aio.spawn(() => {
            aio.sleep(1);
            self.destroy();
        });
    }
    destroy() {
        if (this._closed) return;
        this._closed = true;
        if (this._conn) { try { this._conn.close(); } catch (_) {} this._conn = null; }
        this.emit("close");
    }
    alpnProtocol() {
        return this._conn ? this._conn.tlsAlpn() : "";
    }
}

export function connect(opts, cb) {
    if (typeof opts === "number") opts = { port: opts, host: "127.0.0.1" };
    const host = opts.host || opts.servername || "127.0.0.1";
    const port = opts.port || 443;
    const sock = new TLSSocket(null);
    if (typeof cb === "function") sock.once("secureConnect", cb);
    aio.spawn(() => {
        try {
            const conn = aio.connect(host, port);
            if (!conn) throw new Error("TLS connect failed to " + host + ":" + port);
            const tlsOpts = {
                serverName: opts.servername || opts.serverName || host,
                insecure: opts.rejectUnauthorized === false || !!opts.insecure
            };
            if (opts.ca) tlsOpts.caPem = opts.ca;
            if (opts.alpn) tlsOpts.alpn = opts.alpn;
            const ok = conn.startTls(tlsOpts);
            if (!ok) {
                conn.close();
                throw new Error("TLS handshake failed with " + host + ":" + port);
            }
            sock._conn = conn;
            sock.emit("secureConnect");
            sock.emit("connect");
            sock._startReadLoop();
        } catch (e) {
            sock.emit("error", e);
        }
    });
    return sock;
}

export function createServer(opts = {}, onSecureConn) {
    const srv = new EventEmitter();
    if (typeof onSecureConn === "function") srv.on("secureConnection", onSecureConn);
    let aioSrv = null;
    let closed = false;
    let boundPort = 0;
    const tlsCfg = {
        certFile: opts.certFile,
        keyFile: opts.keyFile,
        certPem: opts.cert || opts.certPem,
        keyPem: opts.key || opts.keyPem,
        pfxFile: opts.pfxFile,
        pfxData: opts.pfx || opts.pfxData,
        password: opts.passphrase || opts.password
    };
    srv.listen = function (port = 0, host = "127.0.0.1", cb) {
        if (typeof host === "function") { cb = host; host = "127.0.0.1"; }
        if (typeof cb === "function") srv.once("listening", cb);
        aioSrv = aio.listen(host, port);
        if (!aioSrv) {
            srv.emit("error", new Error("TLS listen failed on " + host + ":" + port));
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
                        if (!conn.acceptTls(tlsCfg)) { conn.close(); return; }
                        const ts = new TLSSocket(conn);
                        srv.emit("secureConnection", ts);
                        ts._startReadLoop();
                    } catch (e) {
                        try { conn.close(); } catch (_) {}
                        srv.emit("tlsClientError", e);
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

export function tlsBackend() { return aio.tlsBackend(); }
export default { TLSSocket, connect, createServer, tlsBackend };
