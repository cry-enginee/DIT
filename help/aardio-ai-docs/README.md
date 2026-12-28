# aardio 语言与函数参考索引（面向 AI 编码助手与人类速查）

> **渐进披露阅读规则**：
> 1. 写任何 aardio 代码前，先看本页「**18 条零幻觉核心铁律**」与「**原生函数优先选型表**」。
> 2. **不要一次读取本目录全部文件**；按下方目录树只加载当前任务所需的 1~2 个文件。
> 3. 如需一站式通读完整教程与全量函数（含核心函数）入参/出参/返回值总表，请直接查阅 [../AARDIO-TUTORIAL.md](../AARDIO-TUTORIAL.md)。

---

## 一、18 条必守核心规则（AI 零幻觉红线）

1. **下标从 `1` 开始**：数组 `arr[1]`、字符串切片 `string.slice(s, 1, 3)`、`raw.buffer` 字节访问 `buf[1]` 均从 `1` 计数；负数从末尾倒数。
2. **仅 3 个假值（`0` 是假！）**：只有 `false`、`null`、`0` 为假；`""` 与 `{}` 均为真。`a : b` 在 `a == 0` 时也会回落到 `b`！若 `0` 有效请写 `a !== null ? a : b`。
3. **双引号 `"..."` 绝不转义**：`"a\nb"` 是 4 个原始字符不会换行！写路径/模式串用双引号；写 `\r\n`、`\t`、`\xHH`、`\uXXXX` 必须用**单引号 `'...'`**。
4. **字符串拼接统一用 `++`**：`+` 仅用于数值加法；`++` 自动转文本并忽略 `null`。（前后带空白的 `a .. b` 虽兼容官方但请勿主动使用，避免与 `..global` 和 `...` 混淆。）
5. **局部变量加 `var`，类实例字段挂 `this`**：不加 `var` 会写入当前命名空间；在 `class` 的 `ctor` 里写 `var x = 1;` 对同级类方法**不可见**，必须挂 `this.x = 1;`。
6. **三元 `? :` 与 `try/catch` 方言规则**：
   - **DIT 默认（`dit`）**：标准三元（`true ? false : 3 == false`、`true ? 0 : 3 == 0`、`false ? 1 == null`）；`try { return x; }` / `catch(e) { return y; }` 直接返回外层函数。
   - **官方 aardio（`aau`）**：伪三元 `(cond and a) : b`（`true ? false : 3 == 3`、`false ? 1 == false`）；`try` 与 `catch` 是独立闭包，`return` 跳不出外层函数，`break`/`continue` 报编译错误。
   - 切换方式：文件首行 `// @dialect aau`（单文件最高优先，切回用 `// @dialect dit`）、首条语句 `dit.dialect("aau")`、CLI `--dialect aau` 或 `DIT_DIALECT=aau`。写跨方言代码时用 `if/else` 与外层变量接收 `try` 结果。
