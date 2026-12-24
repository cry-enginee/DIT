# aardio 完整教程与全量函数参考手册（AI 精准编码 + 人类速查版）

> **适用环境**：DIT 2.0 多语言跨平台脚本引擎（主线 `aardio`，支持 Windows x64/x86、macOS x64/arm64 GUI 与 Linux x64/arm64 Headless）及官方 aardio 兼容开发。
> **文档设计目标（按优先级）**：
> 1. **语法零幻觉**：用铁律与正反例把 AI 最容易写错、以及真实工程中踩过的坑一次性讲清。
> 2. **原生函数优先**：明确每个常见需求对应的 DIT 内核与原生标准库 API，杜绝外调 `osascript`/PowerShell、裸加载 `kernel32.dll` 或手写低效轮子。
> 3. **全量函数速查**：完整列出核心内核函数、全部内置命名空间及高频标准库的 **原型、入参、出参/副作用、返回值**，便于人类直接查阅与 AI 精确对齐。

---

## 目录

- [第一部分：AI 零幻觉 18 条语法铁律与实战避坑](#第一部分ai-零幻觉-18-条语法铁律与实战避坑)
- [第二部分：原生函数优先选型矩阵（Native-First）](#第二部分原生函数优先选型矩阵native-first)
- [第三部分：完整 aardio 语言教程](#第三部分完整-aardio-语言教程)
  - [3.1 基础约定与 7 种数据类型](#31-基础约定与-7-种数据类型)
  - [3.2 引号规则与转义字符](#32-引号规则与转义字符)
  - [3.3 变量、常量、作用域与只读字段](#33-变量常量作用域与只读字段)
  - [3.4 运算符、优先级与 `dit` / `aau` 方言差异](#34-运算符优先级与-dit--aau-方言差异)
  - [3.5 条件分支与 3 种循环](#35-条件分支与-3-种循环)
  - [3.6 函数、lambda、多返回值、空槽、变参与 `owner`](#36-函数lambda多返回值空槽变参与-owner)
  - [3.7 表、类（`class` / `ctor` / `this`）、继承与元表（`@`）](#37-表类class--ctor--this继承与元表)
  - [3.8 命名空间、`import`、`self`、`..` 与 `try / catch`（含方言开关）](#38-命名空间importself-与-try--catch含方言开关)
  - [3.9 跨平台桌面 GUI（`win.form` / `plus` / `web.view`）与并发要点](#39-跨平台桌面-guiwinform--plus--webview与并发要点)
- [第四部分：完整核心函数参考（入参 / 出参·副作用 / 返回值）](#第四部分完整核心函数参考入参--出参副作用--返回值)
  - [4.1 DIT 跨语言原生内核（`dit` / `shared` / `sync` / `aio` / `crypto` / `__rt_zlib` / `bundle` / 平台模块）](#41-dit-跨语言原生内核无需-import)
  - [4.2 全局内置函数与只读常量（Global）](#42-全局内置函数与只读常量global)
  - [4.3 字符串库（`string.*` 全量）](#43-字符串库string-全量)
  - [4.4 表与数组库（`table.*` 全量）](#44-表与数组库table-全量)
  - [4.5 数学与 64 位整数（`math.*` & `math.size64` 全量）](#45-数学与-64-位整数math--mathsize64-全量)
  - [4.6 日期与时间（`time.*` 与 `time` 实例方法）](#46-日期与时间time-与-time-实例方法)
  - [4.7 文件与路径 IO（`io.*` 与 `io.file` 实例方法）](#47-文件与路径-ioio-与-iofile-实例方法)
  - [4.8 内存、结构体、FFI DLL 与回调（`raw.*` 全量）](#48-内存结构体ffi-dll-与回调raw-全量)
  - [4.9 多线程与协程（`thread.*` / `fiber.*` 全量）](#49-多线程与协程thread--fiber-全量)
  - [4.10 COM 组件自动化（`com.*` 全量，仅 Windows）](#410-com-组件自动化com-全量仅-windows)
  - [4.11 高频自研标准库（`JSON` / `console` / `fsys` / `fsys.dlg` / `inet` / `win.ui` / `web.view` / `gdip` / `hpsocket` / `crypt` / `zlib` / `dns` / `ssh` / Office）](#411-高频自研标准库按需-import)

---

## 第一部分：AI 零幻觉 18 条语法铁律与实战避坑

编写任何 aardio 代码前必须先过一遍这 18 条（全部来自真实项目与跨平台实测踩坑）：

1. **下标从 `1` 开始**：数组 `arr[1]`、字符串 `string.slice(s, 1, 3)`、`raw.buffer` 字节访问 `buf[1]` 均从 `1` 计数；负数从末尾倒数（`-1` 为最后一位）。
2. **仅 3 个假值（`0` 是假！）**：只有 `false`、`null`、`0` 为假；空字符串 `""` 和空表 `{}` 为**真**。`a : b` 在 `a == 0` 时也会回落到 `b`！若 `0` 是有效值，必须写 `a !== null ? a : b` 或 `if(a === null) a = b;`。
3. **双引号 `"..."` 绝不转义**：`"a\nb"` 是 4 个字符 `a \ n b`（不会换行！）。写路径 `"C:\a\b"`、模式串 `"\d+"` 用双引号；需要 `\r\n`、`\t`、`\xHH`、`\uXXXX` 必须用**单引号 `'...'`**。
4. **字符串拼接统一用 `++`**：`+` 只做数值加法。前后都有空白的 `a .. b` 虽兼容官方拼接语法，但**禁止主动书写**，避免与 `..global` 和 `...` 变参混淆。
5. **局部变量必须加 `var`，类实例字段必须挂 `this`**：不加 `var` 会污染当前命名空间；在 `class` 的 `ctor` 里用 `var x = 1;` 定义的变量对同级类方法**不可见**，实例状态必须写 `this.x = 1;`。
6. **三元运算符 `? :` 与 `try / catch` 的方言差异**：
   - **DIT 默认模式（`dit`）**：标准三元（`true ? false : 3 == false`，`true ? 0 : 3 == 0`，`false ? 1 == null`）；`try { return x; }` 和 `catch(e) { return y; }` 直接返回外层函数。
   - **官方 aardio 模式（`aau`）**：伪三元 `(cond and a) : b`（`true ? false : 3 == 3`，`true ? 0 : 3 == 3`，`false ? 1 == false`）；`try` 和 `catch` 是独立闭包，`return` **跳不出外层函数**，`break`/`continue` 报语法错误。
   - 需要兼容官方 `aau` 语义时，在文件首行加 `// @dialect aau`、首条语句调 `dit.dialect("aau")`、或启动传 `--dialect aau` / `DIT_DIALECT=aau`。
   - 写**跨方言通用代码**时：真分支可能为假值用 `if / else`；`try` 内需向外返回用外层 `var ret; try { ret = x; } return ret;`。
7. **计数 `for` 用分号且含终点；遍历表用双变量**：
   - 计数：`for(i = 1; 10; 1)`（**分号 `;`** 分隔，包含 `10`，不可写成逗号）。
   - 数组/字典：`for(k, v in tbl)` 必须两个变量（写 `for(x in string.split(s, ","))` 是错的！数组按序遍历用 `for(i = 1; #arr; 1)`）。
   - 迭代器才写单变量：`for(m in string.gmatch(s, "\d+"))`、`for(line in f.lines())`。
8. **尾部追加用 `table.push`，判字典空用 `!table.next(t)`**：`table.insert(t, v)` 省略位置默认插在**第 `1` 位**（队首）！`#dict` 只算连续整数数组长度，判字典空必须用 `!table.next(dict)`。
9. **`table.sort` 比较器只收 1 参，左值为 `owner`**：正确写法 `table.sort(arr, function(next){ return owner < next; })`，不要写 `function(a, b)`！另：把方法拆成独立变量 `var f = obj.m; f()` 会丢失 `owner`，需用 `invoke(f, obj)` 或 `call(f, obj)`。
10. **实例化不写 `new`，类/命名空间内访问全局加 `..`**：`var x = MyClass(1);`；在 `class` 或 `namespace` 内引用外层全局类或库加 `..`（如 `this = ..Base(arg);`、`..JSON.stringify(t)`）。
11. **元方法单下划线，普通 `_` 开头字段只读**：元表绑定用 `obj@ = { _get = ...; _set = ...; _tostring = ...; _call = ...; _add = ... }`（绝不是 `__tostring`）；普通表字段以 `_` 或 `__` 开头首次赋值后变为只读（如 `t._id = 1; t._id = 2` 报错）。
12. **`string.split` 是按字符集拆分，固定子串用 `string.splitLiteral`**：`string.split("a::b", "::")` 会把每个 `:` 都当分隔符拆出 `{"a", "", "b"}`；按完整子串拆分必须用 `string.splitLiteral("a::b", "::")`。
13. **多返回值空槽规则**：中间空槽合法 `var a, , c = fn();`，但**禁止**前导空槽（`var ,b = ...`）或尾随空槽（`var a,, = ...`）。收集全部返回值用 `{ fn() }`，只取第 1 个用 `(fn())`。
14. **统一扩展名与预编译兼容**：源码统一 `.aardio`（语言名 `"aardio"`，无 `.aarjit`）；`import` / `loadcode` / `dit run` 透明支持官方预编译 `.aau` 二进制（`=aardio\x10`）与 DIT 字节码（`=ditp`）。
15. **跨平台路径与指针尺寸红线**：
    - 路径拼接一律用 `io.joinpath(a, b)`，禁止硬编码 `\`（macOS/Linux 会把 `\` 当普通文件名字符！）。
    - aardio 中以单个 `/` 开头的路径（如 `"/config.json"`）默认指向应用程序目录；处理 POSIX 绝对路径（如 `/Users/...`）时先判断是否存在或使用 `io.fullpath` 注意区分。
    - 结构体指针/句柄必须用 `ptr` / `addr` / `pointer`，`cbSize` 用 `raw.sizeof(st)` 或按 `_PTR_SIZE` 计算，**禁止**写死 32 位 `int` 或硬编码 x64 字节数。
16. **GUI / `plus` / `web.view` 铁律**：
    - 设计器区域用 `/*DSG{{*/ ... /*}}*/` 包裹；
    - `plus` 与 GDI+ 颜色格式是 **`0xAARRGGBB`**（漏写高位 `FF`，例如 `0x2563EB`，会全透明不可见！）；
    - `web.view` 的 `wb.external` 回调内**禁止**同步调用 `wb.eval`/`wb.xcall`（死锁），请直接 `return` 给前端 `await`；
    - 严禁在 GUI 主线程长时间 `sleep()`（会卡死窗口关闭与消息响应），延时用 `winform.setTimeout(fn, ms)`，耗时任务用 `aio.spawn` 或 `thread.invoke`。
17. **多线程环境隔离**：`thread.create` / `thread.invoke` 启动的工作线程拥有独立 VM 环境，不能读取外层局部变量，所需库必须在线程函数内部重新 `import`，且跨线程传递普通表会丢失函数成员。
18. **原生函数优先铁律**：凡 DIT 内核或 `lib/aardio/` 已有原生函数，**严禁**拼 `osascript` / PowerShell / CMD 子进程、**严禁**裸加载 `kernel32.dll`/`user32.dll` 重复造轮子、**严禁**手写纯脚本解析器替代已有 C 内核能力（见第二部分）。

### 常见误写 vs 正确写法速查表

| AI 常见误写 | 正确写法 | 根因 |
|---|---|---|
| `arr[0]` | `arr[1]` | 1-based 下标 |
| `"a" + "b"` | `"a" ++ "b"` | `+` 仅用于数值加法 |
| `"line1\r\nline2"` | `'line1\r\nline2'` | 双引号不解析转义 |
| `var n = opt : 10;`（当 `opt=0` 合法） | `var n = opt !== null ? opt : 10;` | `0` 是假值，`:` 会覆盖 `0` |
| `for(i = 1, 10)` | `for(i = 1; 10; 1)` | 计数 `for` 用分号且含终点 |
| `for(item in string.split(s, ","))` | `var a = string.split(s, ","); for(i=1; #a; 1){ var item = a[i]; }` | `for..in` 对表需双变量 `k, v` |
| `table.insert(arr, v)` 想追加到末尾 | `table.push(arr, v)` | `table.insert` 默认插在第 1 位 |
| `table.sort(a, function(x,y){ return x<y })` | `table.sort(a, function(y){ return owner<y })` | 比较器 1 参，左值为 `owner` |
| `#dict == 0` | `!table.next(dict)` | `#` 只算连续数组部分 |
| `new MyClass(1)` | `MyClass(1)` | 无 `new` 关键字 |
| `class C { ctor(){ var x=1 }; get=function(){ return x } }` | `class C { ctor(){ this.x=1 }; get=function(){ return this.x } }` | `ctor` 内 `var` 对方法不可见 |
| `class Sub { ctor(){ this = Base() } }` | `class Sub { ctor(){ this = ..Base() } }` | `class` 内访问外层全局类需加 `..` |
| `obj@ = { __tostring = ... }` | `obj@ = { _tostring = ... }` | 元方法统一单下划线 |
| `string.split("a::b", "::")` | `string.splitLiteral("a::b", "::")` | `split` 按字符集而非字面子串 |
| `gdip.solidBrush(0x2563EB)` | `gdip.solidBrush(0xFF2563EB)` | ARGB 缺 `FF` 全透明 |
| 调 `osascript` / PowerShell 选目录 | `import fsys.dlg; fsys.dlg.openDir()` | 跨平台已原生对接 Win32 / Cocoa `NSOpenPanel` |
| 裸调 `raw.loadDll("kernel32.dll")` 查环境/PID | `string.getenv(k)` / `win32.getCurrentProcessId()` / `posix.getpid()` | 内置跨平台原生函数已覆盖 |
| `var u = eval(jsonStr)` | `import JSON; var u, err = JSON.tryParse(jsonStr)` | 安全 JSON 解析 |

---

## 第二部分：原生函数优先选型矩阵（Native-First）

写代码前，先按场景查本表；**优先使用左列 DIT 内核（零 `import`）或中列自研原生库，严禁右列绕路写法**：

| 业务场景 | 首选原生 API（跨平台 / 内核级） | 标准库封装（按需 `import`） | ❌ 严禁的绕路写法 |
|---|---|---|---|
| **文件 / 目录选择与保存对话框** | Windows Win32 / macOS Cocoa 自动后端 | `import fsys.dlg;` → `open` / `openDir` / `save` | ❌ 拼 `osascript` / PowerShell / VBScript |
| **消息弹窗 / 确认框** | Windows Win32 / macOS Cocoa 自动后端 | `import win;` → `win.msgbox` / `msgboxTest` / `msgboxErr` | ❌ `osascript display dialog` 或裸调 `MessageBoxW` |
| **跨平台桌面窗体 & 自绘控件** | 内核 `win32` / `macos.ui` 驱动 | `import win.ui;` → `win.form`、`plus`、`web.view`、`win.ui.agent` | ❌ 裸调 `CreateWindowEx` / `objc_msgSend` |
| **剪贴板 / 托盘 / 菜单** | Windows Win32 / macOS Cocoa 自动后端 | `import win.clip;` / `win.util.tray;` / `win.ui.menu;` | ❌ 外调 `pbcopy` / `clip.exe` |
| **高并发异步网络 / TCP / TLS / UDP** | **内核 `aio.*`**（IOCP / io_uring / epoll / kqueue + TLS） | `import hpsocket.*;`（基于 `aio`，零外部 DLL） | ❌ 阻塞循环 + `sleep` 或裸调 WinSock DLL |
| **HTTP/HTTPS 请求与解析** | **内核 `aio.parseHttpRequest/Response` / `buildHttp*Head`** | `import inet.http;` / `inet.whttp;` / `inet.httpFile;` | ❌ 外调 `curl` / PowerShell 或手写脆弱正则解析 HTTP 头 |
| **URL 解析与编码** | 纯 C / 跨平台标准库 | `import inet.url;` | ❌ 裸调仅 Windows 的 `Wininet.InternetCrackUrl` |
| **多核并发与线程安全共享** | **内核 `aio.workers` / `aio.cluster` + `sync.atomic/buffer/channel`** | `thread.create` / `invoke` / `invokeAndWait` / `lock` / `thread.works` | ❌ 通过临时文件在多进程间交换数据 |
| **密码学 / 哈希 / HMAC / AEAD / 随机** | **内核 `crypto.*`**（SHA/HMAC/AES-CTR/GCM/ChaCha20/X25519/Ed25519/CSPRNG） | `import crypt;` / `crypt.aes;` / `crypt.jwt;` / `crypt.hmac;` / `crypt.rsa;` | ❌ 手写纯脚本哈希/加密、用 `math.random` 生成密钥、找外部 OpenSSL DLL |
| **压缩 / 解压 / CRC32 / ZIP** | **内核 `__rt_zlib.*`**（Deflate/Inflate/CRC32/Adler32） | `import zlib;` / `zlib.zip;` / `zlib.unzip;` | ❌ 外调 `zip`/`unzip`/`tar`/`7z` 命令行 |
| **JSON 编解码** | — | `import JSON;` → `tryParse` / `stringify` / `load` / `save` | ❌ 用 `eval()` 解析 JSON 或手拼 JSON 字符串 |
| **路径 / 文件 / 目录操作** | **内核 `io.*`** + **`string.load` / `string.save`** + **`aio.readFile/writeFile`** | `import fsys;` → `enum` / `copy` / `move` / `delete` / `createDir` | ❌ 外调 `cmd /c dir` / `rm` / `cp` / 硬编码 `\` |
| **大循环高频字符串拼接** | `string.join(arr, sep)` | `import string.builder;` | ❌ 循环内数万次 `s ++= piece` |
| **Office 文档读写（xlsx/xls/docx/doc/pptx/ppt）** | — | `import fsys.excel;` / `fsys.word;` / `fsys.ppt;`（零 COM 跨平台） | ❌ 默认假设用户安装了 MS Office 并调 COM |
| **DNS / SSH / SFTP** | 基于内核 `aio` + `crypto` | `import dns;` / `import ssh;` / `import sftp;` | ❌ 外调 `nslookup` / `ssh` / `scp` 命令行 |
| **跨语言复用（Lua/JS/PHP/Teal/Starlark）** | **内核 `dit.eval` / `dit.runFile` / `shared`**（同 VM 零拷贝） | — | ❌ 起外部子进程序列化传参 |
| **进程 / 环境 / 时钟 / 打包资源** | `string.getenv`/`setenv`、`time.tick`/`stamp`、`win32.*`/`posix.*`、`bundle.*` | `import process.popen;` / `sys.info;` | ❌ 为拿 PID 或环境变量裸加载 `kernel32.dll` |

---

## 第三部分：完整 aardio 语言教程

### 3.1 基础约定与 7 种数据类型

| 类型名（`type(v)`） | 说明 | 真假值 | 字面量 / 示例 |
|---|---|---|---|
| `null` | 空值 / 未定义；给表键赋 `null` 即删除该键。 | **假** | `null` |
| `boolean` | 布尔逻辑值。 | `true` 真，`false` **假** | `true`、`false` |
| `number` | 双精度浮点数（支持整数、小数、十六进制、下划线、字符码）。 | `0` **假**，非 `0` 真 | `42`、`3.14`、`0xFF`、`1_000`、`'A'#`（65） |
| `string` | 不可变字节/UTF-8 文本串（可含任意二进制 `\0`）。 | **始终为真（含 `""`）** | `"C:\a\b"`、`'a\r\nb'` |
| `table` | 万能表：兼具数组、字典、对象、结构体、命名空间。 | **始终为真（含 `{}`）** | `{ 10, 20; name = "Tom" }`、`[1, 2, 3]`（纯数组） |
| `function` | 函数与闭包，支持多返回值与变参 `...`。 | **始终为真** | `function(x){ return x; }`、`lambda(x) x*2` |
| `pointer` / `cdata` | 原生指针、缓冲区与内置对象（`type(v)` 第 2 返回值为子类型，如 `"buffer"`、`"io.file"`、`"math.size64"`）。 | 非空为真 | `raw.buffer(16)`、`math.size64(1)`、`topointer(0x1000)` |

### 3.2 引号规则与转义字符

| 写法 | 是否解析转义 | 适用场景与细节 |
|---|---|---|
| `"..."` 双引号 | **不解析** | 路径（`"C:\Windows\System32"`）、模式串（`"\d+"`）；字面双引号连写 `""`。 |
| `'...'` 单引号 | **解析转义** | 换行 `'\r\n'`、制表 `'\t'`、反斜杠 `'\\'`、单引号 `'\''`、空字节 `'\0'`、十六进制 `'\x41'`、Unicode `'\u4E2D'`。 |
| `` `...` `` 反引号 | **不解析** | 等价于双引号原始串，内部可直接包含双引号与单引号，多行文本极方便。 |
| `/*...*/` 多行文本注释 | 注释 | 支持嵌套；`/*DSG{{*/ ... /*}}*/` 为窗体设计器专用区。 |
| `'A'#` | 字符码整数 | 直接编译为整数 `65`（无运行时开销）。 |

### 3.3 变量、常量、作用域与只读字段

```aardio
var a = 1;                  // 块级局部变量
var x, y = 10, 20;          // 并行多变量声明（不足补 null）
x, y = y, x;                // 并行交换（先求值右侧全部表达式）
var first, , third = fn();  // 中间空槽合法（禁止 var ,b 或 var a,,）
const LIMIT = 100;          // 局部只读常量（再次赋值报错）
var cfg = { _ver = 1 };     // 表中 `_` 或 `__` 开头普通字段首次赋值后只读
cfg.tmp = 1; cfg.tmp = null;// 赋 null 即删除键
```

### 3.4 运算符、优先级与 `dit` / `aau` 方言差异

| 分类 | 运算符 | 说明与示例 |
|---|---|---|
| **算术** | `+` `-` `*` `/` `%` `**` | 仅数值运算；`5 / 2 == 2.5`；`2 ** 10 == 1024`。 |
| **字符串与长度** | `++` `#` | `++` 自动转文本拼接且忽略 `null`；`#"abc" == 3`（字节数），`#{10,20} == 2`（连续数组长）。（前后带空白的 `a .. b` 兼容官方但推荐统一写 `++`）。 |
| **赋值与自增** | `=` `+=` `-=` `*=` `/=` `%=` `++=` `++a` `a++` `--a` `a--` | 复合原地更新与前置/后置自增减。 |
| **比较** | `==` `!=` `===` `!==` `<` `<=` `>` `>=` | `==` 严格类型相等（`0 == false` 为 `false`，`"1" == 1` 为 `false`）；`===` 不触发 `_eq` 元方法。 |
| **逻辑与缺省** | `&&` / `and`、`||` / `or`、`!` / `not`、`:` | 短路返回操作数本身；`a : b` 在 `a` 为 `false`/`null`/`0` 时取 `b`。 |
| **三元条件** | `cond ? a : b` / `cond ? a` | **⚠ 方言敏感**：见下方方言对比表。 |
| **位运算（32位）** | `&` `|` `^` `~` `<<` `>>` `>>>` | `(-1) >>> 0 == 4294967295`（无符号右移转 uint32）。 |

**优先级（高 → 低）**：`() [] . @` → `# ! not ~ 一元- ++ --` → `**` → `* / %` → `+ -` → `++` → `<< >> >>>` → `< <= > >=` → `== != === !==` → `&` → `^` → `|` → `&&/and` → `||/or` → `:` → `? :` → 赋值 `=`。

**三元运算符 `dit`（默认） vs `aau`（官方方言）精确差异**：
- **默认 `dit` 模式**：标准三元——`true ? false : 3 => false`、`true ? 0 : 3 => 0`、`true ? null : 3 => null`、`false ? 1 => null`。
- **官方 `aau` 模式**：伪三元 `(cond and a) : b`——`true ? false : 3 => 3`、`true ? 0 : 3 => 3`、`true ? null : 3 => 3`、`true ? "" : 3 => ""`、`false ? 1 => false`、`0 ? 1 => 0`。

### 3.5 条件分支与 3 种循环

```aardio
// 1. if / elseif / else
if(score >= 90) { grade = "A"; }
elseif(score >= 60) { grade = "P"; }
else { grade = "F"; }

// 2. select / case（命中后自动退出，无需 break；逗号多值，分号范围）
select(code) {
    case 200, 201, 204 { status = "ok"; }
    case 400; 499      { status = "client_err"; }
    else               { status = "other"; }
}

// 3. 计数 for（分号分隔，闭区间包含终点，步长省略默认 1）
for(i = 1; 10; 1) { if(i == 5) continue; }
for(i = 10; 1; -2) { /* 递减 */ }

// 4. 表遍历 for(k, v in tbl)（字典顺序不保证；数组按序请用计数 for）
for(k, v in { a = 1; b = 2 }) { io.print(k, v); }

// 5. 迭代器 for(x in iter)（迭代至返回 null 结束）
for(num in string.gmatch("a1 b22 c333", "\d+")) { io.print(num); }

// 6. while / do..while / 多层跳出 break N
while(cond) { ... }
do { ... } while(cond);
```

### 3.6 函数、lambda、多返回值、空槽、变参与 `owner`

```aardio
// 常规函数与默认参数（仅支持 true/false/null/数字/字符串字面量）
var div = function(a, b = 1) {
    if(b == 0) return null, "除数为 0";
    return math.floor(a / b), a % b;
};
var q, r = div(10, 3);       // q=3, r=1
var all = { div(10, 3) };    // { 3, 1 }
var onlyFirst = (div(10, 3));// 3

// lambda 单表达式匿名函数
var dbl = lambda(x) x * 2;

// 变参 ...
var sumAll = function(head, ...) {
    var rest = { ... };
    var s = head : 0;
    for(i = 1; #rest; 1) s += rest[i];
    return s;
};

// owner 隐式接收者
var obj = { name = "DIT"; say = function(p){ return p ++ ":" ++ owner.name; } };
obj.say("Hi");               // "Hi:DIT"（通过点号调用自动绑定 owner）
var fn = obj.say;
invoke(fn, obj, "Hi");       // 拆出函数后显式绑定 owner（直接 fn() 时 owner 为 null）
```

### 3.7 表、类（`class` / `ctor` / `this`）、继承与元表（`@`）

```aardio
class Base {
    ctor(name) {
        if(!name) return null, "name required"; // ctor 显式 return 取代默认 this
        this.name = name;                       // ⚠ 必须挂 this，var 局部变量方法看不到！
    };
    greet = function() { return "Hi " ++ this.name; };
}

class Worker {
    ctor(name, role) {
        this = ..Base(name);                    // ⚠ class 内访问外层类必须加 .. 前缀
        this.role = role;
    };
    info = function() { return this.greet() ++ " (" ++ this.role ++ ")"; };
}

var w = Worker("Ada", "Dev");                   // 实例化不写 new
```

**常用元方法（全部单下划线，通过 `obj@ = meta` 或 `{ ...; @meta }` 绑定）**：

| 元方法 | 签名 / 类型 | 触发时机 |
|---|---|---|
| `_get` | `table` 或 `function(k, ownerCall)` | 读不存在的键（设表为原型委托；函数内 `owner` 为对象本身）。 |
| `_set` | `function(k, v, ownerAttr)` | 写属性拦截（校验、派生写入或只读保护）。 |
| `_tostring` | `function()` | `tostring(o)`、`io.print(o)`、`++` 拼接。 |
| `_tonumber` | `function()` | `tonumber(o)`。 |
| `_topointer` | `function()` | `topointer(o)` 或传给 FFI 指针参数。 |
| `_call` | `function(...)` | `o(...)` 将表当函数调用。 |
| `_add`/`_sub`/`_mul`/`_div`/`_mod`/`_pow` | `function(b)` | 二元算术运算（左操作数 `owner`，右操作数 `b`）。 |
| `_unm` | `function()` | 一元取负 `-o`。 |
| `_concat` | `function(b)` | `++` 拼接重载。 |
| `_eq` / `_lt` / `_le` | `function(b)` | `==`、`<`、`<=` 比较重载。 |
| `_gc` | `function()` | GC 回收析构（推荐使用 `table.gc(o, fn)` 注册，零键污染）。 |
| `_readonly` | `boolean`（默认 `true`） | 设为 `false` 可关闭表内 `_` 开头字段的只读保护。 |

### 3.8 命名空间、`import`、`self`、`..` 与 `try / catch`（含方言开关）

```aardio
import JSON;                                    // 导入 lib/aardio/JSON/_.aardio 到全局 JSON
namespace myPkg {
    ver = "2.0";                                // 挂到 myPkg.ver
    dump = function(x) {
        return ..JSON.stringify({ v = self.ver; x = x }); // self=当前命名空间，..=全局根
    };
}
```

**`try / catch` 与 `aau` 官方方言开关**：

| 启用方式 | 作用范围与优先级 | 示例 |
|---|---|---|
| **文件头注释指令** | **最高优先级**（仅当前文件；可覆盖全局/VM 方言） | `// @dialect aau`、`// @aau`、`/* @dialect aau */`；切回默认用 `// @dialect dit` |
| **`dit.dialect(mode)`** | 置首条语句时**编译期立即对当前文件生效**；运行期修改当前 VM，后续 `import`/`loadcode`/`eval`/`thread.create` 全部继承 | `dit.dialect("aau");` / `dit.dialect("dit");` / `dit.dialect()`（查询） |
| **CLI 参数 / 环境变量** | 进程启动默认方言（被所有新建 VM 继承） | `dit --dialect aau run main.aardio` 或 `DIT_DIALECT=aau` |

```aardio
// 默认 dit 模式：try 内 return 直接返回外层函数
var fDit = function() {
    try { return "from-try"; } catch(e) {}
    return "after-try";
}; // => "from-try"

// @dialect aau 模式：try/catch 为独立闭包，return 仅退出当前块
// 写跨方言通用代码时推荐用外层变量接收：
var fPortable = function() {
    var res;
    try { res = "ok"; } catch(e) { res = "err:" ++ tostring(e); }
    return res;
};
```

### 3.9 跨平台桌面 GUI（`win.form` / `plus` / `web.view`）与并发要点

```aardio
import win.ui;
/*DSG{{*/
var winform = win.form(text="跨平台窗体"; right=440; bottom=260)
winform.add(
edName={cls="edit"; text="DIT"; left=24; top=24; right=300; bottom=54};
btnGo={cls="plus"; text="确定"; left=316; top=24; right=416; bottom=54; bgcolor=0xFF2563EB; color=0xFFFFFFFF; border={radius=6}};
)
/*}}*/
winform.btnGo.oncommand = function() {
    winform.msgbox("你好: " ++ winform.edName.text);
};
winform.show();
win.loopMessage();
```

- **Windows & macOS 一套代码**：`win.form`、`plus`、`web.view`、`fsys.dlg`、`win.msgbox` 在 Windows 走 Win32/GDI+/WebView2，在 macOS 走原生 Cocoa/CoreGraphics/WKWebView。
- **`web.view` 防死锁规则**：在 `wb.external = { fn = function(a){ ... } }` 内部，只做计算/原生调用并直接 `return` 返回给前端 `await aardio.fn(a)`，**绝不要在回调内同步调用 `wb.eval`/`wb.xcall`**。
- **不阻塞 UI 线程**：耗时 IO/网络放 `aio.spawn` 或 `thread.invoke`，定时刷新用 `winform.setTimeout` / `setInterval`。

---

## 第四部分：完整核心函数参考（入参 / 出参·副作用 / 返回值）

> **表格图例**：`[必需]` 必传参数；`[可选=默认值]` 可省略参数；**⚠** 表示原地修改入参或存在重要副作用/资源释放要求。

---

### 4.1 DIT 跨语言原生内核（无需 `import`）

#### 4.1.1 跨语言桥接（`dit` / `shared`）

| 函数 / 对象 | 入参 | 出参 / 副作用 | 返回值 |
|---|---|---|---|
| `dit.eval(lang, code)` | `lang`[必需, string]: `"aardio"`/`"lua"`/`"lua54"`/`"teal"`/`"starlark"`/`"js"`/`"php"`；`code`[必需, string]: 源码 | 在当前同一 VM 中执行目标语言代码（可读写 `shared`） | 成功：目标脚本返回值；失败：抛出异常 |
| `dit.runFile(lang, path)` | `lang`[必需, string]: 语言名；`path`[必需, string]: 脚本文件路径 | 读取并执行文件，共享同一 VM 状态 | 成功：文件返回值；失败：抛出异常 |
| `dit.langs()` | 无 | 无 | 已注册语言名数组（如 `{"aardio","lua","lua54","teal","starlark","js","php"}`） |
| `dit.dialect([mode])` | `mode`[可选, string/bool]: `"aau"`/`"aardio-aau"`/`true` 或 `"dit"`/`"default"`/`false`；省略则仅查询 | 传入 `mode` 时修改当前 VM 的 `aardio_dialect_aau`（置文件首句时同时控制当前文件编译方言） | 当前方言字符串：`"aau"` 或 `"dit"` |
| `shared`（全局表） | 键值读写 `shared.k = v` | 同 VM 全语言零拷贝共享（支持标量、表、函数；PHP 用 `dit_shared()`） | 对应存储值 |

#### 4.1.2 跨线程无锁同步（`sync.*`）

| 函数 / 方法 | 入参 | 出参 / 副作用 | 返回值 |
|---|---|---|---|
| `sync.atomic(name [, init=0])` | `name`[必需, string]: 全局原子变量名；`init`[可选, int64]: 首次创建初值 | 跨 OS 线程共享命名 64 位原子整数 | `atomic` 对象：`.get()`→int64、`.set(v)`→旧/新值、`.add(d)`→新值、`.sub(d)`→新值、`.cas(exp, val)`→bool |
| `sync.buffer(name [, size])` | `name`[必需, string]；`size`[可选, int]: 首次创建字节大小 | 跨 OS 线程共享内存缓冲（⚠ `.write`/`.writeI64` 原地写） | `buffer` 对象：`.len()`→int、`.read(off, n)`→string、`.write(off, s)`→int、`.readI64(off)`→int64、`.writeI64(off, v)`→bool、`.ptr()`→pointer |
| `sync.channel(name [, cap=64])` | `name`[必需, string]；`cap`[可选, int]: 队列容量 | 跨 OS 线程阻塞/非阻塞消息队列 | `channel` 对象：`.send(v)`→bool、`.trySend(v)`→bool、`.recv([ms])`→`val, ok`、`.tryRecv()`→`val, ok`、`.len()`→int、`.close()`→null |
| `sync.stats()` | 无 | 无 | 共享池统计表 `{ blob_hits; blob_misses; blob_bytes_saved; code_hits; code_misses }` |

#### 4.1.3 跨平台 Proactor 异步 IO 与多核池（`aio.*`）

| 函数 | 入参 | 出参 / 副作用 | 返回值 |
|---|---|---|---|
| `aio.backend()` | 无 | 无 | 后端名：`"iocp"` / `"io_uring"` / `"epoll"` / `"kqueue"` |
| `aio.tlsBackend()` | 无 | 无 | TLS 后端名：`"schannel"` / `"openssl"` |
| `aio.tlsContext([opts])` | `opts`[可选, table]: `{ cert; key; ca; alpn; verify }` | 创建可复用的 TLS 上下文对象 | TLS 上下文句柄 |
| `aio.spawn(fn)` | `fn`[必需, function]: 异步纤程体 | 注册并调度异步纤程 | 纤程任务句柄 / `true` |
| `aio.run()` | 无 | 运行事件循环直至所有任务完成 | 完成状态布尔值 |
| `aio.poll([timeoutMs=0])` | `timeoutMs`[可选, int]: 单次轮询最大等待毫秒 | 驱动一次事件循环完成队列 | 本轮处理的事件数（int） |
| `aio.pending()` | 无 | 无 | 当前挂起的异步 IO / 纤程数量（int） |
| `aio.sleep(ms)` | `ms`[必需, int]: 休眠毫秒 | 异步挂起当前纤程（不阻塞事件循环） | `true` / `null` |
| `aio.listen(host, port [, opts])` | `host`[必需, string]；`port`[必需, int]（`0` 随机端口）；`opts`[可选, table] | 绑定监听 TCP 端口（⚠ 用完调 `.close()`） | TCP 服务端对象：`.accept()`→conn、`.port()`→int、`.localAddr()`→string、`.close()` |
| `aio.connect(host, port [, opts])` | `host`[必需, string]；`port`[必需, int]；`opts`[可选, table]: `{ timeoutMs; tls; serverName; verify }` | 建立异步 TCP/TLS 连接（⚠ 用完调 `.close()`） | 连接对象：`.send(s)`→int、`.recv([n])`→string/null、`.sendPack(s)`、`.recvPack()`、`.startTls(host [, opts])`→bool、`.remoteAddr()`、`.localAddr()`、`.close()` |
| `aio.udpBind(host, port)` | `host`[必需, string]；`port`[必需, int] | 绑定异步 UDP 套接字（⚠ 用完调 `.close()`） | UDP 对象：`.sendTo(s, host, port)`→int、`.recvFrom([n])`→`data, host, port`、`.port()`、`.localAddr()`、`.close()` |
| `aio.readFile(path)` | `path`[必需, string] | 异步读盘 | 成功：文件字节串；失败：`null, err` |
| `aio.writeFile(path, data)` | `path`[必需, string]；`data`[必需, string/buffer] | 异步覆盖写盘 | 成功：写入字节数 / `true`；失败：`null, err` |
| `aio.workers(n, lang, code [, arg])` | `n`[必需, int]: 线程数；`lang`[必需, string]；`code`[必需, string]；`arg`[可选, any] | 启动 `n` 个 OS 原生线程并行跑代码（每线程注入 `WORKER_ID`、`WORKER_ARG`） | 各线程返回值数组（1..n） |
| `aio.cluster(n, host, port, lang, code [, backlog])` | `n`[必需, int]；`host`；`port`；`lang`；`code`；`backlog`[可选, int] | 单端口多 Proactor 集群（每 Worker 注入 `WORKER_ID`/`WORKER_COUNT`/`WORKER_PORT`/`WORKER_SRV`）；⚠ 用完 `.stop()` | 集群句柄：`.port()`、`.localAddr()`、`.workers()`、`.stop()` |
| `aio.parseHttpRequest(buf)` | `buf`[必需, string]: 原始 HTTP 请求字节 | 无（原生 C 单遍零正则解析） | 成功：`reqTable{ method; path; version; headers; contentLength; keepAlive; isUpgrade; isChunked }, bodyOffset`（1-based）；不完整返回 `null` |
| `aio.parseHttpResponse(buf)` | `buf`[必需, string]: 原始 HTTP 响应字节 | 无 | 成功：`statusCode, reason, headers, bodyOffset, contentLength, isChunked, keepAlive`；不完整返回 `null` |
| `aio.buildHttpResponseHead(code, reason, hdrs, contentLen, keepAlive)` | `code`[int]；`reason`[string]；`hdrs`[table/null]；`contentLen`[int/-1]；`keepAlive`[bool] | 无 | 拼装好的 HTTP/1.1 响应头字节串（含末尾 `\r\n\r\n`） |
| `aio.buildHttpRequestHead(method, path, hdrs, defHdrs, hostPort, contentLen, keepAlive, ua)` | 请求方法、路径、请求头表、默认头表、`Host`、正文长度、keepAlive、User-Agent | 无 | 拼装好的 HTTP/1.1 请求头字节串 |
| `aio.parseClientHello(buf)` | `buf`[必需, string]: TLS ClientHello 字节 | 无 | 成功：解析表 `{ sni; alpn; version }`；否则 `null` |

#### 4.1.4 跨平台内置密码学与压缩/打包内核（`crypto.*` / `__rt_zlib.*` / `bundle.*`）

| 函数 | 入参 | 出参 / 副作用 | 返回值 |
|---|---|---|---|
| `crypto.randomBytes(n)` | `n`[必需, int]: 字节数 | 读取 OS CSPRNG | 长度为 `n` 的加密安全随机字节串 |
| `crypto.constEq(a, b)` | `a, b`[必需, string] | 无（常量时间防时序攻击） | 布尔值 |
| `crypto.xorMask(data, mask)` | `data`[必需, string]；`mask`[必需, string] | 无（4 字节 WebSocket 掩码走 32 位批处理） | 异或后的字节串 |
| `crypto.md5 / sha1 / sha256 / sha512(data [, asHex=false])` | `data`[必需, string]；`asHex`[可选, bool] | 无 | `asHex=true` 返回小写十六进制串，否则返回原始二进制摘要 |
| `crypto.hmac(algo, key, data [, asHex=false])` | `algo`[必需]: `"md5"`/`"sha1"`/`"sha256"`/`"sha512"`；`key`；`data`；`asHex`[可选] | 无 | HMAC 摘要串 |
| `crypto.aesCtr(key, iv16, data)` | `key`[16/24/32B]；`iv16`[16B]；`data`[string] | 无 | `outBytes, nextIv16` |
| `crypto.aesGcmSeal(key, iv12, aad, pt)` | `key`[16/24/32B]；`iv12`[12B]；`aad`[string]；`pt`[string] | 无 | `ciphertext, tag16` |
| `crypto.aesGcmOpen(key, iv12, aad, ct, tag16)` | 密钥、12B IV、AAD、密文、16B 标签 | 无 | 成功：明文；认证失败/篡改：`null` |
| `crypto.chacha20(k32, nonce12, counter, data)` | 32B 密钥、12B nonce、初始计数、数据 | 无 | 加/解密结果字节串 |
| `crypto.poly1305(k32, data)` | 32B 一次性密钥、消息 | 无 | 16B 认证标签 |
| `crypto.chacha20Poly1305Seal / Open(...)` | `Seal(k32, nonce12, aad, pt)` / `Open(k32, nonce12, aad, ct, tag16)` | 无 | `Seal`→`ct, tag16`；`Open`→`pt` 或 `null` |
| `crypto.sshChaChaEncrypt / DecryptLen / DecryptPayload` | OpenSSH `chacha20-poly1305@openssh.com` 64B 密钥、包序号、负载 | 无 | 分段加密/长度解密/负载解密验证结果 |
| `crypto.x25519Keypair([priv32])` / `crypto.x25519(sk32, peerPk32)` | 可选 32B 私钥 / 本方私钥+对方公钥 | 无 | `Keypair`→`sk32, pk32`；`x25519`→32B 共享密钥 |
| `crypto.ed25519Keypair([seed32])` / `Sign(sk, msg)` / `Verify(pk32, msg, sig64)` | 32B 种子 / 私钥+消息 / 公钥+消息+64B 签名 | 无 | `Keypair`→`sk, pk32`；`Sign`→`sig64`；`Verify`→bool |
| `crypto.bcryptPbkdf(pass, salt, rounds, outLen)` | 口令、盐、轮数、输出字节数 | 无 | 派生密钥字节串 |
| `crypto.modPow(baseBe, expBe, modBe)` | 大端无符号大整数字节串 | 无 | `(base^exp) mod mod` 大端字节串 |
| `__rt_zlib.crc32 / crc32Int / adler32(data [, init])` | `data`[string]；`init`[可选, uint32] | 无 | 无符号校验整数（`crc32Int` 返回有符号 int32） |
| `__rt_zlib.deflateRaw(data [, level=6])` / `inflateRaw(data)` | `data`[string]；`level`[1..9] | 无 | 原始 RFC1951 压缩/解压字节串（失败返回 `null, err`） |
| `bundle.*`（独立打包运行时非 `null`） | `info()` / `exists(p)` / `read(p)` / `list([prefix])` / `extract(p, dst)` / `loadDll(p)` / `exec(p [, lang])` | `extract` 写磁盘；`loadDll` 内存加载 DLL | 打包包元信息 / 布尔 / 字节串 / 文件列表 / DLL 对象 / 执行返回值 |

#### 4.1.5 平台内核模块（`win32` / `posix` / `macos`）

| 模块 | 全量函数原型（跨平台均先用 `.available()` 探测） | 说明 |
|---|---|---|
| **`win32`** | `available()`、`getCurrentProcessId()`、`getCurrentThreadId()`、`getTickCount64()`、`getLastError()`、`setLastError(code)`、`getEnv(k)`、`setEnv(k, v)`、`getModuleFileName()`、`getSystemMetrics(idx)`、`pumpMessages([max])`、`setPrivilege(name, en)` | 非 Windows 下除 `available()==false` 外返回 `E_UNSUPPORTED_PLATFORM` |
| **`posix`** | `available()`、`getpid()`、`getppid()`、`getuid()`、`getEnv(k)`、`setEnv(k, v)`、`uname()`→`{sysname;nodename;release;version;machine}`、`dlopen(path [, flags])`、`dlsym(h, sym)`、`dlclose(h)`、`strerror(code)` | Linux / macOS 可用 |
| **`macos`** | `available()`、`setEventCallback(fn)`、子表 `ui.*` / `webview.*` / `dlg.*` / `menu.*` / `clip.*` / `gfx.*` / `tray.*` / `http.*` | 供 `win.backend.macos.*` 统一封装；业务代码直接 `import win.ui` / `fsys.dlg` |

---

### 4.2 全局内置函数与只读常量（Global，无需 `import`）

| 函数原型 | 入参 | 出参 / 副作用 | 返回值 |
|---|---|---|---|
| `type(val)` | `val`[必需, any] | 无 | 1~2 个字符串：`基本类型 [, 原生子类型]`；另附静态方法 `type.isString(v)`、`type.callable(v)`、`type.isFile(v)`、`type.isWindow(h)`、`type.eq(a, b)`、`type.rget(idx, ...)` |
| `tostring(val [, radix=10])` | `val`[必需]；`radix`[可选, 2..36] | 无（触发 `_tostring` 元方法） | 字符串 |
| `tonumber(val [, radix=10])` | `val`[必需]；`radix`[可选, 2..36] | 无（触发 `_tonumber`；`true`→`1`，`false`→`0`） | 成功：`数值, 消耗字符数`；失败：`null` |
| `topointer(val)` | `val`[必需]: 地址整数/指针/含 `_topointer` 对象 | 无 | 非零返回 `pointer`；0 或失败返回 `null` |
| `print(...)` | 可变参数 | 写入 stdout（与 `io.print` 同效） | `null` |
| `errput(msg)` | `msg`[必需, string] | 写入 stderr | `null` |
| `pcall(fn [, arg1, ...])` | `fn`[必需, function]；后续为 `fn` 实参（**不传 `owner`**） | 取决于 `fn`；拦截异常 | 成功：`true, ret1, ...`；失败：`false, errMsg` |
| `call(fn, ownerObj [, arg1, ...])` | `fn`[必需]；`ownerObj`[必需, 可 `null`]；后续为实参 | 取决于 `fn`；绑定 `owner` 并拦截异常 | 成功：`true, ret1, ...`；失败：`false, errMsg` |
| `callex(errFn, fn, ownerObj [, ...])` | `errFn`[错误处理函数]；`fn`；`ownerObj`；实参 | 异常时先调 `errFn(err)` | 成功：`true, ret...`；失败：`false, errFn返回值` |
| `invoke(fn, ownerObj [, arg1, ...])` | `fn`[必需]；`ownerObj`[必需]；实参 | 绑定 `owner` 直接调用（**不拦截异常**） | 直接返回 `fn` 的全部返回值 |
| `eval(expr)` | `expr`[必需, string]: 合法 aardio 表达式 | 读共享全局、写隔离临时表 | 表达式求值结果（语法/运行错抛异常） |
| `loadcode(codeOrPath)` | `codeOrPath`[必需, string]: 源码/文件路径/`.aau` 二进制 | 仅编译不执行 | 成功：可调用函数；失败：`null, errMsg` |
| `loadcodex(codeOrPath [, ...])` | 同上 + 透传给脚本的实参 | 编译并立即执行 | 脚本返回值（失败抛异常） |
| `dumpcode(fn)` | `fn`[必需, function] | 无 | 序列化后的字节码二进制串（可传给 `loadcode`） |
| `import(modName)` | `modName`[必需, string] | 加载模块并绑定到命名空间 | 模块表或 `null` |
| `error(msg [, level=1])` | `msg`[必需]；`level`[可选]: `1` 当前函数、`2` 调用方、`0` 无位置头 | 中断当前调用栈 | 不返回 |
| `assert(cond [, msg, ...])` | `cond`[必需]；`msg`[可选]；附加参数 | `cond` 为假时抛出错误 | `cond` 为真时原样返回全部参数 |
| `assert2(level, cond [, msg])` | `level`[报错层级]；`cond`；`msg` | `cond` 为假时按指定层级抛错 | `cond` 为真时返回 `cond, msg` |
| `assertf(cond, fmt, ...)` | `cond`；`string.format` 模板与参数 | `cond` 为假时格式化抛错 | `cond` 为真时返回 `cond` |
| `rget(idx, ...)` | `idx`[必需, int]: 1-based 起始序号（负数为倒数）；后续为多值 | 无 | 从第 `idx` 个起的全部剩余值 |
| `switch(val, caseTable)` / `reduce(arr, fn [, init])` | 多分支表分派 / 数组归约 | 无 | 命中分支结果 / 归约结果 |
| `collectgarbage([opt="collect"])` | `opt`[可选]: `"collect"` / `"count"` | 触发 GC 或查询内存 | `"count"` 返回当前堆 KB 数 |
| `sleep(ms)` | `ms`[必需, int]: 毫秒 | ⚠ 阻塞当前 OS 线程 | `null` |
| `lasterr([errCode, op, mod])` | 均可选（省略取最近一次 Win32 错误） | 无 | `错误描述文本, 错误码` |
| `setlocale(category [, locale])` | `category`[string]: `"all"`/`"collate"`/`"ctype"`/`"time"` 等；`locale`[可选] | 修改或查询 C locale | 当前 locale 字符串 |
| `setprivilege(name, enable)` | Windows 特权名（如 `"SeDebugPrivilege"`）、布尔开关 | 修改当前进程令牌特权（仅 Windows） | 布尔值 |
| `execute(cmd)` | `cmd`[必需, string] | 执行系统命令（⚠ 阻塞且可能闪黑窗，捕获输出优先用 `process.popen`） | 退出码 |
| `gcdata(metaTable)` | `metaTable`[必需, table]: 含 `_gc` 等元方法 | 创建受 GC 托管的轻量代理对象 | `userdata` 对象 |
| `subscribe(name, fn [, before])` / `publish(name, ...)` | 事件主题名、回调、参数 | 进程内发布/订阅消息总线 | `subscribe` 返回退订函数；`publish` 返回最后一个回调结果 |
| **位宏与几何构造器** | `LOBYTE(w)` / `HIBYTE(w)` / `LOWORD(dw)` / `HIWORD(dw)` / `MAKEWORD(lo,hi)` / `MAKELONG(lo,hi)` / `POINT(x,y)` / `SIZE(cx,cy)` / `RECT(l,t,r,b)` / `RECT2(x,y,cx,cy)` / `OffsetRect(rc,dx,dy)` / `FILETIME()` | 无（`OffsetRect` 原地偏移 `rc`） | 对应数值或结构体实例 |
| **内置只读常量** | `_OS`（`"windows"`/`"macos"`/`"linux"`）、`_ARCH`（`"x64"`/`"x86"`/`"arm64"`）、`_PTR_SIZE`（`8`/`4`）、`_WIN_64`、`_MACOS`、`_WIN10_LATER`、`_WIN11_LATER`、`_LANG`、`_AARDIO_VERSION`、`_CMDLINE`、`_ARGV`、`global` | 只读 | 对应运行环境信息 |

---

### 4.3 字符串库（`string.*` 全量，无需 `import`）

> 所有字符串均不可变，不修改原串；下标 1-based，负数从末尾倒数；处理 UTF-8 中文字符计数传 `chars = true`。

**模式匹配符号速查**（用于 `find`/`match`/`gmatch`/`replace`/`search`/`gfind`）：
`\d` 数字、`\w` 字母数字下划线、`\s` 空白、`\a` 字母、`\x` 十六进制（大写 `\D`/`\W`/`\S`/`\A` 取反）；`.` 任意单字符；`+`/`*`/`?`/`*?` 量词；`^` 开头、`$` 结尾；`(...)` 捕获组（`replace` 中用 `\1`..`\9` 引用）；`[abc]`/`[^abc]` 字符集；`\` 转义特殊符号（双引号中只需写一个 `\`）。

| 函数原型 | 入参 | 出参 / 副作用 | 返回值 |
|---|---|---|---|
| `string.len(s)` | `s`[必需, string] | 无 | UTF-8 字符数（字节数用 `#s`） |
| `string.left(s, n [, chars=false])` | `s`；`n`[int, 负数为从尾保留]；`chars`[可选, bool] | 无 | 左侧子串 |
| `string.right(s, n [, chars=false])` | `s`；`n`[int]；`chars`[可选, bool] | 无 | 右侧子串 |
| `string.slice(s, i [, j=-1, chars=false])` / `sub` | `s`；`i`[起点]；`j`[终点, 闭区间]；`chars`[可选] | 无 | 区间子串 |
| `string.charAt(s, idx)` / `charCodeAt(s, idx)` | `s`；`idx`[1-based] | 无 | 第 `idx` 个 UTF-8 字符 / 其码点整数 |
| `string.indexOf(s, sub [, start=1])` / `lastIndexOf(s, sub [, start])` | `s`；`sub`[纯字面串, 不解析模式]；`start`[可选] | 无 | 首次/末次命中起始位置（1-based），未找到返回 `null` |
| `string.indexAny(s, chars [, start=1])` / `lastIndexAny` / `findAny` | `s`；`chars`[任意单字符集合]；`start`[可选] | 无 | 首次/末次命中位置，未命中返回 `null` |
| `string.startsWith(s, prefix [, ci=false])` / `startWith` | `s`；`prefix`；`ci`[忽略大小写] | 无 | 布尔值 |
| `string.endsWith(s, suffix [, ci=false])` / `endWith` | `s`；`suffix`；`ci`[忽略大小写] | 无 | 布尔值 |
| `string.cmp(a, b [, len])` / `cmpi(a, b [, len])` / `collate(a, b [, ci])` | 两字符串；可选最大比较长或忽略大小写 | 无 | `0` 相等、`<0` 小于、`>0` 大于（`collate` 按系统区域排序） |
| `string.find(s, pat [, init=1, plain=false])` | `s`；`pat`[模式串]；`init`；`plain`[true 按纯文本] | 无 | 命中：`startIdx, endIdx [, 捕获1, ...]`；未命中：`null` |
| `string.findLiteral(s, sub [, init=1])` | `s`；`sub`[纯文本]；`init` | 无 | `startIdx, endIdx` 或 `null` |
| `string.match(s, pat [, init=1])` / `search` | `s`；`pat`；`init` | 无 | 有捕获组返回各捕获组，否则返回整段匹配串；未命中返回 `null` |
| `string.gmatch(s, pat)` / `gfind(s, pat)` | `s`；`pat` | 无 | 迭代器函数，供 `for(a, b in string.gmatch(...))` 使用 |
| `string.matches(s, pat)` / `matchAll(s, pat)` | `s`；`pat` | 无 | 全部匹配项构成的二维/一维数组 |
| `string.cmpMatch(s, pat)` | `s`；`pat` | 无 | 精准等值或模式匹配布尔值 |
| `string.replace(s, pat, repl [, count])` | `s`；`pat`；`repl`[string/table/function]；`count`[最大次数] | 无 | `新字符串, 实际替换次数` |
| `string.replaceLiteral(s, old, new [, count])` | 纯文本替换（不解析模式符号） | 无 | `新字符串, 实际替换次数` |
| `string.replaceUnmatched(s, pat, fn)` / `reduceReplace(s, pat, fn)` | 未匹配段替换 / 循环递归替换 | 无 | 替换后字符串 |
| `string.repline(s, pat, repl)` | 逐行正则替换 | 无 | 新字符串 |
| `string.split(s [, sepChars, limit])` | `s`；`sepChars`[字符集合! 默认空白]；`limit`[最大段数] | 无 | 拆分后的字符串数组 |
| `string.splitLiteral(s, sep [, limit])` / `splitEx(s, pat [, limit])` | `splitLiteral` 按**完整固定子串**拆；`splitEx` 按模式串拆 | 无 | 拆分后的字符串数组 |
| `string.join(arr [, sep=""])` | `arr`[字符串数组]；`sep`[分隔符] | 无 | 拼接后的字符串 |
| `string.concat(...)` / `concatUtf16(...)` | 多个字符串（忽略 `null`） | 无 | 拼接后的字符串 |
| `string.trim(s [, chars])` / `trimLeft` / `trimRight` | `s`；`chars`[可选, 默认空白字符集] | 无 | 裁剪后的新字符串 |
| `string.upper(s)` / `lower(s)` / `reverse(s)` / `repeat(s, n)` | 源串 / 重复次数 `n` | 无 | 转换后的新字符串 |
| `string.crlf(s [, nl='\r\n'])` / `removeBom(s)` | 统一换行符 / 去除 UTF-8 BOM | 无 | 新字符串 |
| `string.lines(s [, delim, pat])` / `each(s, pat)` / `eachChar(s)` | 逐行 / 逐模式 / 逐 UTF-8 字符迭代 | 无 | 迭代器函数 |
| `string.map(s, fn)` / `reduce(s, fn, init)` | 按字符映射/归约 | 无 | 映射/归约结果 |
| `string.format(fmt, ...)` | C 风格格式串（支持 `%s %d %u %x %X %b %f %g %q %%`）与实参 | 无 | 格式化后的字符串 |
| `string.pack(b1, ...)` / `char(...)` / `fromCharCode(...)` | 字节整数序列 / Unicode 码点序列 | 无 | 字节串 / UTF-8 串 |
| `string.unpack(s [, i=1, j=i])` / `byte` / `bytes(s)` | 字符串与起止字节位 | 无 | `unpack`/`byte` 返回多个字节整数；`bytes` 返回字节数组 |
| `string.str(s)` | 含 `\0` 的缓冲串 | 无 | 截断到首个 `\0` 之前的 C 字符串 |
| `string.hex(s [, sep=""])` / `unhex(s [, sep=""])` | 原始字节 ↔ 十六进制串互转 | 无 | 编码/解码后的字符串 |
| `string.escape(s)` / `unescape(s)` / `escapePattern(s)` | 转义/反转义；`escapePattern` 转义全部模式元字符 | 无 | 处理后的字符串 |
| `string.toUtf16(s [, cp=65001])` / `fromUtf16(s [, cp=65001])` / `fromUtf16If(s)` | UTF-8 ↔ UTF-16LE 互转（兼容别名 `toUnicode`/`fromUnicode`） | 无 | 转换后的字符串 |
| `string.fromto(s, fromCp, toCp)` | 代码页互转（如 `936` GBK ↔ `65001` UTF-8） | 无 | 转换后的字符串 |
| `string.isUtf8(s)` / `isUtf16(s)` / `getUtf(s)` / `setUtf(s, flag)` | 编码检测与 UTF 标记读取/设置 | 无 | 布尔值 / 标记位 / 带标记串 |
| `string.sliceUtf16(s, i, j)` / `subUnicode` | UTF-16 按字符区间切片 | 无 | 子串 |
| `string.random(n [, charset])` | 长度 `n`；可选字符表 | 无 | 随机字符串 |
| `string.crc32(s [, init=0])` | 字节串与初始值 | 无 | uint32 CRC32 校验值 |
| `string.load(path)` / `loadBuffer(path)` / `loadNumber(path)` | `path`[必需, string] | 读磁盘文件 | 成功：字符串 / `raw.buffer` / 数值；失败：`null` |
| `string.save(path, data [, append=false])` / `saveFiles(map)` | `path`；`data`；`append`[可选, true 为追加] | ⚠ 创建、覆盖或追加写磁盘文件 | 布尔值 |
| `string.getenv(name)` / `setenv(name, val)` / `expand(s)` | 环境变量名/值 / 展开 `%VAR%` | `setenv` 修改当前进程环境变量 | 环境变量字符串（不存在为 `null`）/ 布尔 / 展开后串 |

---

### 4.4 表与数组库（`table.*` 全量，无需 `import`）

> **核心区分**：带 **⚠ 原地修改** 的函数直接改变输入表；无标注的函数返回新表或标量。

| 函数原型 | 入参 | 出参 / 副作用 | 返回值 |
|---|---|---|---|
| `table.push(t, v1 [, v2, ...])` | `t`[数组表]；要追加的值 | ⚠ 原地向尾部追加 | 追加后的新长度 |
| `table.pop(t [, n=1])` | `t`；弹出个数 `n` | ⚠ 原地缩短 `t` | 被弹出的 1 或 `n` 个元素（空表返回 `null`） |
| `table.shift(t [, n=1])` / `unshift(t, ...)` | 队首弹出 / 队首压入 | ⚠ 原地修改 `t` | 弹出元素 / 新长度 |
| `table.append(dst, src1 [, src2, ...])` | 目标数组 + 源数组 | ⚠ 原地追加到 `dst`（不改 `src`） | `dst` 新长度 |
| `table.insert(t, v [, pos=1])` | `t`；`v`；`pos`[默认 **1**!] | ⚠ 原地插入并后移后续元素 | 新长度 |
| `table.remove(t [, pos=1])` / `removeByValue(t, val)` | `t`；索引或目标值 | ⚠ 原地移除并前移补位 | 被移除的元素 / 被移除位置 |
| `table.splice(t, pos [, delCnt=1, ...ins])` / `spliceArgs` | 起始位、删除个数、可选插入元素 | ⚠ 原地删插 `t` | 被删除元素组成的数组 |
| `table.sort(t [, cmpFn])` | `t`；`cmpFn`[可选]: **`function(next){ return owner < next; }`**（1 参！） | ⚠ 原地重排 `t` | `t` 本身 |
| `table.reverse(t)` / `shuffle(t)` / `unique(t)` / `clear(t)` | 目标数组/表 | ⚠ 原地反转 / 洗牌 / 去重 / 清空 | `t` 本身 |
| `table.slice(t, i [, j=-1])` / `left(t, n)` / `right(t, n)` | 数组与区间/长度 | 无（返回新数组） | 新数组表 |
| `table.concat(t1, t2, ...)` | 多个源数组 | 无 | 合并后的新数组 |
| `table.flat(t [, depth=1])` | 嵌套数组、展开层数 | 无 | 展平后的新数组 |
| `table.clone(t)` | 任意表 | 无（深拷贝，保留循环引用安全） | 独立副本新表 |
| `table.mix(dst, src, ...)` / `mixin` / `mixr` | 目标表 + 源表 | ⚠ 原地修改 `dst`：**仅填充 `dst` 中缺失（`null`）的键**（`mixr` 递归） | `dst` |
| `table.assign(dst, src, ...)` / `assignDeep` | 目标表 + 源表 | ⚠ 原地修改 `dst`：**强制覆盖**同名键（`assignDeep` 递归） | `dst` |
| `table.unpack(t [, i=1, j=#t])` / `unpackArgs(t)` | 数组与起止位 | 无 | 展开的多个独立返回值 |
| `table.range(t)` / `table.range(start, stop [, step=1])` | 传表返回最小/最大整数键；传数值生成范围序列 | 无 | 表模式：`minIdx, maxIdx`；数值模式：范围数组 |
| `table.next(t [, prevKey])` | `t`；上一键（省略取首键） | 无（判空字典首选 `!table.next(t)`） | `nextKey, nextVal` 或 `null` |
| `table.keys(t [, sort])` / `count(t)` / `len(t)` | 表；可选排序开关 | 无 | 键数组 / 非空键总数 / 数组长度 |
| `table.isArray(t)` / `isArrayLike(t)` / `type(t)` | 目标值 | 无 | 布尔 / `"array"`\|`"object"` |
| `table.array([dim1, dim2, ..., fill])` | 可选维度与初始值（无参创建显式空数组，JSON 序列化为 `[]`） | 无 | 数组表 |
| `table.create([arrN, hashN])` | 预分配容量提示 | 无 | 空表 |
| `table.tostring(t [, format])` / `toString` / `parseValue(t)` | 表序列化为 aardio 字面量串 | 无 | 字符串 / 净化值 |
| `table.indexOf(t, v [, from=1])` / `lastIndexOf` / `find(t, v)` / `findAll(t, v)` | 数组/表与目标值 | 无 | 索引（未找到 `null`）/ `k, v` / 索引数组 |
| `table.map(t, fn)` / `mapDeep` / `mapr` / `filter(t, fn)` | 映射 `fn(v, k, res)` / 过滤 `fn(v, k)` | 无（返回新表） | 新表 |
| `table.every(t, fn)` / `some(t, fn)` | 全满足 / 任一满足 `fn(v, k)` | 无 | 布尔值 |
| `table.eachIndex(t)` / `eachName(t [, cmp])` / `eachValue(t)` / `eachArgs(t)` | 顺序索引 / 按键名排序 / 值 / 变参迭代器 | 无 | 供 `for..in` 使用的迭代器 |
| `table.invert(t)` | 键值互换 | 无 | 新表 |
| `table.get(t, ...)` / `getAny(t, ...)` / `set(t, ...)` / `getCall(t, ...)` | 安全深层路径读写/调用（中间为 `null` 不报错） | `set` 修改 `t` | 目标值或 `null` |
| `table.getByNamespace(path [, root])` / `setByNamespace(path, val [, root])` / `namespace(path [, root])` | 按点分路径 `"a.b.c"` 读写或自动建命名空间 | `set*`/`namespace` 创建子表 | 目标表或值 |
| `table.define(t, props)` / `delegate(t, target)` / `cache(fn)` | 定义属性 / 委托代理 / 记忆化缓存 | 修改 `t` 元表 | `t` / 缓存函数 |
| `table.getAttr(t)` / `setAttr(t, attr)` | 读写表隐藏属性（如数组长度标记） | `setAttr` 修改元属性 | 属性表 |
| `table.gc(obj, fnOrMethodName)` / `gcOnly(obj, fn)` / `add_gc` | 绑定 GC 析构回调（存隐藏 `gc_aux` 槽，零键污染，LIFO 执行） | 注册终结器 | `obj` |

---

### 4.5 数学与 64 位整数（`math.*` & `math.size64` 全量，无需 `import`）

| 函数原型 | 入参 | 出参 / 副作用 | 返回值 |
|---|---|---|---|
| `math.abs(x)` / `floor(x)` / `ceil(x)` / `trunc(x)` | `x`[number] | 无 | 绝对值 / 下取整 / 上取整 / 向零截断 |
| `math.round(x [, digits=0])` / `roundToEven(x [, digits=0])` | `x`；保留小数位（`roundToEven` 银行家舍入） | 无 | 舍入后数值 |
| `math.min(a, ...)` / `max(a, ...)` / `clamp(x, lo, hi)` / `clip` | 数值列表 / 限幅区间 | 无 | 最值 / 限幅后值 |
| `math.lerp(a, b, t)` / `dist(x1, y1, x2, y2)` / `mulDiv(a, b, c)` | 线性插值 / 欧氏距离 / 64 位中间乘除防溢出 | 无 | 计算结果 |
| `math.sqrt(x)` / `pow(x, y)` / `exp(x)` / `log(x [, base])` / `log10(x)` / `logBase(x, b)` | 指数与对数 | 无 | 数值 |
| `math.sin`/`cos`/`tan`/`asin`/`acos`/`atan`/`atan2(y,x)`/`sinh`/`cosh`/`tanh` | 弧度三角与双曲函数 | 无 | 数值 |
| `math.deg(r)`/`degrees` / `rad(d)`/`radians` | 弧度 ↔ 角度互转 | 无 | 数值 |
| `math.fmod(x, y)`/`mod` / `modf(x)` / `frexp(x)` / `ldexp(m, e)` | 浮点取余 / 拆分整数小数 / 尾数与指数 | 无 | `modf`→`整数, 小数`；`frexp`→`尾数, 指数` |
| `math.random([min, max])` / `randomize([seed])` | 无参 `[0,1)`；双参 `[min,max]` 闭区间整数 | 推进伪随机状态（⚠ 加密场景必须用 `crypto.randomBytes`！） | 随机数 |
| `math.isFinite(x)` / `isInteger(x)` / `isSize64(v)` / `validateRange(x, lo, hi)` / `stringify(x)` | 类型与范围判定 / 无科学计数法格式化 | 无 | 布尔 / 字符串 |
| 常量：`math.pi` / `math.PI` / `math.e` / `math.huge` | 只读常量 | 无 | π / e / ∞ |
| **`math.size64([valOrLo [, hi]])`** | 数值 / 十进制大整数串 / 低 32 位 + 高 32 位 | **⚠ 运算符 `+ - * / %` 返回新对象；实例方法 `.add/.sub/.mul/.div/.mod/.lshift/.rshift/.swap/.reset` 原地修改并返回自身！** | `size64` 对象；只读方法：`.split32()`→`lo, hi`、`.divf(n)`→浮点商、`.formatSize([digits])`→`"1.5 MB"`、`.lessThan(b)`/`.greaterThan(b)`→bool、`tostring(s)`、`tonumber(s)` |

---

### 4.6 日期与时间（`time.*` 与 `time` 实例方法，无需 `import`）

| 函数 / 方法原型 | 入参 | 出参 / 副作用 | 返回值 |
|---|---|---|---|
| `time([val [, fmt="%Y/%m/%d %H:%M:%S"]])` / `time.now()` | `val`[可选]: 省略取当前本地时间；数字=Unix秒；字符串=按 `fmt` 解析；`time` 对象=浅复制 | 无 | `time` 对象（可读写字段：`year`/`month`/`day`/`hour`/`minute`/`second`/`milliseconds`/`dayofweek`/`format`） |
| `time.gmt([t, fmt])` / `time.utc([t])` / `time.iso8601([t])` | 可选时间值与格式 | 无 | RFC1123 GMT / UTC / ISO-8601 格式 `time` 对象 |
| `time.date(y, m, d)` / `time.time(t [, fmt, lax])` | 年月日或宽松解析 | 无 | `time` 对象 |
| `time.format(ts [, fmt])` | 时间戳或 `time` 对象 + 模板 | 无 | 格式化字符串 |
| `time.tick()` / `time.stamp()` | 无 | 无 | `tick()`→系统启动单调毫秒数（测耗时）；`stamp()`→当前 Unix 秒 |
| `time.is(v)` / `time.isStruct(v)` | 任意值 | 无 | 布尔值 |
| `tm.format`（属性兼方法） | 读写属性 `tm.format = "%Y-%m-%d"` **或**直接调用 `tm.format("%Y-%m-%d")` | 赋值属性改模板；调用不改原模板 | 格式字符串或格式化后的时间文本 |
| `tm.addSeconds/Minutes/Hours/Days/Months/Years(n)`（兼容 `addday` 等短名） | 整数偏移 `n`（负数为倒退） | **⚠ 原地修改 `tm` 并返回自身**（需保留原值请先 `time(tm)`） | `tm` 自身 |
| `tm.diffSeconds/Minutes/Hours/Days/Months/Years(t2)` | 另一 `time` 对象 `t2` | 无 | `tm - t2` 差值 |
| `tm.utc()` / `tm.local()` / `tm.update()` | 无 | `update` 原地重算星期与时间戳 | `utc`/`local` 返回新副本 |
| `tm.getMilliTime()` / `tm.setMilliTime(ms)` | `ms`[毫秒时间戳] | `setMilliTime` 原地修改 `tm` | 毫秒数值 / `tm` |
| `tm.toFileTime()` / `tm.fromFileTime(ft)` | Windows `FILETIME` 互转 | `fromFileTime` 原地修改 `tm` | `FILETIME` 结构体 / `tm` |

---

### 4.7 文件与路径 IO（`io.*` 与 `io.file` 实例方法，无需 `import`）

| 函数 / 方法原型 | 入参 | 出参 / 副作用 | 返回值 |
|---|---|---|---|
| `io.print(...)` / `io.write(...)` / `io.read(...)` / `io.getText()` | 标准输入输出（`print` 自动空格/制表分隔+换行） | 读写 stdout / stdin | `getText`/`read` 返回字符串 |
| `io.fullpath(p)` / `io.localpath(p)` | 路径字符串（单前导 `/` 指程序目录） | 无 | 规范完整路径，非法/空串返回 `null` |
| `io.exists(p [, mode=0])`（兼容 `io.exist`） | `p`；`mode`: `0` 存在、`2` 可写文件、`4` 可读文件、`6` 读写文件 | 无（不抛错） | 存在返回完整路径串，否则 `null` |
| `io.isDir(p)` / `io.isFile(p)` | 路径 | 无 | `isDir`→bool；`isFile`→文件 `true`/目录 `false`/不存在 `null` |
| `io.splitpath(p)` / `io.dirname(p)` / `io.joinpath(a, b, ...)` | 路径片段 | 无（自动跨平台规范斜杠） | `splitpath`→`{drive;dir;file;name;ext}`；其余返回路径串 |
| `io.list([dir="/", mask="*.*"])` | 目录与通配符 | 读目录 | 文件与子目录名称数组 |
| `io.getSize(p)` / `io.fileSize(p)` | 文件路径 | 读文件元数据 | 字节数（失败 `null`） |
| `io.createDir(d)` / `mkdir(d)` / `remove(p)` / `rename(a, b)` / `copy(src, dst)` / `move(a, b [, flags])` | 路径；`move` 的 `flags=3` 或 `true` 允许覆盖 | ⚠ 修改磁盘文件系统 | 布尔值或创建后的路径 |
| `io.curDir([newDir])` / `io.tmpname()` / `io.libpath(mod)` | 查询/切换工作目录 / 生成临时文件名 / 查库路径 | `curDir(d)` 修改进程当前目录 | 字符串或 `null` |
| `io.appData(rel [, data])` / `io.specialData(csidl, rel [, data])` / `io.getSpecial(csidl)` | 应用数据目录路径与可选自动写入 | 传入 `data` 时创建目录并写文件 | 完整路径 |
| `io.readFile(p)` / `writeFile(p, s)` / `readBytes(p)` / `writeBytes(p, b)` | 便捷整文件读写 | 读写磁盘 | 内容 / 布尔 |
| `io.lines(path)` | 文件路径 | 逐行读盘并在结束后自动关闭 | 迭代器函数 |
| `io.popen(cmd [, mode="r"])` | 命令行与模式 | 启动子进程管道（⚠ 用完 `.close()`） | 文件管道对象 |
| **`io.open(path [, mode="r"])`**（同 `io.file(path, mode)`） | `path`；`mode`: `"r"`/`"rb"`/`"w"`/`"wb"`/`"a"`/`"ab"`/`"r+b"`/`"w+b"` | ⚠ 占用 OS 文件句柄，用完必须 `f.close()` | 成功：`io.file` 对象；失败：`null, errMsg` |
| `f.read([arg])` / `readAll()` / `readLine()` / `lines()` / `readTo(endStr)` / `readback(n)` | `read()` 读一行；`read(n)` 读 `n` 字节；`read(-1)` 读全部；`read(struct)` 读入结构体 | 推进文件指针（`read(struct)` ⚠ 原地填充结构体） | 读取的数据 / 结构体 / EOF 返回 `null` |
| `f.readBuffer(buf [, len])` / `f.writeBuffer(buf [, len])` | `raw.buffer` 对象与可选长度 | ⚠ `readBuffer` 原地写入 `buf` | 实际读写字节数（EOF 为 `null`） |
| `f.write(...)` / `f.flush()` / `f.seteof()` / `f.setvbuf(mode, size)` | 写入字符串/结构体/数字；刷新；截断 | 写入文件 | 布尔值 |
| `f.seek([whence="cur", off=0])` / `f.size()` / `f.size64()` / `f.close()` / `f.reopen(p, m)` | `whence`: `"set"` / `"cur"` / `"end"`（支持 64 位偏移） | 移动文件指针 / 关闭句柄 | 当前位置偏移 / 文件大小 / `size64` |
| 内置常量：`io._exepath` / `io._exedir` / `io._exefile` / `io.stdin` / `io.stdout` / `io.stderr` | 只读 | — | 当前宿主路径与标准流 |

---

### 4.8 内存、结构体、FFI DLL 与回调（`raw.*` 全量，无需 `import`）

**结构体与 DLL 原型类型对照**：`byte`/`BYTE`（1B）、`word`/`WORD`（2B）、`int`/`INT`（4B）、`long64`/`LONG64`（8B）、`float`（4B）、`double`（8B）、`bool`（4B BOOL）、`ptr`/`pointer`/`addr`/`ADDR`（4B/8B 随架构自动适配！）、`string`/`str`（UTF-8/字节指针）、`ustring`（UTF-16 宽串自动互转）、`struct`（结构体指针）、`&类型`（输出参数，调用后自动附加在返回值列表末尾！）。

| 函数原型 | 入参 | 出参 / 副作用 | 返回值 |
|---|---|---|---|
| `raw.buffer(sizeOrSrc [, init])` | 字节数或源字符串/结构体；可选初始填充 | ⚠ 可变字节缓冲（支持 `buf[i] = byte` 1-based 原地修改） | `raw.buffer` 对象（`#buf` 长度，`tostring(buf)` 转串） |
| `raw.sizeof(structOrType)` | 结构体表（如 `{ int x; ptr h }`）或类型名串 | 无 | 含对齐后的内存字节大小 |
| `raw.convert(src, dstStruct [, offset=0])` | `src`[buffer/string/struct/pointer]；`dstStruct`[目标结构体模板]；`offset` | ⚠ 原地填充 `dstStruct` 各字段 | `dstStruct` |
| `raw.convertArray(src, count [, elemType])` | 内存指针/缓冲、元素个数、类型模板 | 无 | 解包后的数组 |
| `raw.copy(dst, src [, len])` / `copy2` | 目标指针/缓冲、源指针/缓冲/串、字节数 | ⚠ 原地写入 `dst` 内存 | `dst` |
| `raw.malloc(size [, init])` / `realloc(size, ptr [, init])` | 分配/重分配/释放（`size=0` 释放）非托管堆内存 | ⚠ 需配对释放避免内存泄漏 | `pointer` 或 `null` |
| `raw.toPointer(obj [, offset=0])` / `topointer` | `buffer`/结构体/字符串/地址 | 无 | `pointer` |
| `raw.tostring(ptr [, start=1, len])` / `raw.str(ptr)` | 指针或结构体；`raw.str` 按 `\0` 截断 | 无 | 字符串 |
| `raw.readPtr(ptr [, off])` / `writePtr(ptr, val [, off])` | 指针读写一个机器字长（`_PTR_SIZE`） | `writePtr` 写内存 | 指针值 / 布尔 |
| `raw.concat(...)` / `append` / `join` / `slice` / `len` / `equal` / `find` / `match` / `indexOf` / `swap` / `mixin` / `dup` | 原始字节缓冲拼接、切片、查找、字节序翻转与拷贝 | `mixin` 原地写入 | 处理结果 |
| `raw.array(count, typeName [, init])` / `toarray` / `typeOfArray(a)` | 创建定长结构体数组 | 无 | 结构体数组表 |
| `raw.byte`/`ubyte`/`word`/`uword`/`int`/`uint`/`long`/`ulong`/`float`/`double`/`number` | 标量数值装箱（明确指定 FFI 传参宽度与符号） | 无 | 标量包装对象 |
| **`raw.loadDll(pathOrMem [, base, conv])`** | DLL/SO 路径（或内存 PE 字节串）；可选基址与调用约定 | 加载动态库入进程 | DLL 对象：`.api(name, proto [, conv])`→可调用 API 函数；`.gethandle()`→句柄 |
| `dll.api(name, proto [, conv])` | 函数名（或序号）；原型如 `"bool(ptr hwnd, int &outW, int &outH)"` | **⚠ `&` 标记的出参会按顺序追加在主返回值之后返回**（如 `var ok, w, h = fn(hwnd, 0, 0)`）；结构体/buffer 入参亦原地回写 | 原生函数代理 |
| `raw.tostdcall(fn, proto [, owner])` / `tocdecl` / `tofastcall` | aardio 回调、C 原型、可选 `owner` | ⚠ **必须持有返回对象的引用直到回调结束**，防止被 GC 回收 | 可传给 DLL 的原生回调函数指针对象 |
| `raw.closeHandle(h)`（兼容 `closehandle`） | 系统句柄指针 | ⚠ 立即关闭 OS 句柄 | 布尔值 |
| `raw.vtableFn(comPtr, idx, proto)` / `raw.module` / `raw.execute` / `raw.explore` | COM 虚表函数绑定 / 当前模块句柄 / 启动文件/打开目录 | 调用系统动作 | 函数代理 / 句柄 / 布尔 |

---

### 4.9 多线程与协程（`thread.*` / `fiber.*` 全量，无需 `import`）

| 函数原型 | 入参 | 出参 / 副作用 | 返回值 |
|---|---|---|---|
| `thread.create(fnOrPath [, arg1, ...])` / `createSuspended` | 线程入口函数或脚本路径；可序列化实参 | 启动 OS 线程（独立环境，需在函数内重新 `import`）；⚠ 用完必须 `waitClose` 或 `raw.closeHandle` | `线程句柄, 线程ID` |
| `thread.invoke(fn [, arg1, ...])` | 线程入口函数与实参 | 后台启动 OS 线程并自动释放句柄（发射即忘） | `null` |
| `thread.invokeAndWait(fn [, arg1, ...])` / `invokeEx` | 线程入口函数与实参 | 阻塞等待子线程结束并回收句柄 | 子线程的返回值 |
| `thread.waitClose(h)` / `wait(h [, ms])` / `waitAll(...)` / `waitOne(...)` | 线程句柄与可选超时毫秒 | 阻塞等待线程结束；`waitClose` 同时关闭句柄 | 布尔值 / 触发序号 |
| `thread.set(name, val)` / `get(name)` / `add(name, delta)` / `init(name, val)` | 进程级共享键名与值（`set(k, null)` 删除；`init` 仅不存在时初始化） | 读写进程级线程安全共享存储 | `get`→值；`add`→新数值 |
| `thread.var(name [, initVal])` / `isVar(v)` | 创建面向对象的线程共享变量包装 | 读写共享存储 | 对象：`.get()`/`.set(v)`/`.add(d)`/`.release()` |
| `thread.lock(name, fn)` / `unlock(name)` / `acquire` | 命名互斥锁名 + 回调（⚠ 强烈推荐回调形式，异常也自动解锁） | 串行保护临界区 | 透传 `fn` 返回值 |
| `thread.call(fnName, ...)` | 在全局共享线程上下文调用已注册函数 | 串行执行 | 调用结果 |
| `thread.callWnd(hwnd, msg, ...)` / `getWnd` / `setWnd` / `applyCallWnd` | 跨线程安全向窗口所在 UI 线程投递调用/属性读写 | 同步投递到目标窗体线程 | 目标窗体返回值 |
| `thread.getId()` / `getMainId()` / `main()` / `getHandle()` / `open(tid)` / `getIdByHandle(h)` | 线程 ID 与句柄查询 | 无 | ID / 布尔 / 句柄 |
| `thread.resume(h)` / `suspend(h)` / `terminate(h)` / `stop()` / `stillActive(h)` / `getExitCode(h)` / `delay(ms)` / `setAffinity(mask, h)` | 线程生命周期控制与协作取消 | 恢复/挂起/请求停止 | 状态 / 退出码 |
| `thread.tostdcall` / `tocdecl` / `tofastcall` / `callbackInitialize` | 跨线程安全原生回调指针（可在任意外部线程安全触发 aardio 函数） | 需保持引用 | 跨线程回调对象 |
| **`fiber.create(fn)`** | 协程体函数 | 创建挂起状态的轻量协程 | `fiber` 对象 |
| **`fiber.resume(fb [, ...])`** | 协程对象 + 传给 `yield` 的值 | 恢复执行直至下一次 `yield` 或 `return` | 成功：`true, 产出值...`；异常：`false, errMsg` |
| **`fiber.yield([...])`** | 产出给 `resume` 的值 | 挂起当前协程 | 下一次 `resume` 传入的值 |
| **`fiber.status(fb)` / `fiber.current()` / `fiber.generator(fn, ...)`** | 查询状态 / 当前协程 / 包装为 `for..in` 生成器 | 无 | `"suspended"`\|`"running"`\|`"dead"` / 协程 / 迭代器 |

---

### 4.10 COM 组件自动化（`com.*` 全量，仅 Windows，按需 `import com;`）

| 函数原型 | 入参 | 出参 / 副作用 | 返回值 |
|---|---|---|---|
| `com.CreateObject(progId)` / `TryCreateObject` / `createObject` | ProgID 或 CLSID（如 `"Scripting.Dictionary"`） | 创建 COM 实例（⚠ 用完调 `com.Release(obj)`） | COM 代理对象（`Try*` 失败返回 `null, err`） |
| `com.GetObject(moniker)` / `TryGetObject` / `GetOrCreateObject` | 对象路径（如 `"winmgmts://./root/cimv2"`） | 连接已有 COM 实例 | COM 代理对象 |
| `com.Release(obj)` / `release` / `com.nothing(ref)` | COM 对象 | ⚠ 立即释放底层 COM 引用 | `null` |
| `com.IsObject(v)` / `IsIUnknown(v)` / `IsNetObject(v)` / `IsMember(obj, name)` / `isEnumerator(v)` | 检测对象类型与成员 | 无 | 布尔值 |
| `com.QueryObject(ptr)` / `QueryObjectR(ptr)` / `GetPointer(obj)` / `GetIUnknown(obj)` | 指针 ↔ COM 代理互转 | 无 / 引用计数处理 | COM 代理 / 指针 |
| `com.Variant(val [, vt])` / `SafeArray(arr [, vt])` / `SafeArrayV` / `toSafeArray` / `SafeArrayType` | 显式装箱 COM Variant / SafeArray 及标量辅助 `com.byte`/`int`/`double` 等 | 无 | 包装对象（`v.value`、`v.vt`） |
| `com.Connect(obj, sink)` / `ConnectWeak` / `AddConnection` / `ReleaseConnection(obj, cookie)` | COM 事件源 + aardio 事件表 | 订阅/退订 COM 事件连接点 | 连接 cookie / 代理 |
| `com.ImplInterface(tbl, progIdOrIid [, iface])` / `ImplInterfaceFromTypelib` | 将 aardio 表实现为 COM 接口 | 供外部 COM 回调 | COM 接口对象 |
| `com.CreateEmbed(obj, ctrl)` / `CreateEmbedEx` / `GetIPicture(pathOrBuf)` | 嵌入 ActiveX 控件 / 加载图片对象 | 绑定到宿主持有控件 | 嵌入容器 / IPicture |
| `com.GetEnumerator(obj)` / `com.each(obj)` / `com.first(obj)` / `com.eachRunning` | 遍历 COM 集合 | 无 | 迭代器 / 首个元素 |
| `com.GetTypeInfo(obj)` / `DumpTypeInfo(obj)` / `invoke(obj, name, ...)` / `get` / `set` | 反射类型库 / 显式 IDispatch 调用 | 取决于目标方法 | 类型信息 / 调用结果 |

---

### 4.11 高频自研标准库（按需 `import`，全零外部第三方 DLL）

| 模块（`import`） | 核心函数原型与入参 | 出参 / 副作用 | 返回值 |
|---|---|---|---|
| **`JSON`** | `JSON.stringify(val [, pretty=false])`；`JSON.parse(s)`；`JSON.tryParse(s)`；`JSON.load(path)`；`JSON.save(path, val [, pretty])` | `save` 写盘 | 字符串 / 解码对象（`tryParse` 失败返回 `null, err`） |
| **`console`** | `console.log(...)`；`console.varDump(...)`；`console.getText([prompt])`；`console.getNumber([prompt])`；`console.askYesNo(prompt)`；`console.pause([close, msg])`；`console.setTitle(t)` | 读写控制台或等待输入（无头脚本请用 `io.print`） | 输入值或 `null` |
| **`string.builder`** | `var sb = string.builder([init])`；`sb.append(...)`；`sb.trim/trimLeft/trimRight([chars])`；`sb.clear()`；`sb.save(path)` | ⚠ 原地修改内部缓冲 | `tostring(sb)`→串、`#sb`→字节长 |
| **`fsys`** | `fsys.enum(dir, pat, cb(dir, file, fullpath, findData))`；`fsys.copy(src, dst)`；`fsys.move`；`fsys.delete(p)`；`fsys.createDir(d)`；`fsys.getTempDir()`；`fsys.getExtensionName(p)` | ⚠ 直接修改/删除磁盘文件 | 布尔 / 路径 |
| **`fsys.dlg`** | `fsys.dlg.open([filter, title, initDir, ownerForm])`；`fsys.dlg.openEx(...)`（多选）；`fsys.dlg.openDir([initDir, ownerForm, title])`；`fsys.dlg.save([filter, title, initDir, ownerForm, defFile])` | 弹出原生系统对话框（Windows Win32 / macOS Cocoa `NSOpenPanel`） | 选中路径串（多选返回数组）；用户取消返回 `null` |
| **`inet.http` / `inet.whttp`** | `inet.http.get(url [, headers])`；`inet.http.post(url, body [, headers])`；实例 `var h = inet.http(); h.ignoreCertErrors(true); h.get(url); h.close()`；`inet.httpFile(url, savePath).download()` | 发起网络请求（默认严格校验证书）；`httpFile` 写盘 | 成功：`body`；失败：`null, errMsg, httpCode` |
| **`inet.url`** | `inet.url.split(url)`；`inet.url.encode(s)` / `decode(s)`；`inet.url.stringifyParameters(tbl)` / `splitParameters(qs)`；`inet.url.joinpath(base, rel)` | 无（跨平台纯 aardio） | URL 结构表 `{scheme;host;port;path;extraInfo;...}` / 编码串 |
| **`win` / `win.ui`** | `win.msgbox(text [, title, style])`；`win.msgboxTest(text [, title])`；`win.loopMessage()`；`win.quitMessage()`；`win.delay(ms)`；`win.form(cfg)`；`winform.add(ctrls)`；`winform.show()` / `close()` / `doModal()` / `setTimeout(fn, ms)` / `setInterval(fn, ms)` | 跨平台桌面窗口与消息循环（Win32 / macOS Cocoa） | 窗体对象 / 对话框结果 |
| **`win.ui.agent`** | `var ag = win.ui.agent.attach(winform, "main")`；`ag.snapshot()`；`ag.act({ action; uid; text })`；`ag.runSteps(steps)`；`ag.dispose()` | 零截图语义控件树提取、5 类布局审计与确定性驱动 | JSON 语义树 / 每步状态 diff |
| **`web.view`** | `var wb = web.view(winform)`；`wb.external = { ... }`；`wb.html = "..."`；`wb.go(url)`；`wb.doScript(js)`；`wb.invoke(fn, ...)` | 嵌入 WebView2（Win）/ WKWebView（macOS）；⚠ `external` 回调内禁同步调 `wb.eval` | 浏览器实例 |
| **`gdip`** | `gdip.bitmap(pathOrW [, h])`；`bmp.getGraphics()`；`gdip.solidBrush(0xAARRGGBB)`；`gdip.pen(0xAARRGGBB, w)`；`g.fillRectangle(...)`；`bmp.save(path [, quality])` | ⚠ 占用绘图资源，完毕调用 `.delete()` / `.dispose()`；颜色必为 `0xAARRGGBB` | 位图/画布对象；`save`→bool |
| **`hpsocket.*`** | `hpsocket.tcpServer` / `tcpClient` / `tcpPackServer` / `httpServer` / `ssl.httpClient` / `socks5Server` | 基于内核 `aio`（零外部 DLL）高并发网络服务与客户端 | 服务/客户端实例 |
| **`crypt.*` / `zlib.*`** | `crypt.aes` / `crypt.hmac` / `crypt.jwt`（`sign`/`verify`）/ `crypt.rsa`；`zlib.compress` / `uncompress` / `gzCompress` / `gzUncompress` / `zlib.zip` / `zlib.unzip` | 基于内核 `crypto` / `__rt_zlib`（跨平台零 DLL） | 密文/验签负载/压缩包结果 |
| **`dns` / `ssh` / `sftp`** | `dns.query(domain [, qtype, opts])`（Do53/DoT/DoH）；`ssh.client`（`connect`/`auth`/`exec`）；`sftp.client`（`get`/`put`/`list`） | 基于内核 `aio` + `crypto`，含严格主机密钥与路径穿越防护 | 解析记录 / 执行输出 / 传输状态 |
| **`fsys.excel` / `word` / `ppt`** | 跨平台零 COM 读写 `.xlsx`/`.xls`、`.docx`/`.doc`、`.pptx`/`.ppt` | 读写 Office 文档（无需安装 MS Office） | 工作簿/文档/演示对象 |

---

### 4.12 附：同 VM 多语言标准库（`lib/lua/` 与 `lib/php/`，自动省略语言前缀）

| 语言 | 模块路径 | 导入与核心函数用法 |
|---|---|---|
| **Lua 5.5 / 5.4 / Teal** | `lib/lua/dit_helpers.lua` | `local h = require("dit_helpers")` → `h.sum(arr)`（数组求和）、`h.share(key, val)`（写入同 VM 跨语言 `shared` 表）、`h.keys(t)`（提取表键数组） |
| **PHP 8（自动自举）** | `lib/php/builtin/{array,math,misc,spl,string}.php` | 自动加载无需 `require`：`array_*`、`abs`/`min`/`max`/`round`/`pow`/`sqrt`/`intdiv`/`base_convert`/`random_int`、`explode`/`implode`/`trim`/`str_starts_with`/`str_ends_with`/`str_contains`/`str_pad`/`str_ireplace`/`strtr`、`md5`/`sha1`/`hash_equals`/`bin2hex`/`hex2bin`/`ctype_*`/`str_getcsv` 及 `Throwable`/`Exception` SPL 接口 |
| **PHP 8（按需扩展）** | `lib/php/ext/DateTime.php`、`lib/php/ext/SplContainers.php` | `require_once 'ext/DateTime.php';`（`DateTime`/`DateTimeImmutable`/`DateTimeZone`/`DateInterval`）<br>`require_once 'ext/SplContainers.php';`（`ArrayObject`/`SplStack`/`SplQueue`） |
