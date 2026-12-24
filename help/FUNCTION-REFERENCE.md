# DIT 2.0 函数与标准库速查总表（内核函数 + 自研 `lib/` 标准库）

> **使用说明**：
> - **完整语法教程 + 避坑指南 + 原生优先矩阵**：请先查阅 [AARDIO-TUTORIAL.md](AARDIO-TUTORIAL.md)。
> - **第一部分（① 内核函数）**：由 DIT 运行时直接注册到虚拟机全局环境，**无需 `import` / `require`** 即可直接调用。其中跨语言共享模块（`dit`、`shared`、`sync`、`aio`、`crypto`、`__rt_zlib`、`bundle`）在全部 8 套语言中均可直接访问。
> - **第二部分（② 自研 `lib/` 标准库）**：全部来自 DIT 统一标准库目录（`lib/aardio/`、`lib/lua/`、`lib/php/`），运行时自动映射并省略 `<语言>/` 前缀；`win` 与 `win.ui` 按整合挂载后的规范路径与用法列出。

---

## 一、DIT 内核函数总表

### 1.1 跨语言共享内核模块（全 8 套语言通用，无需导入）

| 模块 / 函数 | 调用原型 | 返回值 / 行为说明 | 典型用法 |
|---|---|---|---|
| **`dit.eval`** | `dit.eval(lang, code)` | 在当前同一 VM 内用指定语言（`lua`/`lua54`/`aardio`/`aardio-jit`/`teal`/`starlark`/`js`/`php`）编译并执行代码，返回脚本返回值 | `var r = dit.eval("lua", "return 1 + 2")` |
| **`dit.runFile`** | `dit.runFile(lang, path)` | 在当前同一 VM 内加载并执行指定语言脚本文件（支持同 VM 零拷贝共享 `shared`） | `dit.runFile("lua", "helper.lua")` |
| **`dit.langs`** | `dit.langs()` | 返回当前运行时已注册语言名称数组 | `var ls = dit.langs()` |
| **`dit.dialect`** | `dit.dialect([mode])` | 查询（无参）或切换当前 VM 的 aardio 方言（`"aau"` 官方伪三元+闭包 try/catch，`"dit"` 默认标准语义）；置于文件首句时编译期即对本文件生效 | `dit.dialect("aau")` |
| **`shared`** | `shared.<key>` / `shared[key]` | 同 VM 内所有语言共享的零拷贝公共表，可直接存放标量、表、数组与跨语言函数（PHP 中用 `dit_shared()` 获取） | `shared.cfg = { port = 8080 }` |
| **`sync.atomic`** | `sync.atomic(name [, init])` | 打开或创建命名 64 位无锁原子整数对象；支持 `.get()` / `.set(v)` / `.add(d)` / `.sub(d)` / `.cas(expected, desired)` | `var c = sync.atomic("hits", 0); c.add(1)` |
| **`sync.buffer`** | `sync.buffer(name [, size])` | 打开或创建跨线程命名共享字节缓冲区；支持 `.len()` / `.read(off, n)` / `.write(off, data)` / `.readI64(off)` / `.writeI64(off, v)` / `.ptr()` | `var b = sync.buffer("shm1", 4096); b.write(0, "hi")` |
| **`sync.channel`** | `sync.channel(name [, cap])` | 打开或创建跨线程有界消息通道；支持 `.send(v)` / `.trySend(v)` / `.recv([timeoutMs])` / `.tryRecv()` / `.len()` / `.close()` | `var ch = sync.channel("jobs", 64); ch.send("ok")` |
| **`sync.stats`** | `sync.stats()` | 返回进程级共享池缓存统计表（`blob_hits`/`blob_misses`/`blob_bytes_saved`/`code_hits`/`code_misses`） | `var st = sync.stats()` |
| **`aio.backend`** | `aio.backend()` | 返回当前平台异步 IO 后端名称（Windows: `"iocp"`，Linux: `"io_uring"` / `"epoll"`，macOS: `"kqueue"`） | `io.print(aio.backend())` |
| **`aio.tlsBackend`** | `aio.tlsBackend()` | 返回当前 TLS 后端名称（如 `"schannel"` / `"openssl"`） | `io.print(aio.tlsBackend())` |
| **`aio.spawn`** | `aio.spawn(fn)` | 在当前事件循环中启动一个异步纤程任务 | `aio.spawn(function(){ aio.sleep(50) })` |
| **`aio.run` / `poll` / `pending`** | `aio.run()` / `aio.poll([ms])` / `aio.pending()` | 运行事件循环直至全部任务完成 / 单轮轮询 / 查询挂起 IO 数量 | `aio.run()` |
| **`aio.sleep`** | `aio.sleep(ms)` | 非阻塞异步休眠指定毫秒数（让出当前纤程） | `aio.sleep(100)` |
| **`aio.listen`** | `aio.listen(host, port [, opts])` | 创建异步 TCP 监听对象；支持 `.accept()` / `.port()` / `.localAddr()` / `.close()` | `var srv = aio.listen("127.0.0.1", 0); var c = srv.accept()` |
| **`aio.connect`** | `aio.connect(host, port [, opts])` | 建立异步 TCP 连接；连接对象支持 `.send(data)` / `.recv([maxBytes])` / `.sendPack(data)` / `.recvPack()` / `.startTls(host [, opts])` / `.remoteAddr()` / `.localAddr()` / `.close()` | `var c = aio.connect("example.com", 443); c.startTls("example.com")` |
| **`aio.udpBind`** | `aio.udpBind(host, port)` | 绑定异步 UDP 套接字；支持 `.sendTo(data, host, port)` / `.recvFrom([maxBytes])` / `.port()` / `.localAddr()` / `.close()` | `var u = aio.udpBind("0.0.0.0", 0); u.sendTo("hi", "127.0.0.1", 9000)` |
| **`aio.readFile` / `writeFile`** | `aio.readFile(path)` / `aio.writeFile(path, data)` | 异步读取/写入整个文件内容 | `var s = aio.readFile("a.txt")` |
| **`aio.workers`** | `aio.workers(n, lang, code [, arg])` | 拉起 `n` 个操作系统原生线程并行执行同语言脚本（各线程注入 `WORKER_ID`），配合 `sync.*` 实现真多核并行，返回各线程结果数组 | `aio.workers(4, "lua", "return WORKER_ID")` |
| **`aio.cluster`** | `aio.cluster(n, host, port, lang, code [, backlog])` | 启动跨平台多 Proactor TCP 集群：单端口轮询分发新连接至 `n` 个独立 OS Worker 线程（各线程独享独立 VM 与 IOCP/epoll/kqueue，注入 `WORKER_ID`/`WORKER_COUNT`/`WORKER_PORT`/`WORKER_SRV`）；返回集群句柄支持 `.port()`/`.localAddr()`/`.workers()`/`.stop()` | `var cl = aio.cluster(6, "0.0.0.0", 8080, "aardio", workerCode)` |
| **`aio.parseHttpRequest / Response`** | `aio.parseHttpRequest(buf)` / `aio.parseHttpResponse(buf)` | 原生 C 单遍 HTTP/1.1 请求头/响应头快速解析（零正则、小写键、提取 `contentLength`/`keepAlive`/`isUpgrade`/`isChunked` 与 1-based `bodyOffset`） | `var req, bo = aio.parseHttpRequest(buf)` |
| **`aio.buildHttpResponseHead / RequestHead`** | `aio.buildHttpResponseHead(code, reason, hdrs, cl, ka)` / `aio.buildHttpRequestHead(m, p, hdrs, defHdrs, hostPort, cl, ka, ua)` | 原生 C 栈缓冲 HTTP/1.1 响应头/请求头快速拼装 | `var h = aio.buildHttpResponseHead(200, "OK", null, 4, true)` |
| **`aio.parseClientHello / tlsContext`** | `aio.parseClientHello(buf)` / `aio.tlsContext([opts])` | 解析 TLS ClientHello（返回 `{sni; alpn; version}`）/ 创建可复用 TLS 上下文 | `var tc = aio.tlsContext({ verify = true })` |
| **`crypto.randomBytes`** | `crypto.randomBytes(n)` | 生成 `n` 字节操作系统密码学安全随机串（CSPRNG） | `var iv = crypto.randomBytes(12)` |
| **`crypto.xorMask`** | `crypto.xorMask(data, mask)` | 按字节串 `mask` 循环异或（4 字节 WebSocket 掩码走 32 位批处理快路径） | `var pt = crypto.xorMask(payload, mask4)` |
| **`crypto.constEq`** | `crypto.constEq(a, b)` | 常量时间字节串比较，防时序侧信道攻击，返回布尔值 | `var ok = crypto.constEq(mac1, mac2)` |
| **`crypto.md5 / sha1 / sha256 / sha512`** | `crypto.sha256(data [, asHex])` | 计算消息摘要；`asHex=true` 返回小写十六进制串，默认返回原始二进制串 | `var h = crypto.sha256("abc", true)` |
| **`crypto.hmac`** | `crypto.hmac(algo, key, data [, asHex])` | 计算 HMAC（`algo` 支持 `"md5"`/`"sha1"`/`"sha256"`/`"sha512"`） | `var mac = crypto.hmac("sha256", key, msg, true)` |
| **`crypto.aesCtr`** | `crypto.aesCtr(key, iv16, data)` | AES-128/192/256-CTR 流加解密，返回 `outBytes, nextIv16` | `var ct, nextIv = crypto.aesCtr(k, iv16, pt)` |
| **`crypto.aesGcmSeal / aesGcmOpen`** | `crypto.aesGcmSeal(key, iv12, aad, pt)` / `aesGcmOpen(key, iv12, aad, ct, tag16)` | AES-GCM 认证加密（返回 `ct, tag16`）与解密校验（篡改返回 `null`） | `var ct, tag = crypto.aesGcmSeal(k, iv12, aad, pt)` |
| **`crypto.chacha20 / poly1305`** | `crypto.chacha20(key32, nonce12, counter, data)` / `crypto.poly1305(key32, data)` | RFC 8439 ChaCha20 流加密与 Poly1305 16 字节 MAC | `var tag = crypto.poly1305(k32, msg)` |
| **`crypto.chacha20Poly1305Seal / Open`** | `crypto.chacha20Poly1305Seal(k32, nonce12, aad, pt)` / `Open(..., ct, tag16)` | RFC 8439 AEAD 认证加解密 | `var ct, tag = crypto.chacha20Poly1305Seal(k, n, aad, pt)` |
| **`crypto.sshChaCha*`** | `sshChaChaEncrypt` / `sshChaChaDecryptLen` / `sshChaChaDecryptPayload` | OpenSSH `chacha20-poly1305@openssh.com` 分段包加解密原语 | `crypto.sshChaChaEncrypt(k64, seq, pkt)` |
| **`crypto.x25519Keypair / x25519`** | `crypto.x25519Keypair([priv32])` / `crypto.x25519(priv32, peerPub32)` | Curve25519 密钥对生成（返回 `priv32, pub32`）与 ECDH 共享密钥协商 | `var sk, pk = crypto.x25519Keypair()` |
| **`crypto.ed25519Keypair / Sign / Verify`** | `ed25519Keypair([seed32])` / `ed25519Sign(priv, msg)` / `ed25519Verify(pub32, msg, sig64)` | Ed25519 密钥生成、签名与验签 | `var sig = crypto.ed25519Sign(sk, msg)` |
| **`crypto.bcryptPbkdf / modPow`** | `crypto.bcryptPbkdf(pass, salt, rounds, outLen)` / `crypto.modPow(baseBe, expBe, modBe)` | OpenSSH `bcrypt_pbkdf` 密钥派生与大整数模幂（大端无符号字节串） | `var pub = crypto.modPow(g, priv, p)` |
| **`__rt_zlib.*`** | `__rt_zlib.crc32(data [, init])` / `crc32Int` / `adler32` / `deflateRaw(data [, lvl])` / `inflateRaw(data)` | 内置原生压缩与校验加速原语（RFC 1951 Deflate/Inflate + CRC32 + Adler32）；高层推荐经 `import zlib` 调用 | `var z = __rt_zlib.deflateRaw("hello", 6)` |
| **`bundle.*`** | `bundle.info()` / `exists(p)` / `read(p)` / `list([prefix])` / `extract(p, dst)` / `loadDll(p)` / `exec(p [, lang])` | 独立打包可执行程序内嵌零解压内存 VFS 接口（普通脚本运行模式下为 `null`） | `var cfg = bundle ? bundle.read("config.json") : null` |

