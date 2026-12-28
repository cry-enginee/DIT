// DIT Standard Library: jwt (JSON Web Token HS256/HS384/HS512 over native crypto)

function b64urlEncodeStr(str) {
    return Buffer.from(String(str), "utf8").toString("base64url");
}

function b64urlDecodeStr(b64) {
    return Buffer.from(String(b64), "base64url").toString("utf8");
}

function algoName(alg) {
    if (alg === "HS256") return "sha256";
    if (alg === "HS512") return "sha512";
    throw new Error("Unsupported JWT algorithm: " + alg);
}

export function sign(payload, secret, opts = {}) {
    const alg = opts.algorithm || "HS256";
    const hashAlg = algoName(alg);
    const header = { alg, typ: "JWT" };
    const claims = Object.assign({}, payload);
    const nowSec = Math.floor(Date.now() / 1000);
    if (claims.iat === undefined) claims.iat = nowSec;
    if (opts.expiresIn !== undefined && claims.exp === undefined) {
        claims.exp = nowSec + Number(opts.expiresIn);
    }
    const input = b64urlEncodeStr(JSON.stringify(header)) + "." + b64urlEncodeStr(JSON.stringify(claims));
    const sig = crypto.hmac(hashAlg, secret, input, "base64url");
    return input + "." + sig;
}

export function decode(token) {
    const parts = String(token || "").split(".");
    if (parts.length !== 3) throw new Error("Malformed JWT");
    return {
        header: JSON.parse(b64urlDecodeStr(parts[0])),
        payload: JSON.parse(b64urlDecodeStr(parts[1])),
        signature: parts[2]
    };
}

export function verify(token, secret, opts = {}) {
    const parts = String(token || "").split(".");
    if (parts.length !== 3) throw new Error("Malformed JWT");
    const header = JSON.parse(b64urlDecodeStr(parts[0]));
    const alg = header.alg || "HS256";
    if (opts.algorithm && alg !== opts.algorithm) throw new Error("JWT algorithm mismatch");
    const hashAlg = algoName(alg);
    const expected = crypto.hmac(hashAlg, secret, parts[0] + "." + parts[1], "base64url");
    if (!crypto.constantTimeEqual(expected, parts[2])) throw new Error("Invalid JWT signature");
    const payload = JSON.parse(b64urlDecodeStr(parts[1]));
    const nowSec = Math.floor(Date.now() / 1000);
    if (!opts.ignoreExpiration && payload.exp !== undefined && nowSec > Number(payload.exp)) {
        throw new Error("JWT expired");
    }
    return payload;
}

export default { sign, verify, decode };
