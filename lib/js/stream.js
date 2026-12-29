// DIT pure-JS Node Stream & WHATWG Streams (Readable, Writable, Duplex, Transform, PassThrough, ReadableStream)
import { EventEmitter } from "events";

export class Readable extends EventEmitter {
    constructor(opts = {}) {
        super();
        this._buf = [];
        this._ended = false;
        this._endEmitted = false;
        this._flowing = false;
        this._destroyed = false;
        this._reading = false;
        this._encoding = opts.encoding || null;
        this.highWaterMark = opts.highWaterMark || 16384;
        this.objectMode = !!opts.objectMode;
        if (typeof opts.read === "function") this._read = opts.read;
    }
    _read() {}
    setEncoding(enc) { this._encoding = enc; return this; }
    push(chunk) {
        if (this._destroyed) return false;
        if (chunk === null || chunk === undefined) {
            this._ended = true;
            this._drain();
            return false;
        }
        if (this._encoding && typeof chunk !== "string" && Buffer.isBuffer(chunk)) {
            chunk = chunk.toString(this._encoding);
        }
        if (this._flowing) {
            this.emit("data", chunk);
        } else {
            this._buf.push(chunk);
            this.emit("readable");
        }
        return this._buf.length < this.highWaterMark;
    }
    read() {
        if (this._buf.length === 0 && !this._ended && !this._reading) {
            this._reading = true;
            try { this._read(this.highWaterMark); } finally { this._reading = false; }
        }
        if (this._buf.length === 0) {
            if (this._ended && !this._endEmitted) {
                this._endEmitted = true;
                this.emit("end");
            }
            return null;
        }
        const item = this._buf.shift();
        if (this._buf.length === 0 && this._ended && !this._endEmitted) {
            this._endEmitted = true;
            queueMicrotask(() => this.emit("end"));
        }
        return item;
    }
    _drain() {
        if (!this._flowing) return;
        while (this._flowing && this._buf.length > 0) {
            this.emit("data", this._buf.shift());
        }
        if (!this._ended && !this._reading) {
            this._reading = true;
            try { this._read(this.highWaterMark); } finally { this._reading = false; }
        }
        if (this._ended && this._buf.length === 0 && !this._endEmitted) {
            this._endEmitted = true;
            this.emit("end");
            this.emit("close");
        }
    }
    on(ev, fn) {
        super.on(ev, fn);
        if (ev === "data") {
            this._flowing = true;
            queueMicrotask(() => this._drain());
        }
        return this;
    }
    pause() { this._flowing = false; return this; }
    resume() { this._flowing = true; this._drain(); return this; }
    pipe(dest, opts = {}) {
        const end = opts.end !== false;
        this.on("data", (chunk) => {
            if (dest.write(chunk) === false) this.pause();
        });
        dest.on("drain", () => this.resume());
        if (end) this.on("end", () => dest.end());
        this.on("error", (err) => dest.emit("error", err));
        return dest;
    }
    destroy(err) {
        if (this._destroyed) return this;
        this._destroyed = true;
        this._ended = true;
        this._buf.length = 0;
        if (err) this.emit("error", err);
        this.emit("close");
        return this;
    }
    static from(iterable, opts = {}) {
        const items = Array.isArray(iterable) ? iterable.slice() : [iterable];
        let idx = 0;
        return new Readable({
            ...opts,
            objectMode: opts.objectMode !== undefined ? opts.objectMode : true,
            read() {
                while (idx < items.length) {
                    if (!this.push(items[idx++])) return;
                }
                this.push(null);
            }
        });
    }
}