---

### 1.2 平台内核模块（按平台自动启用，跨平台安全返回 `available() == false`）

| 模块 | 适用平台 | 核心函数原型 | 说明 |
|---|---|---|---|
| **`win32`** | Windows | `win32.available()`、`getCurrentProcessId()`、`getCurrentThreadId()`、`getTickCount64()`、`getLastError()`、`setLastError(code)`、`getEnv(name)`、`setEnv(name, val)`、`getModuleFileName()`、`getSystemMetrics(idx)`、`pumpMessages([max])`、`setPrivilege(name, enable)`；内置消息原语 `__messagePeek` / `__messageGet` / `__messageTranslateDispatch` / `__waitForMultipleObjects` | Windows 进程、线程、环境、权限、系统度量与消息泵原语（Linux/macOS 调用非 `available` 接口返回平台不支持错误） |
| **`com`** | Windows | `com.available()`、`CreateObject(progId)`、`GetObject(moniker)`、`QueryObject(obj)`、`IsObject(v)`、`IsIUnknown(v)`、`Release(obj)`、`GetPointer(obj)`、`GetIUnknown(obj)`、`IsMember(obj, name)`、`Variant(val [, vt])`、`SafeArray(arr [, vt])`、`GetEnumerator(obj)`、`isEnumerator(v)`、`CreateEmbed(obj, form)`、`GetIPicture(pathOrData)`、`Connect(obj, sink)`、`AddConnection(obj, sink [, iid])`、`ImplInterface(tbl, progIdOrIid [, iface])`、`ImplInterfaceFromTypelib(tbl, tlb, iface)`、`ReleaseConnection(obj, cookie)`、`SetPreferredArrayType(vt)`、`SetPreferredInvokeKind(kind)`、`IsNetObject(obj)`、`GetTypeInfo(obj)`、`DumpTypeInfo(obj)` | Windows COM / OLE / ActiveX 自动化、事件连接点与类型库反射 |
| **`posix`** | Linux / macOS | `posix.available()`、`getpid()`、`getppid()`、`getuid()`、`getEnv(name)`、`setEnv(name, val)`、`uname()`、`dlopen(path [, flags])`、`dlsym(handle, sym)`、`dlclose(handle)`、`strerror(errnum)` | POSIX 进程、环境、系统信息与动态库原语 |
| **`macos`** | macOS GUI | `macos.available()`、`setEventCallback(fn)`；子模块 `macos.ui.*`（窗口/控件/定时器/消息循环共 39 项）、`macos.webview.*`（`create`/`destroy`/`setRect`/`go`/`setHtml`/`eval`/`setDevTools`）、`macos.dlg.*`（`alert`/`openFile`/`openDir`/`saveFile`）、`macos.menu.*`（8 项）、`macos.clip.*`（`read`/`write`/`clear`） | macOS 原生 Cocoa / WKWebView 桥接内核（供 `win.backend.macos.*` 统一封装） |

