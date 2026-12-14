# aardio 语言与函数参考索引（面向 AI 编码助手）

> **渐进披露阅读规则**：
> 1. 写任何 aardio 代码前，先看本页「12 条核心规则」。
> 2. **不要一次读取本目录全部文件**。按下方目录树只加载当前任务所需的 1~2 个文件。
> 3. 每个函数库文件均采用统一的 **语法原型 → 参数表 → 返回值 → 出参/副作用 → 注意 → 示例** 格式，顶部带有快速索引表。

---

## 一、12 条必守核心规则

1. **下标从 `1` 开始**：数组 `arr[1]` 与字符串切片 `string.slice(s, 1, 3)` 均从 `1` 计数；负数从末尾倒数。
2. **真假值**：仅 `false`、`null`、`0` 为假；`""` 与 `{}` 均为真。
3. **局部变量加 `var`**：`var x = 1;`；不加 `var` 会写入当前命名空间。
4. **字符串拼接用 `++`**：`+` 仅用于数值加法；`++` 自动转文本并忽略 `null`。
5. **引号规则**：双引号 `"..."` 不转义（写路径与模式串首选）；单引号 `'...'` 解析 `\r\n\t` 等转义。
6. **默认值运算符 `:`**：`a : b` 在 `a` 为 `null`/`false`/`0` 时取 `b`（若 `0` 有效请用 `a !== null ? a : b`）。
7. **循环写法**：计数 `for(i = 1; 10; 1)` 用分号且含终点；表遍历 `for(k, v in t)`；迭代器 `for(x in iter)`。
8. **`owner` 与排序**：`obj.fn()` 自动绑定 `owner == obj`；`table.sort(t, function(next){ return owner < next; })` 比较器只接 1 参。
9. **追加用 `table.push`**：`table.insert(t, v)` 省略位置会插在开头第 `1` 位！
10. **实例化不写 `new`**：`var c = MyClass(arg);`；类内实例为 `this`，在 `class` 内引用外层全局类需加 `..`（如 `..Animal(name)`）。
11. **元方法单下划线**：`obj@ = { _get = ...; _set = ...; _tostring = ...; _add = ...; _call = ... }`。
12. **按需 `import`**：`string`/`table`/`math`/`time`/`io`/`raw`/`thread`/`fiber` 及 DIT 跨语言内核模块（`dit`/`shared`/`sync`/`aio`/`crypto`/`__rt_zlib`/`bundle`）已内置无需导入；`JSON`/`console`/`fsys`/`inet.http`/`win.ui`/`web.view`/`gdip`/`hpsocket`/`crypt`/`zlib`/`dns`/`ssh`/`sftp`/`fsys.excel`/`string.builder` 需先 `import`。

---

## 二、按需查阅目录（渐进披露）

### 语言参考（`language/`）
| 文件 | 涵盖主题 |
|---|---|
| [language/01-overview-and-types.md](language/01-overview-and-types.md) | 入门约定、7 种数据类型逐行表、真假值、单双引号与转义符表 |
| [language/02-variables-and-operators.md](language/02-variables-and-operators.md) | 变量/常量/作用域、**全部运算符逐行作用表**与优先级 |
| [language/03-control-flow.md](language/03-control-flow.md) | `if/elseif/else`、`select/case`、3 种 `for`、`while`/`do..while` |
| [language/04-functions-and-owner.md](language/04-functions-and-owner.md) | 函数、`lambda`、多返回值、`...` 变参、`owner` |
| [language/05-tables-classes-meta.md](language/05-tables-classes-meta.md) | `table`、`class`/`ctor`/`this`/继承、元表 `@` 逐行元方法表 |
| [language/06-modules-and-errors.md](language/06-modules-and-errors.md) | `namespace`、`import`、`self`、`..`、`try/catch` |