export class Writable extends EventEmitter {
    constructor(opts = {}) {
        super();
        this.writableEnded = false;
        this.writableFinished = false;
        this._destroyed = false;
        this.highWaterMark = opts.highWaterMark || 16384;
        if (typeof opts.write === "function") this._write = opts.write;
        if (typeof opts.final === "function") this._final = opts.final;
    }
    _write(chunk, enc, cb) { cb(); }
    _final(cb) { cb(); }
    write(chunk, enc, cb) {
        if (typeof enc === "function") { cb = enc; enc = "utf8"; }
        if (this.writableEnded) {
            const err = new Error("write after end");
            if (cb) cb(err); else this.emit("error", err);
            return false;
        }
        let done = false;
        this._write(chunk, enc || "utf8", (err) => {
            if (done) return;
            done = true;
            if (err) {
                if (cb) cb(err);
                this.emit("error", err);
            } else {
                if (cb) cb(null);
            }
        });
        return true;
    }
    end(chunk, enc, cb) {
        if (typeof chunk === "function") { cb = chunk; chunk = undefined; }
        else if (typeof enc === "function") { cb = enc; enc = "utf8"; }
        if (chunk !== undefined && chunk !== null) this.write(chunk, enc);
        this.writableEnded = true;
        this._final((err) => {
            if (err) {
                if (cb) cb(err);
                this.emit("error", err);
                return;
            }
            this.writableFinished = true;
            if (cb) cb();
            this.emit("finish");
            this.emit("close");
        });
        return this;
    }
    destroy(err) {
        if (this._destroyed) return this;
        this._destroyed = true;
        this.writableEnded = true;
        if (err) this.emit("error", err);
        this.emit("close");
        return this;
    }
}

export class Duplex extends Readable {
    constructor(opts = {}) {
        super(opts);
        this.writableEnded = false;
        this.writableFinished = false;
        if (typeof opts.write === "function") this._write = opts.write;
        if (typeof opts.final === "function") this._final = opts.final;
    }
    _write(chunk, enc, cb) { cb(); }
    _final(cb) { cb(); }
    write(chunk, enc, cb) { return Writable.prototype.write.call(this, chunk, enc, cb); }
    end(chunk, enc, cb) { return Writable.prototype.end.call(this, chunk, enc, cb); }
}

export class Transform extends Duplex {
    constructor(opts = {}) {
        super(opts);
        if (typeof opts.transform === "function") this._transform = opts.transform;
        if (typeof opts.flush === "function") this._flush = opts.flush;
    }
    _transform(chunk, enc, cb) { this.push(chunk); cb(); }
    _flush(cb) { cb(); }
    _write(chunk, enc, cb) {
        this._transform(chunk, enc, (err, data) => {
            if (data !== undefined && data !== null) this.push(data);
            cb(err);
        });
    }
    _final(cb) {
        this._flush((err, data) => {
            if (data !== undefined && data !== null) this.push(data);
            this.push(null);
            cb(err);
        });
    }
}

export class PassThrough extends Transform {}

export function pipeline(...args) {
    let cb = null;
    if (typeof args[args.length - 1] === "function") cb = args.pop();
    const streams = Array.isArray(args[0]) ? args[0] : args;
    const run = (resolve, reject) => {
        let done = false;
        const fail = (err) => {
            if (done) return;
            done = true;
            for (const s of streams) { if (s && typeof s.destroy === "function") s.destroy(); }
            if (cb) cb(err); else reject(err);
        };
        for (let i = 0; i < streams.length; i++) {
            streams[i].on("error", fail);
            if (i + 1 < streams.length) streams[i].pipe(streams[i + 1]);
        }
        const last = streams[streams.length - 1];
        const finish = () => {
            if (done) return;
            done = true;
            if (cb) cb(null); else resolve();
        };
        last.on("finish", finish);
        last.on("end", finish);
    };
    if (cb) { run(() => {}, () => {}); return streams[streams.length - 1]; }
    return new Promise(run);
}

export function finished(stream, cb) {
    const p = new Promise((resolve, reject) => {
        let settled = false;
        const ok = () => { if (!settled) { settled = true; resolve(); } };
        const bad = (err) => { if (!settled) { settled = true; reject(err); } };
        stream.on("end", ok);
        stream.on("finish", ok);
        stream.on("close", ok);
        stream.on("error", bad);
    });
    if (typeof cb === "function") {
        p.then(() => cb(null), (e) => cb(e));
        return () => {};
    }
    return p;
}