---

### 1.3 aardio 语言内核内置函数与命名空间（无需 `import`）

| 命名空间 | 全部内核函数与常量 | 核心用法说明 |
|---|---|---|
| **全局函数与常量** | `type(v)`（及 `type.isString`/`type.rget`/`type.eq`）、`tostring(v [, radix])`、`tonumber(v [, radix])`、`topointer(v)`、`print(...)`、`pcall(fn, ...)`、`call(fn, owner, ...)`、`callex(errFn, fn, owner, ...)`、`invoke(fn, owner, ...)`、`eval(expr)`、`loadcode(codeOrPath)`、`loadcodex(codeOrPath, ...)`、`dumpcode(fn)`、`import(mod)`、`error(msg [, lvl])`、`assert(cond [, msg])`、`assert2(lvl, cond [, msg])`、`assertf(cond, fmt, ...)`、`rget(idx, ...)`、`switch(val, ...)`、`reduce(arr, fn [, init])`、`collectgarbage([opt])`、`sleep(ms)`、`lasterr()`、`setprivilege(name, en)`、`errput(msg)`、`setlocale(loc)`、`execute(cmd)`；内置常量 `_OS`、`_ARCH`、`_WIN_64`、`_MACOS`、`_LANG`、`_AARDIO_VERSION`、`_CMDLINE`、`_ARGV`、`global` | 启动即用；`pcall` 不带 `owner`，`call`/`invoke` 第 2 参为 `owner`；`type(v)` 返回基本类型及可选子类型 |
| **`string`** | 切片/检索：`len`、`slice`/`sub`、`left`、`right`、`charAt`、`startsWith`/`startWith`、`endsWith`/`endWith`、`trim`/`trimLeft`/`trimRight`、`indexOf`、`lastIndexOf`、`indexAny`、`lastIndexAny`、`cmp`/`cmpi`、`collate`<br>模式匹配与拆分：`find`、`match`、`gmatch`、`replace`、`replaceLiteral`、`split`、`splitLiteral`、`join`、`concat`、`repeat`、`reverse`、`lower`、`upper`、`escape`、`unescape`<br>编解码与格式化：`format`、`pack`/`char`、`unpack`、`fromCharCode`、`charCodeAt`、`bytes`、`str`、`hex`、`unhex`、`isUtf8`、`isUtf16`、`toUtf16`、`fromUtf16`、`fromUtf16If`、`sliceUtf16`、`fromto`、`getUtf`、`setUtf`、`random`、`crc32`<br>文件与环境：`load(path)`、`save(path, data [, append])`、`loadBuffer(path)`、`getenv(k)`、`setenv(k, v)`、`expand(s)` | 1-based 索引；`string.split` 返回数组表；`string.find`/`match`/`replace` 使用模式串，`*Literal` 按纯文本处理 |
| **`table`** | `push`、`pop`、`insert`、`remove`、`splice`、`range`、`append`、`slice`、`isArray`、`isArrayLike`、`unpack`、`next`、`keys`、`count`、`len`、`sort`、`tostring`、`clone`、`mix`、`concat`、`reverse`、`unique`、`getAttr`、`setAttr`、`gc` | `table.push(t, v)` 尾追加；`table.insert(t, v)` 缺省位置插在第 `1` 位；`table.sort(t, function(next){ return owner < next })`；`table.gc(o, fn)` 绑定对象析构回调（隐藏槽存储，零键污染） |
| **`math`** | 舍入与范围：`abs`、`ceil`、`floor`、`round`、`roundToEven`、`trunc`、`min`、`max`、`clamp`/`clip`、`lerp`、`dist`、`validateRange`、`isFinite`、`isInteger`<br>指数/三角：`sqrt`、`pow`、`exp`、`log`/`logBase`、`log10`、`sin`、`cos`、`tan`、`asin`、`acos`、`atan`、`atan2`、`sinh`、`cosh`、`tanh`、`deg`/`degrees`、`rad`/`radians`、`fmod`、`modf`、`frexp`、`ldexp`<br>随机与 64 位整数：`random([a, b])`、`randomize([seed])`、`isSize64(v)`、`size64(val [, base])`（实例方法：`split`/`split32`、`tonumber`、`format`、`swap`、`reset`、`add`、`sub`、`mul`、`div`、`mod`、`lshift`、`rshift`、`lessThan`、`greaterThan`） | `math.size64` 精确表示无符号 64 位整数，支持算术、位运算与结构体互操作 |
| **`time`** | 构造与工厂：`time([val, fmt])`、`time.now()`、`time.date(...)`、`time.format(ts, fmt)`、`time.tick()`、`time.stamp()`、`time.is(v)`/`isStruct(v)`<br>实例方法：`addSeconds`/`addMinutes`/`addHours`/`addDays`/`addMonths`、`diffSeconds`/`diffMinutes`/`diffHours`/`diffDays`/`diffMonths`、`getMilliTime()`、`setMilliTime(ms)`、`utc()`、`local()`、`update()` | `time.tick()` 返回单调毫秒计数；`time.stamp()` 返回 Unix 秒级时间戳 |
| **`io`** | 全局方法：`io.open(path [, mode])`、`io.close()`、`io.print(...)`、`io.getText()`、`io.fullpath(p)`、`io.localpath(p)`、`io.exist(p)`/`exists(p)`、`io.isDir(p)`、`io.isFile(p)`、`io.getSize(p)`、`io.splitpath(p)`、`io.joinpath(...)`、`io.curDir([d])`、`io.copy(src, dst)`、`io.remove(p)`、`io.rename(a, b)`、`io.createDir(p)`、`io.libpath(mod)`、`io.lines(path)`、`io.list(dir)`、`io.popen(cmd [, mode])`<br>`io.file` 实例方法：`read`、`readAll`、`readLine`、`lines`、`readBuffer`、`readTo`、`readback`、`readUtf16`/`readUnicode`、`reopen`、`write`、`writeBuffer`、`seek`、`size`、`size64`、`setvbuf`、`seteof`、`flush`、`close`、`mode`、`type` | 全 UTF-8 路径支持与 64 位大文件偏移定位；`io.open(path, mode)` 返回 `io.file` 对象 |
| **`raw`** | 动态库与调用：`raw.loadDll(pathOrMem [, base, conv])`（实例 `.api(name, proto [, conv])` / `.gethandle()`）、`raw.remoteApi(...)`、`raw.tocdecl`、`raw.tostdcall`、`raw.tofastcall`、`raw.closehandle`/`closeHandle`<br>内存与结构体：`raw.buffer(sizeOrStr [, init])`、`raw.malloc`、`raw.realloc`、`raw.sizeof(struct)`、`raw.convert(src, dst)`、`raw.copy`、`raw.concat`/`append`、`raw.toarray`/`array`、`raw.toPointer`/`topointer`、`raw.tostring`、`raw.str`、`raw.find`、`raw.match`、`raw.indexOf`、`raw.swap`、`raw._release`<br>标量装箱：`raw.byte`/`ubyte`/`word`/`uword`/`int`/`uint`/`long`/`ulong`/`float`/`double` | x86/x64 统一 FFI；指针/句柄请使用 `addr`/`ADDR`/`pointer`，避免 64 位截断 |
| **`thread`** | 线程与共享：`thread.create(fn, ...)`、`thread.get(k)`、`thread.set(k, v)`、`thread.call(fn, ...)`、`thread.lock(name [, fn])`、`thread.unlock(name)`、`thread.getId()`、`thread.getMainId()`、`thread.main()`、`thread.getIdByHandle(h)`、`thread.getHandle()`、`thread.open(tid)`、`thread.resume(h)`、`thread.suspend(h)`、`thread.terminate(h)`、`thread.stop()`、`thread.getExitCode(h)`<br>跨线程回调与窗体调用：`thread.tostdcall`、`thread.tocdecl`、`thread.tofastcall`、`thread.callbackInitialize`、`thread.applyCallWnd`、`thread.callWnd`、`thread.getWnd`、`thread.setWnd` | 支持安全协作取消（`thread.terminate` / `thread.stop`）与跨线程安全窗体消息投递 |
| **`fiber`** | `fiber.create(fn)`、`fiber.resume(fb, ...)`、`fiber.yield(...)`、`fiber.status(fb)`、`fiber.current()` | 协作式轻量纤程，每个纤程拥有独立连续栈 |

