// DIT pure-JS Node-compatible UDP (dgram) module backed by L1 vm_aio Proactor
import { EventEmitter } from "events";

export class Socket extends EventEmitter {
    constructor(type = "udp4") {
        super();
        this._type = type;
        this._udp = null;
        this._closed = false;
        this._host = "0.0.0.0";
        this._port = 0;
    }
    bind(port = 0, address = "0.0.0.0", cb) {
        if (typeof port === "object" && port !== null) {
            cb = address;
            address = port.address || "0.0.0.0";
            port = port.port || 0;
        } else if (typeof address === "function") {
            cb = address;
            address = "0.0.0.0";
        }
        if (typeof cb === "function") this.once("listening", cb);
        this._host = address;
        this._udp = aio.udpBind(address, port);
        if (!this._udp) {
            this.emit("error", new Error("UDP bind failed on " + address + ":" + port));
            return this;
        }
        this._port = this._udp.port();
        queueMicrotask(() => this.emit("listening"));
        const self = this;
        aio.spawn(() => {
            while (!self._closed && self._udp) {
                const pkt = self._udp.recvFrom(65535);
                if (!pkt) break;
                const data = typeof pkt === "string" ? pkt : (pkt.data || "");
                const rinfo = typeof pkt === "object"
                    ? { address: pkt.ip || pkt.host || "127.0.0.1", port: pkt.port || 0, size: data.length, family: "IPv4" }
                    : { address: "127.0.0.1", port: 0, size: data.length, family: "IPv4" };
                self.emit("message", Buffer.from(data), rinfo);
            }
        });
        return this;
    }
    send(msg, offset, length, port, address, cb) {
        if (typeof offset === "number" && typeof port === "number") {
            // send(msg, offset, length, port, address[, cb])
            if (typeof address === "function") { cb = address; address = "127.0.0.1"; }
            if (Buffer.isBuffer(msg)) msg = msg.subarray(offset, offset + length);
            else msg = String(msg).slice(offset, offset + length);
        } else {
            // send(msg, port[, address][, cb])
            cb = port;
            address = typeof length === "string" ? length : "127.0.0.1";
            if (typeof length === "function") { cb = length; address = "127.0.0.1"; }
            port = offset;
        }
        if (!this._udp) {
            this._udp = aio.udpBind("0.0.0.0", 0);
            this._port = this._udp ? this._udp.port() : 0;
        }
        const raw = typeof msg === "string" ? msg : Buffer.from(msg).toString("latin1");
        const self = this;
        aio.spawn(() => {
            try {
                const n = self._udp.sendTo(address || "127.0.0.1", port, raw);
                if (typeof cb === "function") cb(null, n);
            } catch (e) {
                if (typeof cb === "function") cb(e); else self.emit("error", e);
            }
        });
    }
    address() {
        return { address: this._host, family: this._type === "udp6" ? "IPv6" : "IPv4", port: this._port };
    }
    close(cb) {
        if (this._closed) return;
        this._closed = true;
        if (this._udp) { try { this._udp.close(); } catch (_) {} this._udp = null; }
        if (typeof cb === "function") this.once("close", cb);
        queueMicrotask(() => this.emit("close"));
    }
}

export function createSocket(opts, onMsg) {
    const type = typeof opts === "string" ? opts : (opts && opts.type ? opts.type : "udp4");
    const s = new Socket(type);
    if (typeof onMsg === "function") s.on("message", onMsg);
    return s;
}

export default { Socket, createSocket };
