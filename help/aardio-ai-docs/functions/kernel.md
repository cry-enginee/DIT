# 函数参考 · DIT 内核函数（跨语言共享与平台原语）

> 返回总索引：[README.md](../README.md) · 完整教程与全量速查：[../../AARDIO-TUTORIAL.md](../../AARDIO-TUTORIAL.md)

以下为 DIT 引擎启动即内置的原生内核模块，**无需 `import` / `require`** 即可在脚本中直接调用。跨语言共享模块在全部 8 套语言（`aardio`、`aardio-jit`、`lua`、`lua54`、`teal`、`starlark`、`js`、`php`）中均一致可用。

## 函数索引

| 模块 / 函数 | 简介 | 平台与语言范围 |
|---|---|---|
| `dit.eval / dit.runFile / dit.langs / dit.dialect` | 同虚拟机跨语言执行代码或脚本文件、查询已注册语言列表、切换/查询 aardio `aau`/`dit` 方言。 | 全平台 · 全 8 语言 |
| `shared` | 同虚拟机跨语言零拷贝共享表（共享数据、表与函数）。 | 全平台 · 全 8 语言 |
| `sync.atomic / sync.buffer / sync.channel / sync.stats` | 跨操作系统线程无锁原子整数、共享内存缓冲与消息通道。 | 全平台 · 全 8 语言 |
| `aio.*` | 原生异步事件循环、纤程调度、TCP/TLS/UDP、异步文件与多核工作池。 | 全平台 · 全 8 语言 |
| `crypto.*` | 跨平台内置密码学原语（摘要、HMAC、AES-CTR/GCM、ChaCha20-Poly1305、X25519、Ed25519、CSPRNG）。 | 全平台 · 全 8 语言 |
| `__rt_zlib.*` | 内置 Deflate/Inflate 压缩与 CRC32/Adler32 校验加速原语。 | 全平台 · 全 8 语言 |
| `bundle.*` | 独立打包程序内嵌零解压内存虚拟文件系统接口。 | 全平台 · 打包运行时 |
| `win32.* / com.* / posix.* / macos.*` | 平台专属系统与原生界面内核模块（跨平台统一提供 `.available()` 探测）。 | 按目标操作系统启用 |

---

## `dit` 与 `shared`（跨语言零拷贝桥接）

在同一虚拟机实例内动态调用其他语言代码并直接共享对象与函数，无序列化开销。

```aardio
var res   = dit.eval(lang, code)
var res   = dit.runFile(lang, filePath)
var langs = dit.langs()
var mode  = dit.dialect([mode])   // "aau" | "dit"；省略查询，置文件首句编译期即生效
shared.key = value
```

**参数与说明**

| 成员 | 入参 | 出参 / 副作用 | 返回值 |
|---|---|---|---|
| `dit.eval(lang, code)` | `lang`[必需, string]: `"aardio"`/`"lua"`/`"lua54"`/`"teal"`/`"starlark"`/`"js"`/`"php"`；`code`[必需, string] | 在当前 VM 执行目标语言代码（共享 `shared`） | 脚本返回值（失败抛异常） |
| `dit.runFile(lang, filePath)` | `lang`[必需, string]；`filePath`[必需, string] | 读取并执行脚本文件 | 脚本返回值（失败抛异常） |
| `dit.langs()` | 无 | 无 | 已注册语言 ID 数组 |
| `dit.dialect([mode])` | `mode`[可选]: `"aau"`/`true` 或 `"dit"`/`"default"`/`false` | 修改当前 VM 的 `aardio_dialect_aau`（置首句同时控制当前文件编译方言） | 当前方言字符串 `"aau"` 或 `"dit"` |
| `shared` | 键值读写 `shared.k = v` | 全 8 语言零拷贝共享表（PHP 用 `dit_shared()`） | 对应存储值 |

```aardio
dit.eval("lua", "shared.mul = function(a, b) return a * b end");
io.print(shared.mul(6, 7)); // 42
```

---

## `sync`（跨线程原子、共享缓冲与通道）

提供真正跨操作系统线程的并发同步原语，常与 `aio.workers(...)` 配合使用。

```aardio
var ctr = sync.atomic(name [, initVal])   // .get() .set(v) .add(d) .sub(d) .cas(exp, val)
var buf = sync.buffer(name [, size])      // .len() .read(off, n) .write(off, s) .readI64(off) .writeI64(off, v) .ptr()
var ch  = sync.channel(name [, cap])      // .send(v) .trySend(v) .recv([ms]) .tryRecv() .len() .close()
var st  = sync.stats()
```

```lua
local ctr = sync.atomic("demo_ctr", 0)
ctr:set(0)
aio.workers(4, "lua", [[
  local c = sync.atomic("demo_ctr")
  for i = 1, 1000 do c:add(1) end
]])
print(ctr:get()) -- 4000
```

---

## `aio`（跨平台 Proactor 异步 IO 与多核 Workers）

统一封装 Windows IOCP、Linux `io_uring`/`epoll` 与 macOS `kqueue`，以同步风格编写高并发异步网络与文件代码。