---

## 二、DIT 自研 `lib/` 标准库函数用法总表

> 本表仅收录 DIT 自研标准库目录 `lib/` 中的模块（`lib/aardio/`、`lib/lua/`、`lib/php/`）。各语言运行时均自动映射并省略 `<语言>/` 目录前缀。

### 2.1 `win` 与 `win.ui` 桌面 GUI 标准库（已按整合挂载后的规范路径组织）

> 说明：`win/ui.aardio` 已整合为包目录入口 `win/ui/_.aardio`；原平铺的 `win.*` 系统、图形、运行时子模块已归档至 `win/sys/`、`win/gfx/`、`win/runtime/` 并由 `win/_mounts.aardio` 统一挂载，同时兼容 `import win.<短名>` 与规范子路径导入。

| 分类 | 规范模块（链接后路径） | 导入与常用写法 | 核心类 / 函数与用法说明 |
|---|---|---|---|
| **窗口核心** | `win`（`win/_.aardio`） | `import win;` | `win.loopMessage()`、`win.quitMessage()`、`win.delay(ms)`、`win.msgbox(text [, title, style])`、`win.msgboxTest`、`win.msgboxErr`、`win.getText(hwnd)`、`win.setText(hwnd, s)`、`win.getRect`/`setRect`/`setPos`/`show`/`close`/`setForeground`/`getForeground`/`find`/`enum`/`sendMessage`/`postMessage`/`sendCopyData` |
| **跨平台后端** | `win.backend`（`win/backend/{_,win32,stub,macos/*}.aardio`） | 由 `win`/`win.ui` 自动加载 | 统一抽象 Win32 与 macOS Cocoa/WKWebView 窗口、菜单、对话框、剪贴板后端 |
| **桌面窗体核心** | **`win.ui`**（`win/ui/_.aardio`） | `import win.ui;` | `win.form(text=...; right=...; bottom=...)`（`win.ui.form`）、`win.ui.isForm(v)`、`win.ui.waitCursor(fnOrBool)`；窗体方法：`winform.add({...})`、`show()`、`close()`、`doModal()`、`redraw()`、`center()`、`setIcon(pathOrRes)`、`setTimeout(fn, ms)`、`setInterval(fn, ms)`、`clearInterval(id)`、`reghotkey(fn, mod, vk)`、`unreghotkey(id)`、`oncommand`/`onClose`/`onResize`/`onCopyData`/`wndproc` |
| **标准与自绘控件** | **`win.ui.ctrl.*`**（`win/ui/ctrl/*.aardio`） | 随 `win.ui` 自动注册，在 `winform.add({...})` 中按 `cls` 创建 | `button`、`edit`、`static`、`checkbox`、`radiobutton`、`groupbox`、`combobox`、`listbox`、`listview`、`vlistview`、`treeview`、`tab`、`richedit`、`progress`、`trackbar`、`scrollbar`、`spin`、`splitter`、`picturebox`、`calendar`、`datetimepick`、`hotkey`、`ipaddress`、`syslink`、`custom`、`atlax`、`canvas`、`bk`、`bkplus`、`plus`（GDI+ 现代自绘控件）、`close`、`checklist`、`pick`、`textbox`、`thread` |
| **UI 扩展组件** | **`win.ui.*`**（`win/ui/*.aardio`） | `import win.ui.<子模块>;` | `win.ui.menu`（窗口/弹出菜单）、`win.ui.toolbar`、`win.ui.statusbar`、`win.ui.tooltip`、`win.ui.tabs`（高级选项卡）、`win.ui.grid`、`win.ui.explorer`、`win.ui.layered`/`layeredRound`（透明分层窗体）、`win.ui.shadow`、`win.ui.fade`（淡入淡出）、`win.ui.accelerator`（快捷键表）、`win.ui.minmax`、`win.ui.resizeBorder`、`win.ui.simpleWindow`/`2`/`3`、`win.ui.mask`/`loadingMask`、`win.ui.listEdit`/`listPopup`、`win.ui.tracker`、`win.ui.localization`、`win.ui.background`、`win.ui.atom`、`win.ui.orphanPlus`、`win.ui.scrollbar` |
| **UI 智能自动化** | **`win.ui.agent`**（`win/ui/agent.aardio`） | `import win.ui.agent;` | `var ag = win.ui.agent.attach(winform, "main", opts)`；`ag.snapshot()`（提取轻量 JSON 语义控件树）、`ag.act(step)`、`ag.runSteps(steps)`、`ag.dispose()`（无侵入式确定性 UI 驱动与测试） |
| **系统服务组** | **`win.sys.*`**（`win/sys/*.aardio`） | `import win.reg;` / `import win.sys.reg;`（其余同理） | `win.sys.reg`（注册表读写）、`win.sys.guid`（`create`/`fromString`）、`win.sys.net`（网络状态）、`win.sys.ole`、`win.sys.appBar`、`win.sys.path`（环境变量 Path 检索）、`win.sys.property`、`win.sys.taskScheduler`（计划任务）、`win.sys.version` / `win.sys.versionEx`（系统版本）、`win.sys.ts`（远程桌面/终端会话及 `changeNotification`）、`win.sys.rt`（`bcp47`/`hString`） |
| **图形资源组** | **`win.gfx.*`**（`win/gfx/*.aardio`） | `import win.font;` / `import win.gfx.font;`（其余同理） | `win.gfx.cur`（光标）、`win.gfx.font`（字体对象）、`win.gfx.image`（图标/位图加载与转换）、`win.gfx.imageList`（控件图像列表） |
| **运行时辅助组** | **`win.runtime.*`**（`win/runtime/*.aardio`） | `import win.timer;` / `import win.runtime.timer;`（其余同理） | `win.runtime.form`（`import win.form` 入口别名）、`win.runtime.timer`（窗口定时器）、`win.runtime.debounce`（防抖函数包装）、`win.runtime.subclass`（窗口子类化）、`win.runtime.messageFilter`（消息过滤）、`win.runtime.inputBox`（通用输入弹窗） |
| **剪贴板 / 对话框 / 区域 / 工具** | `win.clip.*` / `win.dlg.*` / `win.region.*` / `win.util.*` | `import win.clip;` / `import win.dlg.message;` / `import win.util.tray;` | `win.clip`（文本/`bitmap`/`png`/`html`/`rtf`/`file`/`gif`/`screen`/`viewer`）；`win.dlg`（`message`/`color`/`argbColor`/`font`/`print`/`findReplace`/`chineseNumber`/`flashDict`）；`win.region`（`round`/`bitmap`/`png`/`hole`/`transparent`）；`win.util`（`tray` 托盘、`desktop`、`popup`、`round`、`savePosition`、`shellhook`、`lyric`、`changeNotification`/`deviceNotification`） |

