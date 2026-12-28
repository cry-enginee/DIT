// DIT Standard Library: events (Node-compatible EventEmitter)

export class EventEmitter {
    constructor() {
        this._events = {};
    }

    on(event, fn) {
        if (typeof fn !== "function") throw new TypeError("Listener must be a function");
        if (!this._events[event]) this._events[event] = [];
        this._events[event].push({ fn, once: false });
        return this;
    }

    addListener(event, fn) {
        return this.on(event, fn);
    }

    once(event, fn) {
        if (typeof fn !== "function") throw new TypeError("Listener must be a function");
        if (!this._events[event]) this._events[event] = [];
        this._events[event].push({ fn, once: true });
        return this;
    }

    off(event, fn) {
        const list = this._events[event];
        if (!list) return this;
        const next = [];
        let removed = false;
        for (let i = 0; i < list.length; i++) {
            if (!removed && list[i].fn === fn) { removed = true; continue; }
            next.push(list[i]);
        }
        if (next.length === 0) delete this._events[event];
        else this._events[event] = next;
        return this;
    }

    removeListener(event, fn) {
        return this.off(event, fn);
    }

    removeAllListeners(event) {
        if (event === undefined) this._events = {};
        else delete this._events[event];
        return this;
    }

    emit(event, ...args) {
        const list = this._events[event];
        if (!list || list.length === 0) return false;
        const snap = list.slice();
        const kept = [];
        for (let i = 0; i < list.length; i++) {
            if (!list[i].once) kept.push(list[i]);
        }
        if (kept.length === 0) delete this._events[event];
        else this._events[event] = kept;
        for (let i = 0; i < snap.length; i++) {
            snap[i].fn.apply(this, args);
        }
        return true;
    }

    listeners(event) {
        const list = this._events[event];
        if (!list) return [];
        return list.map(item => item.fn);
    }

    listenerCount(event) {
        const list = this._events[event];
        return list ? list.length : 0;
    }
}

export default { EventEmitter };