7. **循环写法**：计数 `for(i = 1; 10; 1)` 用**分号 `;`** 且含终点；表遍历 `for(k, v in t)` 必须双变量（数组按序遍历用计数 `for(i=1; #arr; 1)`，禁止 `for(x in string.split(...))`）；迭代器才用 `for(x in iter)`。
8. **尾部追加用 `table.push`，判字典空用 `!table.next(t)`**：`table.insert(t, v)` 省略位置会插在第 `1` 位！`#dict` 只算连续数组部分。
9. **`owner` 与排序**：`obj.fn()` 自动绑定 `owner == obj`；`table.sort(t, function(next){ return owner < next; })` 比较器只接 **1 参**；独立取出方法调用丢失 `owner`，需用 `invoke(fn, obj)`。
10. **实例化不写 `new`，类内访问外层加 `..`**：`var c = MyClass(arg);`；在 `class` 或 `namespace` 内引用外层全局类或库需加 `..`（如 `this = ..Base(name)`、`..JSON.stringify(t)`）。
11. **元方法单下划线，普通 `_` 字段只读**：`obj@ = { _get = ...; _set = ...; _tostring = ...; _add = ...; _call = ... }`；普通 `_` / `__` 开头表字段首次赋值后只读。
12. **`string.split` 按字符集拆，固定子串用 `string.splitLiteral`**：如 `string.splitLiteral("a::b", "::")`。
13. **多返回值空槽**：中间空槽合法 `var a, , c = fn();`，禁止前导/尾随空槽（`var ,b` / `var a,,`）。
14. **统一扩展名 `.aardio`**：源码统一 `.aardio`（无 `.aarjit`，语言名 `"aardio"`），透明兼容加载官方预编译 `.aau` 二进制（`=aardio\x10`）。
15. **跨平台路径与指针尺寸**：拼接路径用 `io.joinpath(...)` 禁止硬编码 `\`；结构体指针/句柄用 `ptr`/`addr`/`pointer` 与 `raw.sizeof(st)`/`_PTR_SIZE`，禁止写死 32 位 `int` 或 x64 尺寸。
16. **GUI / `plus` / `web.view` 铁律**：设计区用 `/*DSG{{*/ ... /*}}*/`；`plus`/GDI+ 颜色必须 `0xAARRGGBB`（漏 `FF` 全透明）；`wb.external` 回调内禁止同步调 `wb.eval`/`wb.xcall`；主线程禁长 `sleep()`。
17. **多线程隔离**：`thread.create`/`invoke` 拥有独立环境，库须在线程内重新 `import`，跨线程传表丢失函数成员。
18. **原生优先，严禁绕路**：见下方选型表，凡有 DIT 内核或 `lib/aardio/` 原生函数，**严禁**外调 `osascript`/PowerShell/CMD、**严禁**裸加载 `kernel32.dll`/`user32.dll` 造轮子！

---

## 二、原生函数优先选型表（Native-First）

| 常见需求 | 首选原生 API | 禁止写法 |
|---|---|---|
| 文件/目录选择框 | `import fsys.dlg; fsys.dlg.open / openDir / save`（Win32/Cocoa 自动原生） | ❌ 拼 `osascript` / PowerShell |
| 弹窗/确认框 | `import win; win.msgbox / msgboxTest / msgboxErr` | ❌ `osascript` 或裸调 `MessageBoxW` |
| 跨平台桌面 GUI / Web UI | `import win.ui; win.form` + `plus` + `import web.view` | ❌ 裸调 Win32/Cocoa API |
| 高并发异步 TCP/TLS/UDP/HTTP/多核 | 内核 `aio.*` + `sync.*` 或 `import hpsocket.*` / `inet.http` | ❌ 阻塞 `sleep` 轮询或外调 `curl` |
| URL 解析与编解码 | `import inet.url;`（纯 aardio 跨平台） | ❌ 裸调 `Wininet.InternetCrackUrl` |
| 加解密 / 哈希 / HMAC / CSPRNG | 内核 `crypto.*` 或 `import crypt` / `crypt.aes` / `crypt.jwt` | ❌ 手写纯脚本加密或 `math.random` 造密钥 |
| 压缩 / 解压 / ZIP / CRC32 | 内核 `__rt_zlib.*` 或 `import zlib` / `zlib.zip` / `zlib.unzip` | ❌ 外调 `zip`/`tar`/`7z` 命令行 |
| JSON 读写 | `import JSON; JSON.tryParse / stringify / load / save` | ❌ 用 `eval()` 解析 JSON |
| Office 文档（xlsx/xls/docx/doc/pptx/ppt） | `import fsys.excel` / `fsys.word` / `fsys.ppt`（零 COM 跨平台） | ❌ 假设本机安装了 MS Office COM |
| 跨语言复用（Lua/JS/PHP/Teal/Starlark） | 内核 `dit.eval` / `dit.runFile` / `shared`（同 VM 零拷贝） | ❌ 起子进程临时文件通信 |

---

## 三、按需查阅目录（渐进披露）

### 完整一站式手册
| 文件 | 内容 |
|---|---|
| [../AARDIO-TUTORIAL.md](../AARDIO-TUTORIAL.md) | **完整 aardio 教程 + 原生优先选型 + 全量内核/内置/标准库函数入参·出参·返回值总手册** |

### 语言参考（`language/`）
| 文件 | 涵盖主题 |
|---|---|
| [language/01-overview-and-types.md](language/01-overview-and-types.md) | 入门约定、7 种数据类型逐行表、真假值、单双引号与转义符表 |
| [language/02-variables-and-operators.md](language/02-variables-and-operators.md) | 变量/常量/空槽赋值、**全部运算符逐行作用表**、优先级与 `dit`/`aau` 三元方言差异 |
| [language/03-control-flow.md](language/03-control-flow.md) | `if/elseif/else`、`select/case`、3 种 `for`、`while`/`do..while` |
| [language/04-functions-and-owner.md](language/04-functions-and-owner.md) | 函数、`lambda`、多返回值、`...` 变参、`owner` |
| [language/05-tables-classes-meta.md](language/05-tables-classes-meta.md) | `table`、`class`/`ctor`/`this` 作用域规则、继承、元表 `@` 逐行元方法表 |
| [language/06-modules-and-errors.md](language/06-modules-and-errors.md) | `namespace`、`import`、`self`、`..`、`try/catch`（含 `dit`/`aau` 方言开关与 `.aau` 预编译加载） |

### 函数参考（`functions/`）
| 文件 | 包含函数（点击按需读取） |
|---|---|
| [functions/kernel.md](functions/kernel.md) | **DIT 内核函数（跨语言共享与平台原语）**：`dit.eval/runFile/langs/dialect`, `shared`, `sync.*`, `aio.*`（20 项含 HTTP 解析与 `cluster`）, `crypto.*`（25 项）, `__rt_zlib.*`, `bundle.*`, `win32`/`posix`/`macos` |
| [functions/global.md](functions/global.md) | **全局函数（Global）**：`type`, `tostring`, `tonumber`, `topointer`, `pcall`, `call`, `callex`, `invoke`, `eval`, `loadcode`, `loadcodex`, `dumpcode`, `error`, `assert*`, `sleep`, `lasterr`, `rget`, `gcdata`, `subscribe/publish` |
| [functions/string.md](functions/string.md) | **字符串管理（string）**：90+ 内置函数（切片/检索/模式匹配/`splitLiteral`/`format`/`hex`/UTF-16/`load`/`save`/`getenv`） |
| [functions/table.md](functions/table.md) | **表与数组管理（table）**：70+ 内置函数（`push`/`pop`/`insert`/`splice`/`sort`/`range`/`clone`/`mix`/`assign`/`next`/`array`/`gc`） |
| [functions/math.md](functions/math.md) | **数学与 64 位整数（math）**：50+ 数学函数与 `math.size64` |
| [functions/time.md](functions/time.md) | **日期与时间（time）**：`time` / `now` / `gmt` / `utc` / `iso8601` / `tick` / `stamp` / `tm.format`（属性兼方法）与加减/差值 |
| [functions/io-fsys.md](functions/io-fsys.md) | **文件与目录（io / fsys / fsys.dlg）**：`io.*` 全量、`io.file` 全方法、`fsys.*` 与跨平台原生对话框 `fsys.dlg` |
| [functions/raw-dll.md](functions/raw-dll.md) | **内存、结构体与外部 DLL（raw）**：`raw.buffer`、`sizeof`、`convert`、`copy`、`malloc`/`realloc`、`loadDll`、`dll.api`（`&` 出参）、原生回调 |
| [functions/thread-fiber.md](functions/thread-fiber.md) | **多线程与协程（thread / fiber）**：`thread.create/invoke/invokeAndWait/waitClose/set/get/add/lock/var/callWnd`、`fiber.*` |
| [functions/com.md](functions/com.md) | **COM 组件自动化（com）**：`CreateObject`/`GetObject`/`Release`/`Variant`/`SafeArray`/`Connect`/`ImplInterface` |
| [functions/stdlib.md](functions/stdlib.md) | **DIT 自研标准库**：`console`, `JSON`, `string.builder`, `inet.http / whttp / url`, `win.ui / plus / win.ui.agent`, `web.view`, `gdip`, `hpsocket`, `crypt / zlib`, `dns / ssh / sftp`, `fsys.excel / word / ppt` |

### 模板与排错
| 文件 | 内容 |
|---|---|
| [recipes.md](recipes.md) | 常见端到端原生优先代码骨架与 AI 高频易错点全量对照表 |