---

### 2.2 `lib/aardio/` 自举核心、数据编码与文本处理

| 模块 | 导入方式 | 核心函数 / 类与典型用法 |
|---|---|---|
| **`builtin.*`** | 启动自动按序自举，无需手动 `import` | 补齐全局 `gcdata`、`string`/`table`/`io`/`raw`/`thread`/`struct`/`math` 扩展方法与默认元表行为 |
| **`JSON`** | `import JSON;` | `JSON.stringify(val [, pretty])`、`JSON.parse(str)`、`JSON.tryParse(str)`、`JSON.load(path)`、`JSON.save(path, val)`（内置嵌套深度防护） |
| **`base64`** | `import base64;` | `base64.encode(str)`、`base64.decode(str)`、`base64.encodeUrl(str)`、`base64.decodeUrl(str)` |
| **`bencode`** | `import bencode;` | `bencode.encode(val)`、`bencode.decode(str)`（BitTorrent 编码/解码与种子解析） |
| **`protobuf`** | `import protobuf.message;` | Protobuf 协议消息序列化、反序列化与解析工具集 |
| **`string.builder`** | `import string.builder;` | `var sb = string.builder(); sb.append("a", "b"); tostring(sb)`（高性能可变缓冲拼接，支持 `trim*`/`clear`/`save`） |
| **`string.*`** | `import string.xml;` / `string.csv` / `string.html` / `string.list` / `string.template` / `string.markdown` 等 | XML/HTML 解析、CSV 读写、键值对列表（`string.list`）、模板渲染（`string.template`）、Markdown、命令行参数解析、模糊匹配与多编码工具 |
| **`ustring`** | `import ustring;` | UTF-16 宽字符串辅助操作 |
| **`textkit`** | `import textkit;` | 文本分析、高亮、格式化与分词辅助工具 |
| **`color`** | `import color;` | RGB / ARGB / HSL / Hex 颜色解析、转换与混合计算 |
| **`util.*`** | `import util.metaProperty;` / `util.table` / `util.registry` | `util.metaProperty({...})`（属性 getter/setter 元表构造器）、对象与表辅助工具 |
| **`table.*`** | `import table.array;` / `table.linkClasses` 等 | 定型数组表 `table.array()`、类组合辅助 |
| **`math.format`** | `import math.format;` | 数值、字节大小与千分位格式化 |
| **`time.*`** | `import time.ole;` / `time.ntp` / `time.performance` / `time.timer` / `time.zone` / `time.cim` | OLE 日期、NTP 网络校时、高精度计时（`time.performance.tick()`）、时区转换 |
| **`coroutine`** | `import coroutine;` | 基于 `fiber` 的高层协程包装 |

