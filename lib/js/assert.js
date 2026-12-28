// DIT Standard Library: assert (Node-compatible assertions)

export class AssertionError extends Error {
    constructor(message, actual, expected) {
        const msg = message || "Assertion failed";
        super(msg);
        this.name = "AssertionError";
        this.message = msg;
        this.actual = actual;
        this.expected = expected;
    }
}

function deepEq(a, b) {
    if (a === b) return true;
    if (a !== a && b !== b) return true; // NaN === NaN
    if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return false;
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    if (Array.isArray(a)) {
        if (a.length !== b.length) return false;
        for (let i = 0; i < a.length; i++) {
            if (!deepEq(a[i], b[i])) return false;
        }
        return true;
    }
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    for (let i = 0; i < ka.length; i++) {
        const k = ka[i];
        if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
        if (!deepEq(a[k], b[k])) return false;
    }
    return true;
}

export function ok(value, message) {
    if (!value) throw new AssertionError(message || "Expected truthy value", value, true);
}

export function strictEqual(actual, expected, message) {
    if (actual !== expected && !(actual !== actual && expected !== expected)) {
        throw new AssertionError(
            message || ("Expected " + String(actual) + " === " + String(expected)),
            actual, expected
        );
    }
}

export function notStrictEqual(actual, expected, message) {
    if (actual === expected) {
        throw new AssertionError(
            message || ("Expected " + String(actual) + " !== " + String(expected)),
            actual, expected
        );
    }
}

export function deepStrictEqual(actual, expected, message) {
    if (!deepEq(actual, expected)) {
        throw new AssertionError(
            message || ("Expected deepStrictEqual: " + JSON.stringify(actual) + " vs " + JSON.stringify(expected)),
            actual, expected
        );
    }
}

export function throws(fn, pattern, message) {
    let threw = false;
    let err = null;
    try {
        fn();
    } catch (e) {
        threw = true;
        err = e;
    }
    if (!threw) throw new AssertionError(message || "Missing expected exception");
    if (pattern) {
        const text = (err && err.message) ? String(err.message) : String(err);
        if (typeof pattern === "string" && !text.includes(pattern)) {
            throw new AssertionError(message || ("Error message mismatch: " + text), text, pattern);
        }
        if (pattern instanceof RegExp && !pattern.test(text)) {
            throw new AssertionError(message || ("Error message did not match regex: " + text), text, pattern);
        }
    }
}

export function match(str, regex, message) {
    if (!regex.test(String(str))) {
        throw new AssertionError(message || ("String did not match pattern"), str, regex);
    }
}

export function fail(message) {
    throw new AssertionError(message || "Failed");
}

function assert(value, message) {
    ok(value, message);
}
assert.ok = ok;
assert.strictEqual = strictEqual;
assert.notStrictEqual = notStrictEqual;
assert.deepStrictEqual = deepStrictEqual;
assert.throws = throws;
assert.match = match;
assert.fail = fail;
assert.AssertionError = AssertionError;

export default assert;