### 函数参考（`functions/`）
| 文件 | 包含函数（点击按需读取） |
|---|---|
| [functions/kernel.md](functions/kernel.md) | **DIT 内核函数（跨语言共享与平台原语）**：`dit.eval/runFile/langs`, `shared`, `sync.atomic/buffer/channel/stats`, `aio.*`（TCP/TLS/UDP/文件/多核 `workers`）, `crypto.*`, `__rt_zlib.*`, `bundle.*`, `win32`/`com`/`posix`/`macos` |
| [functions/global.md](functions/global.md) | **全局函数（Global）**：`type`, `tostring`, `tonumber`, `topointer`, `pcall`, `call`, `invoke`, `eval`, `loadcode`, `error`, `assert`, `sleep`, `lasterr`, `rget` |
| [functions/string.md](functions/string.md) | **字符串管理（string）**：`string.len`, `string.left`, `string.right`, `string.slice`, `string.find`, `string.match`, `string.gmatch`, `string.replace`, `string.indexOf`, `string.startsWith`, `string.endsWith`, `string.split`, `string.splitLiteral`, `string.join`, `string.trim`, `string.format`, `string.hex / string.unhex`, `string.toUtf16 / string.fromUtf16`, `string.load`, `string.save` |
| [functions/table.md](functions/table.md) | **表与数组管理（table）**：`table.push`, `table.pop`, `table.append`, `table.insert`, `table.remove`, `table.splice`, `table.sort`, `table.reverse`, `table.unique`, `table.slice`, `table.concat`, `table.clone`, `table.unpack`, `table.tostring`, `table.next`, `table.isArray`, `table.mix / table.assign` |
| [functions/math.md](functions/math.md) | **数学与 64 位整数（math）**：`math.abs / floor / ceil / round`, `math.min / max / random`, `math.size64` |
| [functions/time.md](functions/time.md) | **日期与时间（time）**：`time / time.now / time.gmt / time.iso8601`, `time.tick / time.stamp`, `time 实例方法（加减 / 差值 / 时区）` |
| [functions/io-fsys.md](functions/io-fsys.md) | **文件与目录（io / fsys）**：`io.print`, `io.fullpath / exist / splitpath / joinpath / createDir / remove`, `io.open / io.file`, `io.file 读写与定位方法`, `fsys.enum`, `fsys.copy / move / delete / createDir / getTempDir` |
| [functions/raw-dll.md](functions/raw-dll.md) | **内存、结构体与外部 DLL（raw）**：`raw.buffer`, `raw.sizeof`, `raw.convert`, `raw.copy / raw.realloc / raw.tostring / raw.toPointer`, `raw.loadDll`, `dll.api（外部函数声明与 & 输出参数）`, `raw.tostdcall / raw.tocdecl` |
| [functions/thread-fiber.md](functions/thread-fiber.md) | **多线程与协程（thread / fiber）**：`thread.create / thread.waitClose`, `thread.invoke / thread.invokeAndWait`, `thread.set / thread.get / thread.add`, `thread.lock`, `fiber.create / resume / yield / status` |
| [functions/com.md](functions/com.md) | **COM 组件自动化（com）**：`com.CreateObject / com.GetObject`, `com.Release / com.IsObject / com.IsIUnknown / com.ImplInterface`, `com.Variant / com.SafeArray` |
| [functions/stdlib.md](functions/stdlib.md) | **DIT 自研标准库**：`console`, `JSON`, `string.builder`, `inet.http / whttp`, `win.ui / win.sys.* / win.gfx.* / win.runtime.* / win.ui.agent`, `web.view`, `gdip`, `hpsocket`, `crypt / zlib`, `dns / ssh / sftp`, `fsys.excel / word / ppt` |

> 完整一表速查（① 内核函数 + ② 自研 `lib/` 标准库全览）：[../FUNCTION-REFERENCE.md](../FUNCTION-REFERENCE.md)

### 模板与排错
| 文件 | 内容 |
|---|---|
| [recipes.md](recipes.md) | 常见端到端代码骨架与 AI 高频易错点对照表 |