---

### 2.3 `lib/aardio/` 密码学与压缩库（跨平台，零外部 DLL）

| 模块 | 导入方式 | 核心函数 / 类与典型用法 |
|---|---|---|
| **`crypt`** | `import crypt;` | 统一哈希/加解密入口（底层直调内核 `crypto.*`）：`crypt.md5`/`sha1`/`sha256`/`sha512`、`crypt.encodeBin`/`decodeBin`、`crypt.constEq` |
| **`crypt.aes`** | `import crypt.aes;` | `crypt.aes.ctr(key, iv16, data)`、`crypt.aes.gcmSeal(key, iv12, aad, pt)`、`crypt.aes.gcmOpen(key, iv12, aad, ct, tag16)`；实例 `var a = crypt.aes(); a.setPassword(pwd, 32, salt, iters); a.encryptGcm(pt, aad)`（支持加盐 PBKDF2 与自动唯一 12B IV） |
| **`crypt.hmac`** | `import crypt.hmac;` | `crypt.hmac.sha256(key, data [, asHex])`、`sha512`、`sha1`、`md5` |
| **`crypt.rsa`** | `import crypt.rsa;` | RSA PEM 密钥导入、PKCS#1 v1.5 / PSS 签名与验签、加解密 |
| **`crypt.jwt` / `jws` / `jwk`** | `import crypt.jwt;` | `crypt.jwt.sign(payload, key [, alg])`、`crypt.jwt.verify(token, key [, alg])`（强制非空密钥校验与 `exp`/`nbf` 校验，支持 HS256/HS512/RS256/EdDSA） |
| **`crypt.random` / `bin` / `otp` / `cert` / `protectData`** | `import crypt.random;` 等 | 无偏安全随机串/整数生成、UrlBase64/Hex 编解码、TOTP/HOTP 一次性口令、X.509 证书解析、Windows DPAPI 数据保护 |
| **`zlib`** | `import zlib;` | `zlib.compress(data)`、`zlib.uncompress(data)`、`zlib.gzCompress(data)`、`zlib.gzUncompress(data)`、`zlib.crc32(data)`、`zlib.adler32(data)`（底层直调内核 `__rt_zlib` 加速） |
| **`zlib.zip` / `zlib.unzip` / `zlib.httpFile`** | `import zlib.zip;` / `import zlib.unzip;` | 纯 aardio 跨平台 ZIP 压缩/解压（大包自动按需 Seek）、流式下载解压与校验安装器（`verifiedZip`/`installer`） |