```aardio
aio.backend()                             // "iocp" | "io_uring" | "epoll" | "kqueue"
aio.tlsBackend()                          // "schannel" | "openssl"
aio.spawn(fn)  |  aio.run()  |  aio.poll([ms])  |  aio.pending()
aio.sleep(ms)
var srv  = aio.listen(host, port [, opts])   // .accept() .port() .localAddr() .close()
var conn = aio.connect(host, port [, opts])  // .send(s) .recv([n]) .sendPack(s) .recvPack() .startTls(host [, opts]) .remoteAddr() .localAddr() .close()
var udp  = aio.udpBind(host, port)           // .sendTo(s, host, port) .recvFrom([n]) .port() .localAddr() .close()
var data = aio.readFile(path)  |  aio.writeFile(path, data)
var res  = aio.workers(n, lang, code [, arg])
var cl   = aio.cluster(n, host, port, lang, code [, backlog]) // .port() .localAddr() .workers() .stop(); worker 内置 WORKER_ID/WORKER_COUNT/WORKER_PORT/WORKER_SRV
var req, bodyOff = aio.parseHttpRequest(buf)
var code, reason, hdrs, bodyOff, cl, chunked, ka = aio.parseHttpResponse(buf)
var rh = aio.buildHttpResponseHead(code, reason, hdrs, contentLen, keepAlive)
var qh = aio.buildHttpRequestHead(method, path, hdrs, defHdrs, hostPort, contentLen, keepAlive, userAgent)
var ch = aio.parseClientHello(buf)           // 解析 TLS ClientHello -> { sni; alpn; version }
var tc = aio.tlsContext([opts])              // 创建可复用 TLS 上下文 { cert; key; ca; alpn; verify }
```

**注意**：在 `aio.spawn(fn)` 启动的异步纤程内调用 `aio.sleep` / `conn.recv` / `srv.accept` 会自动挂起并让出调度权，无需手写回调地狱。

---

## `crypto`（跨平台内置密码学原语）

零外部依赖的内置密码原语集合，`lib/aardio/crypt/*`、`ssh`、`dns` 等高层库均直接构建于此。

```aardio
crypto.randomBytes(n)
crypto.constEq(a, b)
crypto.xorMask(data, mask)
crypto.md5(s [, hex])  |  crypto.sha1(s [, hex])  |  crypto.sha256(s [, hex])  |  crypto.sha512(s [, hex])
crypto.hmac(algo, key, data [, hex])
var out, nextIv = crypto.aesCtr(key, iv16, data)
var ct, tag16   = crypto.aesGcmSeal(key, iv12, aad, plaintext)
var pt          = crypto.aesGcmOpen(key, iv12, aad, ct, tag16)
crypto.chacha20(k32, nonce12, counter, data)  |  crypto.poly1305(k32, data)
crypto.chacha20Poly1305Seal(k32, nonce12, aad, pt)  |  crypto.chacha20Poly1305Open(k32, nonce12, aad, ct, tag16)
var sk, pk = crypto.x25519Keypair([priv32])  |  var shared = crypto.x25519(sk, peerPk)
var sk, pk = crypto.ed25519Keypair([seed32]) |  var sig = crypto.ed25519Sign(sk, msg)  |  crypto.ed25519Verify(pk, msg, sig)
crypto.bcryptPbkdf(pass, salt, rounds, outLen)  |  crypto.modPow(baseBe, expBe, modBe)
```

---

## `__rt_zlib` 与 `bundle`

```aardio
// 内核压缩/校验加速原语（高层推荐 import zlib 使用）
__rt_zlib.crc32(data [, init])  |  __rt_zlib.crc32Int(data [, init])  |  __rt_zlib.adler32(data [, init])
__rt_zlib.deflateRaw(data [, level])  |  __rt_zlib.inflateRaw(data)

// 独立打包程序内嵌 VFS（仅在独立打包运行态非 null）
if(bundle){
    var meta  = bundle.info();          // { name, entry, lang, fileCount, preloadCount, bundleBytes }
    var ok    = bundle.exists("config.json");
    var bytes = bundle.read("config.json");
    var files = bundle.list([prefix]);
    bundle.extract("a.dat", "out.dat");
    var dll   = bundle.loadDll("native.dll");
    bundle.exec("sub.lua", "lua");
}
```

---

## 平台内核模块（`win32` / `com` / `posix` / `macos`）

每个平台模块在所有操作系统上均暴露 `.available()` 用于运行时探测：

- **`win32`**（Windows）：`available()`、`getCurrentProcessId()`、`getCurrentThreadId()`、`getTickCount64()`、`getLastError()`、`setLastError(code)`、`getEnv(k)`、`setEnv(k, v)`、`getModuleFileName()`、`getSystemMetrics(idx)`、`pumpMessages([max])`、`setPrivilege(name, en)`。
- **`com`**（Windows）：详见 [com.md](com.md)，提供完整 COM/ActiveX/事件连接点与类型库接口。
- **`posix`**（Linux / macOS）：`available()`、`getpid()`、`getppid()`、`getuid()`、`getEnv(k)`、`setEnv(k, v)`、`uname()`、`dlopen(path [, flags])`、`dlsym(h, sym)`、`dlclose(h)`、`strerror(code)`。
- **`macos`**（macOS GUI）：`available()`、`setEventCallback(fn)`、`macos.ui.*`、`macos.webview.*`、`macos.dlg.*`、`macos.menu.*`、`macos.clip.*`（高层推荐直接 `import win.ui` 跨平台使用）。
