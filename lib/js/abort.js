// DIT pure-JS WHATWG AbortController & AbortSignal
import { EventEmitter } from "events";

export class AbortSignal extends EventEmitter {
    constructor() {
        super();
        this.aborted = false;
        this.reason = undefined;
        this.onabort = null;
    }
    addEventListener(type, fn) { this.on(type, fn); }
    removeEventListener(type, fn) { this.off(type, fn); }
    throwIfAborted() { if (this.aborted) throw this.reason; }
    static abort(reason) {
        const s = new AbortSignal();
        s.aborted = true;
        s.reason = reason !== undefined ? reason : new Error("AbortError");
        return s;
    }
    static timeout(ms) {
        const c = new AbortController();
        setTimeout(() => c.abort(new Error("TimeoutError")), ms);
        return c.signal;
    }
}

export class AbortController {
    constructor() {
        this.signal = new AbortSignal();
    }
    abort(reason) {
        if (this.signal.aborted) return;
        this.signal.aborted = true;
        this.signal.reason = reason !== undefined ? reason : new Error("AbortError");
        if (typeof this.signal.onabort === "function") this.signal.onabort({ type: "abort", target: this.signal });
        this.signal.emit("abort", { type: "abort", target: this.signal });
    }
}

export default { AbortController, AbortSignal };