---

### 2.4 `lib/aardio/` 文件系统与跨平台 Office 套件（零 COM / 零外部 DLL）

| 模块 | 导入方式 | 核心函数 / 类与典型用法 |
|---|---|---|
| **`fsys`** | `import fsys;` | `fsys.enum(dir, pat, cb)`、`fsys.copy(src, dst)`、`fsys.move`、`fsys.delete`、`fsys.createDir`、`fsys.getTempDir()`、`fsys.getSpecial(id)`、`fsys.searchFile`、`fsys.getExtensionName` |
| **`fsys.*` 常用子模块** | `import fsys.file;` / `fsys.ini` / `fsys.config` / `fsys.table` / `fsys.mmap` / `fsys.stream` / `fsys.dlg` / `fsys.lnk` / `fsys.version` | Win32 文件句柄（`fsys.file`）、INI 读写（`fsys.ini`）、持久化配置表（`fsys.config`/`fsys.table`）、内存映射文件（`fsys.mmap`）、文件/目录选择框（`fsys.dlg.open`/`openDir`/`save`）、快捷方式（`fsys.lnk`）、PE 版本信息（`fsys.version`）、ASAR/CAB 归档 |
| **`fsys.cfb`** | `import fsys.cfb;` | Microsoft Compound File Binary（OLE2 复合文档）读写引擎 |
| **`fsys.openXml`** | `import fsys.openXml;` | 通用 OOXML 包与精简 XML DOM、零 DOM 流式扫描器 `fsys.openXml.xml.stream` 及共享 OMML 数学公式引擎 |
| **`fsys.excel` / `fsys.xls`** | `import fsys.excel;` / `import fsys.xls;` | 统一读写新版 `.xlsx` 与 97–2003 `.xls`（BIFF8/5/2）工作簿、单元格、样式、公式与批量流式导入导出，无需安装 Excel/COM |
| **`fsys.word` / `fsys.doc`** | `import fsys.word;` / `import fsys.doc;` | 统一读写 `.docx`（段落、表格、样式、批注、修订 `<w:ins>`/`<w:del>`、页眉页脚、OMML 公式、无损编辑）与 `.doc`（Piece Table） |
| **`fsys.ppt`** | `import fsys.ppt;` | 统一读写 `.pptx`（幻灯片、备注、批注、OMML 公式、表格/图表、切换动画、无损编辑）与 `.ppt` |

---

### 2.5 `lib/aardio/` 网络与安全协议库（零外部 DLL）

| 模块 | 导入方式 | 核心函数 / 类与典型用法 |
|---|---|---|
| **`hpsocket.*`** | `import hpsocket.tcpClient;` / `tcpServer` / `tcpPackServer` / `tcpPullClient` / `udpServer` / `httpClient` / `httpServer` / `ssl.httpClient` / `ssl.tcpClient` / `socks5Server` / `socks5Client` | 基于内核 `aio` Proactor 构建的高并发网络引擎（零外部 DLL），支持 TCP/Pull/Pack 粘包分帧、UDP、HTTP/HTTPS、SSL/TLS 与 SOCKS5 代理 |
| **`inet.http` / `inet.whttp`** | `import inet.http;` / `import inet.whttp;` | `inet.http.get(url [, headers])`、`inet.http.post(url, body [, headers])`；实例 `var h = inet.whttp(); h.get(url); h.close()`（默认开启 TLS 证书严格校验，可通过 `ignoreCertErrors(true)` 显式放行，内置请求头 CRLF 防护） |
| **`inet.httpFile` / `inet.url` / `inet.ftp` / `inet.tls`** | `import inet.httpFile;` 等 | 断点续传下载器（JSON 持久化进度）、URL 解析与编解码、FTP 客户端、TLS 封装 |
| **`wsock.*`** | `import wsock.tcp.client;` / `wsock.tcp.server` / `wsock.tcp.asyncServer` / `wsock.udp.client` / `wsock.tcp.socks5Client` | 底层 TCP/UDP/异步套接字客户端与服务端、mDNS/SSDP/STUN/WOL/Modbus 协议客户端 |
| **`dns`** | `import dns;` | 跨平台统一 DNS 解析器：`dns.query(domain [, qtype, opts])`，支持 Do53（UDP/TCP）、DoT（TLS 853）、DoH（HTTPS）与结果缓存 |
| **`ssh` / `sftp`** | `import ssh;` / `import sftp;` | 纯 aardio SSH-2 客户端（X25519/DH 密钥交换、Ed25519/RSA 认证、Exec/Shell 通道、KnownHosts 严格校验）与 SFTP 文件传输（含路径穿越防护与命令行客户端门面） |
| **`icmp` / `fastcgi` / `sessionHandler`** | `import icmp.ping;` / `import fastcgi.client;` | ICMP Ping 探测、FastCGI 协议客户端/服务端、Web 会话存储处理器 |