// WHATWG ReadableStream / WritableStream / TransformStream
export class ReadableStream {
    constructor(source = {}) {
        this._source = source;
        this._queue = [];
        this._waiters = [];
        this._closed = false;
        this._errored = false;
        this._err = null;
        this.locked = false;
        const controller = {
            enqueue: (chunk) => {
                if (this._closed || this._errored) return;
                if (this._waiters.length > 0) {
                    const w = this._waiters.shift();
                    w.resolve({ value: chunk, done: false });
                } else {
                    this._queue.push(chunk);
                }
            },
            close: () => {
                if (this._closed) return;
                this._closed = true;
                while (this._waiters.length > 0) {
                    this._waiters.shift().resolve({ value: undefined, done: true });
                }
            },
            error: (err) => {
                this._errored = true;
                this._err = err;
                while (this._waiters.length > 0) {
                    this._waiters.shift().reject(err);
                }
            }
        };
        this._controller = controller;
        if (typeof source.start === "function") {
            try { source.start(controller); } catch (e) { controller.error(e); }
        }
    }
    getReader() {
        if (this.locked) throw new TypeError("ReadableStream is locked");
        this.locked = true;
        const st = this;
        return {
            read() {
                if (st._queue.length > 0) {
                    return Promise.resolve({ value: st._queue.shift(), done: false });
                }
                if (st._errored) return Promise.reject(st._err);
                if (st._closed) return Promise.resolve({ value: undefined, done: true });
                if (typeof st._source.pull === "function") {
                    try { st._source.pull(st._controller); } catch (e) { st._controller.error(e); }
                    if (st._queue.length > 0) return Promise.resolve({ value: st._queue.shift(), done: false });
                    if (st._errored) return Promise.reject(st._err);
                    if (st._closed) return Promise.resolve({ value: undefined, done: true });
                }
                return new Promise((resolve, reject) => {
                    st._waiters.push({ resolve, reject });
                });
            },
            cancel(reason) {
                st._closed = true;
                if (typeof st._source.cancel === "function") st._source.cancel(reason);
                return Promise.resolve();
            },
            releaseLock() { st.locked = false; }
        };
    }
    pipeThrough(transform) {
        const reader = this.getReader();
        const writer = transform.writable.getWriter();
        const pump = async () => {
            while (true) {
                const { value, done } = await reader.read();
                if (done) { await writer.close(); break; }
                await writer.write(value);
            }
        };
        pump().catch(() => {});
        return transform.readable;
    }
    async pipeTo(dest) {
        const reader = this.getReader();
        const writer = dest.getWriter();
        while (true) {
            const { value, done } = await reader.read();
            if (done) { await writer.close(); break; }
            await writer.write(value);
        }
    }
    cancel(reason) {
        this._closed = true;
        if (typeof this._source.cancel === "function") this._source.cancel(reason);
        return Promise.resolve();
    }
}

export class WritableStream {
    constructor(sink = {}) {
        this._sink = sink;
        this.locked = false;
        if (typeof sink.start === "function") sink.start({});
    }
    getWriter() {
        if (this.locked) throw new TypeError("WritableStream is locked");
        this.locked = true;
        const st = this;
        return {
            async write(chunk) {
                if (typeof st._sink.write === "function") return await st._sink.write(chunk);
            },
            async close() {
                if (typeof st._sink.close === "function") return await st._sink.close();
            },
            async abort(reason) {
                if (typeof st._sink.abort === "function") return await st._sink.abort(reason);
            },
            releaseLock() { st.locked = false; }
        };
    }
}

export class TransformStream {
    constructor(transformer = {}) {
        let rCtrl = null;
        this.readable = new ReadableStream({
            start(c) { rCtrl = c; }
        });
        this.writable = new WritableStream({
            async write(chunk) {
                if (typeof transformer.transform === "function") {
                    await transformer.transform(chunk, rCtrl);
                } else {
                    rCtrl.enqueue(chunk);
                }
            },
            async close() {
                if (typeof transformer.flush === "function") await transformer.flush(rCtrl);
                rCtrl.close();
            }
        });
    }
}

export const promises = { pipeline, finished };
export default {
    Readable, Writable, Duplex, Transform, PassThrough, pipeline, finished,
    ReadableStream, WritableStream, TransformStream, promises
};