---

### 2.6 `lib/aardio/` 绘图、Web、系统、并发与生态桥接库

| 模块 | 导入方式 | 核心函数 / 类与典型用法 |
|---|---|---|
| **`gdi` / `gdip` / `fonts`** | `import gdi;` / `import gdip;` / `import fonts;` | Win32 GDI 绘图、GDI+ 抗锯齿矢量绘图与 PNG/JPG/BMP 图像处理（`gdip.bitmap`/`gdip.graphics`/`gdip.solidBrush`/`gdip.pen`）、字体加载与注册 |
| **`web.view`** | `import web.view;` | `var wb = web.view(winform); wb.external = { ... }; wb.go(url); wb.html = "..."; wb.doScript(js)`（嵌入式 Edge WebView2 桌面前端容器，JS ↔ aardio 双向调用） |
| **`web.rest.*` / `web.json` / `web.socket.*` / `web.form` / `web.script`** | `import web.rest.jsonClient;` / `import web.socket.client;` | REST/JSON API 客户端、WebSocket 客户端/服务端、IE WebBrowser 封装、脚本宿主 |
| **`console`** | `import console;` | `console.log(...)`、`console.varDump(...)`、`console.getText([prompt])`、`console.pause([close])`、`console.setTitle`、`console.setTextColor`、`console.showLoading` |
| **`winex` / `key` / `mouse`** | `import winex;` / `import key;` / `import mouse;` | 外部窗口查找/枚举/文本读写与自动化控制、模拟键盘与鼠标输入 |
| **`process.*`** | `import process;` / `process.popen` / `process.pipe` / `process.batch` / `process.work` | 进程创建/枚举/终止、无黑窗管道捕获（`process.popen`）、命令行批处理与多进程工作池 |
| **`sys.*` / `service`** | `import sys.info;` / `sys.cpu` / `sys.mem` / `sys.network` / `sys.volume` / `service` | 硬件/系统信息、CPU/内存/磁盘/网卡/打印机查询、Windows 系统服务管理 |
| **`thread.*` 扩展** | `import thread.command;` / `thread.table` / `thread.works` / `thread.manage` / `thread.event` / `thread.semaphore` / `thread.token` / `thread.apiHook` / `thread.dlManager` | 跨线程窗口命令订阅、线程安全共享表、工作线程池、事件/信号量同步、令牌模拟与线程局部 API Hook |
| **`raw.*` / `com.*` 扩展** | `import raw.apiHook;` / `raw.memory` / `raw.interface` / `raw.struct`；`import com.excel;` / `com.wmi` / `com.shell` / `com.picture` 等 | x86/x64 近址跳板 API Hook、托管原始内存、COM 接口封装与常见系统 COM 对象包装 |
| **`debug` / `ide`** | `import debug;` / `import ide;` | 调试辅助与 IDE 交互辅助接口 |
| **生态互调封装** | `dotNet` / `System` / `sqlite` / `access` / `sqlServer` / `sevenZip` / `chrome` / `av` / `golang` / `java` / `nodeJs` | 对目标系统/运行时环境的标准化 aardio 桥接封装（按需在具备对应运行环境时使用） |

---

### 2.7 `lib/lua/` 与 `lib/php/` 多语言标准库

| 语言 | 模块路径 | 导入与核心函数用法 |
|---|---|---|
| **Lua 5.5 / 5.4 / Teal** | `lib/lua/dit_helpers.lua` | `local h = require("dit_helpers")` → `h.sum(arr)`（数组求和）、`h.share(key, val)`（写入同 VM 跨语言 `shared` 表）、`h.keys(t)`（提取表键数组） |
| **PHP 8（自动自举）** | `lib/php/builtin/{array,math,misc,spl,string}.php` | 自动加载无需 `require`：数组函数（`array_map`/`filter`/`reduce`/`column`/`combine`/`chunk`/`unique`/`diff`/`intersect`/`flip`/`reverse`/`sum`/`product`/`replace` 等）、数学与进制函数（`abs`/`min`/`max`/`round`/`pow`/`sqrt`/`intdiv`/`base_convert`/`random_int` 等）、字符串函数（`explode`/`implode`/`trim`/`str_starts_with`/`str_ends_with`/`str_contains`/`str_pad`/`str_ireplace`/`strtr` 等）、哈希与编码（`md5`/`sha1`/`hash_equals`/`bin2hex`/`hex2bin`/`ctype_*`/`str_getcsv`）及 `Throwable`/`Exception` SPL 接口 |
| **PHP 8（按需扩展）** | `lib/php/ext/DateTime.php`、`lib/php/ext/SplContainers.php` | `require_once 'ext/DateTime.php';` → `DateTime`、`DateTimeImmutable`、`DateTimeZone`、`DateInterval`<br>`require_once 'ext/SplContainers.php';` → `ArrayObject`、`SplStack`、`SplQueue` |
