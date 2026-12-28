# 函数参考 · 字符串管理（string）

> 返回总索引：[README.md](../README.md)

已内置，无需 `import`。字符串不可变，所有处理函数均返回新串；索引从 `1` 开始，负数从末尾倒数；处理中文按字符计数时传入 `chars = true`。

## 函数索引

| 函数 | 简介 | 出参 / 副作用 |
|---|---|---|
| `string.len` | 获取字符串的 UTF-8 字符个数（中英文均计为 1）。 | 无。 |
| `string.left` | 从字符串左侧截取指定长度的子串。 | 无（不修改原字符串）。 |
| `string.right` | 从字符串右侧截取指定长度的子串。 | 无。 |
| `string.slice` | 按起止区间 `[start, stop]` 截取子串（闭区间）。 | 无。 |
| `string.find` | 在字符串中按模式串查找首次匹配的位置及捕获分组。 | 无。 |
| `string.match` | 按模式串提取首次匹配的捕获分组（或整段匹配文本）。 | 无。 |
| `string.gmatch` | 返回一个迭代器函数，用于循环提取字符串中的全部匹配项。 | 无。 |
| `string.replace` | 按模式串替换字符串中的匹配内容。 | 无（不修改原字符串）。 |
| `string.indexOf` | 按普通字面文本正向查找子串（不解析模式符号）。 | 无。 |
| `string.startsWith` | 判断字符串是否以指定前缀开头。 | 无。 |
| `string.endsWith` | 判断字符串是否以指定后缀结尾。 | 无。 |
| `string.split` | 按分隔字符集合将字符串拆分为数组。 | 无。 |
| `string.splitLiteral` | 按完整的固定字面子串拆分字符串为数组。 | 无。 |
| `string.join` | 用指定分隔符将字符串数组连接为单个字符串。 | 无。 |
| `string.trim` | 去除字符串首尾的空白字符或指定字符集。 | 无。 |
| `string.upper / string.lower` | 将字符串中的英文字母全部转为大写或小写。 | 无。 |
| `string.format` | 按类似 C `printf` 的格式模板拼接生成字符串。 | 无。 |
| `string.hex / string.unhex` | 在原始字节串与十六进制编码字符串之间互转。 | 无。 |
| `string.toUtf16 / string.fromUtf16` | 在 UTF-8 字符串与 Windows 宽字符（UTF-16LE）之间互转。 | 无。 |
| `string.load` | 一次性将整个文件读取为字符串。 | 读取磁盘文件。 |
| `string.save` | 一次性将字符串或二进制数据写入指定文件。 | 创建、覆盖或追加修改磁盘文件。 |

### 模式匹配常用符号一览（用于 `string.find` / `match` / `gmatch` / `replace`）

| 符号 | 匹配含义 | 取反写法 |
|---|---|---|
| `\d` | 数字 `0-9` | `\D`（非数字） |
| `\w` | 字母、数字或下划线 | `\W`（非单词字符） |
| `\s` | 空白字符（空格、制表符、换行） | `\S`（非空白） |
| `\a` | 英文字母 `A-Z` / `a-z` | `\A`（非字母） |
| `.` | 除换行外的任意单字符 | — |
| `+` / `*` / `?` | 1 次或多次 / 0 次或多次 / 0 次或 1 次 | — |
| `^` / `$` | 匹配字符串开头 / 匹配字符串结尾 | — |
| `(...)` | 捕获分组（在 `replace` 中可用 `\1`..`\9` 引用） | — |
| `[abc]` | 字符集合（匹配括号内任意单个字符） | `[^abc]`（不在集合内） |

---

## `string.len`

获取字符串的 UTF-8 字符个数（中英文均计为 1）。

```aardio
string.len(str)
```

**参数**

| 参数 | 说明 |
|---|---|
| `str` | [必需] 目标字符串。 |

**返回值**：成功：返回字符个数（非负整数）。

**出参 / 副作用**：无。

**注意**：`#str` 返回字节数，`string.len(str)` 返回 UTF-8 字符数。

```aardio
var s = "你好AB";
io.print("字节数:", #s);            // 8
io.print("字符数:", string.len(s)); // 4
```

## `string.left`

从字符串左侧截取指定长度的子串。

```aardio
string.left(str, count [, chars = false])
```

**参数**

| 参数 | 说明 |
|---|---|
| `str` | [必需] 源字符串。 |
| `count` | [必需] 截取长度。正数表示取开头 `count` 个单位；负数表示从末尾反向倒数定位（如 `-2` 保留至倒数第 2 位，即去掉最后 1 位）。 |
| `chars` | [可选] 是否按 UTF-8 字符计数，默认 `false`（按字节）。截取中文请传 `true`。 |

**返回值**：成功：返回截取后的新字符串（长度不足或为 0 时返回 `""`）。

**出参 / 副作用**：无（不修改原字符串）。

**注意**：负数 `count` 按 `总长 + count + 1` 计算（例如 `string.left("abcdef", -2) == "abcde"`）。

```aardio
io.print(string.left("abcdef", 3));         // abc
io.print(string.left("abcdef", -2));        // abcde
io.print(string.left("你好世界", 2, true));  // 你好
```

## `string.right`

从字符串右侧截取指定长度的子串。

```aardio
string.right(str, count [, chars = false])
```

**参数**

| 参数 | 说明 |
|---|---|
| `str` | [必需] 源字符串。 |
| `count` | [必需] 截取长度。正数表示取末尾 `count` 个单位；负数表示从开头跳过若干位后取右侧剩余部分。 |
| `chars` | [可选] 是否按 UTF-8 字符计数，默认 `false`（按字节）。 |

**返回值**：成功：返回截取后的新字符串。

**出参 / 副作用**：无。

**注意**：负数 `count` 同样按 `总长 + count + 1` 从右侧取长（如 `string.right("abcdef", -2) == "bcdef"`）。

```aardio
io.print(string.right("abcdef", 2));         // ef
io.print(string.right("你好世界", 2, true));  // 世界
```

## `string.slice`

按起止区间 `[start, stop]` 截取子串（闭区间）。

```aardio
string.slice(str, start [, stop = -1 [, chars = false]])
```

**参数**

| 参数 | 说明 |
|---|---|
| `str` | [必需] 源字符串。 |
| `start` | [必需] 起始位置（从 `1` 开始；负数从末尾倒数，如 `-1` 表示最后一位）。 |
| `stop` | [可选] 结束位置（包含该位置，默认 `-1` 即截到末尾）。 |
| `chars` | [可选] 是否按 UTF-8 字符索引，默认 `false`（按字节）。 |

**返回值**：成功：返回区间内的子串（若区间无效返回 `""`）。

**出参 / 副作用**：无。

**注意**：同时支持 `string.sub`（字节切片）；中文区间统一用 `string.slice(s, i, j, true)`。

```aardio
io.print(string.slice("abcdef", 2, 4));        // bcd
io.print(string.slice("abcdef", -3));          // def
io.print(string.slice("你好aardio", 2, 4, true)); // 好aa
```

## `string.find`

在字符串中按模式串查找首次匹配的位置及捕获分组。

```aardio
string.find(str, pattern [, startPos = 1])
```

**参数**

| 参数 | 说明 |
|---|---|
| `str` | [必需] 源字符串。 |
| `pattern` | [必需] 模式串（支持 `\d`、`\w`、`(...)` 等模式符号；普通查找请用 `string.indexOf`）。 |
| `startPos` | [可选] 开始搜索的字节位置（默认 `1`，负数从末尾倒数）。 |

**返回值**：成功：返回 `起始位置, 结束位置 [, 捕获组1, 捕获组2, ...]`。 失败（未找到）：返回 `null`。

**出参 / 副作用**：无。

**注意**：写模式串优先用双引号（如 `"\d+"`），避免单引号吞掉反斜杠。

```aardio
var i, j, num = string.find("ver=46.2", "(\d+)");
io.print(i, j, num); // 5  6  46
```

## `string.match`

按模式串提取首次匹配的捕获分组（或整段匹配文本）。

```aardio
string.match(str, pattern [, startPos = 1])
```

**参数**

| 参数 | 说明 |
|---|---|
| `str` | [必需] 源字符串。 |
| `pattern` | [必需] 模式串；包含 `(...)` 时返回各捕获组，不含括号时返回整段匹配串。 |
| `startPos` | [可选] 起始搜索位置（默认 `1`）。 |

**返回值**：成功：返回匹配的一个或多个字符串。 失败：返回 `null`。

**出参 / 副作用**：无。

**注意**：有捕获组只返回捕获组，无捕获组返回整体匹配。

```aardio
var key, val = string.match("port=8080", "(\w+)=(\d+)");
io.print(key, val); // port  8080
```

## `string.gmatch`

返回一个迭代器函数，用于循环提取字符串中的全部匹配项。

```aardio
for(m1 [, m2, ...] in string.gmatch(str, pattern)) { ... }
```

**参数**

| 参数 | 说明 |
|---|---|
| `str` | [必需] 源字符串。 |
| `pattern` | [必需] 模式串。 |

**返回值**：返回一个迭代器函数，每次调用产出下一组匹配结果，结束时返回 `null`。

**出参 / 副作用**：无。

**注意**：标准写法配合 `for(m in string.gmatch(s, pat))`。

```aardio
for(k, v in string.gmatch("a=1;b=2;c=3", "(\w+)=(\d+)")) {
    io.print(k, "->", v);
}
```

## `string.replace`

按模式串替换字符串中的匹配内容。

```aardio
string.replace(str, pattern, repl [, maxCount])
```

**参数**

| 参数 | 说明 |
|---|---|
| `str` | [必需] 源字符串。 |
| `pattern` | [必需] 模式串（注意 `.`、`+`、`*`、`[` 等特殊符号需用 `\` 转义）。 |
| `repl` | [必需] 替换目标：可为字符串（支持 `\1`..`\9` 引用捕获组）、回调函数 `function(c1, ...)` 或查表 `table`。 |
| `maxCount` | [可选] 最大替换次数；省略表示替换全部匹配。 |

**返回值**：返回 `替换后的新字符串, 实际替换次数`。

**出参 / 副作用**：无（不修改原字符串）。

**注意**：返回 2 个值；若只传给单参函数且不想要第 2 个返回值，可用 `(string.replace(...))`。

```aardio
var s1, n1 = string.replace("a1b2c3", "\d", "#");
io.print(s1, n1); // a#b#c#  3

var s2 = string.replace("10, 20", "\d+", function(m){
    return tostring(tonumber(m) * 2);
});
io.print(s2);     // 20, 40
```

## `string.indexOf`

按普通字面文本正向查找子串（不解析模式符号）。

```aardio
string.indexOf(str, sub [, startPos = 1])
```

**参数**

| 参数 | 说明 |
|---|---|
| `str` | [必需] 源字符串。 |
| `sub` | [必需] 要查找的纯文本子串（其中的 `.`、`[`、`*` 等均按字面字符处理）。 |
| `startPos` | [可选] 起始搜索位置（默认 `1`）。 |

**返回值**：成功：返回 `起始位置, 结束位置`。 失败（未找到）：返回 `null`。

**出参 / 副作用**：无。

**注意**：反向查找用 `string.lastIndexOf(str, sub)`。

```aardio
var i, j = string.indexOf("a.b.c", ".");
var li, lj = string.lastIndexOf("a.b.c", ".");
io.print(i, j, li, lj); // 2  2  4  4
```

## `string.startsWith`

判断字符串是否以指定前缀开头。

```aardio
string.startsWith(str, prefix [, ignoreCase = false])
```

**参数**

| 参数 | 说明 |
|---|---|
| `str` | [必需] 源字符串。 |
| `prefix` | [必需] 前缀文本。 |
| `ignoreCase` | [可选] 是否忽略英文字母大小写，默认 `false`。 |

**返回值**：匹配返回 `true`，否则返回 `false`。

**出参 / 副作用**：无。

**注意**：判断后缀用 `string.endsWith(str, suffix, ignoreCase)`。

```aardio
io.print(string.startsWith("Hello", "hel", true)); // true
io.print(string.endsWith("a.JSON", ".json", true)); // true
```

## `string.endsWith`

判断字符串是否以指定后缀结尾。

```aardio
string.endsWith(str, suffix [, ignoreCase = false])
```

**参数**

| 参数 | 说明 |
|---|---|
| `str` | [必需] 源字符串。 |
| `suffix` | [必需] 后缀文本。 |
| `ignoreCase` | [可选] 是否忽略英文字母大小写，默认 `false`。 |

**返回值**：匹配返回 `true`，否则返回 `false`。

**出参 / 副作用**：无。

**注意**：纯字面比较，无模式转义问题。

```aardio
io.print(string.endsWith("report.PDF", ".pdf", true)); // true
```

## `string.split`

按分隔字符集合将字符串拆分为数组。

```aardio
string.split(str [, sep, limit])
```

**参数**

| 参数 | 说明 |
|---|---|
| `str` | [必需] 源字符串。 |
| `sep` | [可选] 分隔字符集合（注意：`sep` 中的**任意单个字符**都会触发拆分，如 `",;"` 同时按逗号和分号拆）。 |
| `limit` | [可选] 最大拆分份数限制。 |

**返回值**：返回拆分后的字符串数组 `table`。

**出参 / 副作用**：无。

**注意**：若要按完整多字符子串（如 `"::"`、`"\r\n"`）拆分，请使用 `string.splitLiteral`。

```aardio
var parts = string.split("a,b;c", ",;");
io.print(table.tostring(parts)); // {"a";"b";"c"}
```

## `string.splitLiteral`

按完整的固定字面子串拆分字符串为数组。

```aardio
string.splitLiteral(str, sep)
```

**参数**

| 参数 | 说明 |
|---|---|
| `str` | [必需] 源字符串。 |
| `sep` | [必需] 完整的分隔子串（按整体字面匹配，不拆成单字符）。 |

**返回值**：返回拆分后的字符串数组 `table`。

**出参 / 副作用**：无。

**注意**：多字符分隔符（`"::"`、`"---"`、`"\r\n"`）首选此函数。

```aardio
var rows = string.splitLiteral("x::y::z", "::");
io.print(string.join(rows, " | ")); // x | y | z
```

## `string.join`

用指定分隔符将字符串数组连接为单个字符串。

```aardio
string.join(arr [, sep = ""])
```

**参数**

| 参数 | 说明 |
|---|---|
| `arr` | [必需] 字符串数组 `table`。 |
| `sep` | [可选] 元素之间的连接分隔符，默认空串 `""`。 |

**返回值**：返回拼接后的新字符串。

**出参 / 副作用**：无。

**注意**：合并字符串数组用 `string.join`，不要错用 `table.concat`（后者是合并多个数组表）。

```aardio
io.print(string.join({ "apple", "banana", "pear" }, ", ")); // apple, banana, pear
```

## `string.trim`

去除字符串首尾的空白字符或指定字符集。

```aardio
string.trim(str [, chars])   // 单侧：string.trimleft / string.trimright
```

**参数**

| 参数 | 说明 |
|---|---|
| `str` | [必需] 源字符串。 |
| `chars` | [可选] 要剔除的字符集合；省略时默认去除空格、制表符、回车与换行。 |

**返回值**：返回修剪后的新字符串。

**出参 / 副作用**：无。

**注意**：仅去左侧用 `string.trimleft`，仅去右侧用 `string.trimright`。

```aardio
io.print("[" ++ string.trim('  hello \r\n') ++ "]"); // [hello]
io.print(string.trimright("C:\dir\\", "\"));      // C:\dir
```

## `string.upper / string.lower`

将字符串中的 ASCII 英文字母转为全大写或全小写（非 ASCII 中文原样保留）。

```aardio
string.upper(str)  |  string.lower(str)
```

**返回值**：返回转换后的新字符串（不修改原串）。

```aardio
io.print(string.upper("Hello 世界")); // HELLO 世界
io.print(string.lower("ABC-123"));    // abc-123
```

## `string.format`

按类似 C `printf` 的格式模板拼接生成字符串。

```aardio
string.format(fmt [, arg1, arg2, ...])
```

**参数**

| 参数 | 说明 |
|---|---|
| `fmt` | [必需] 格式模板，常用占位符：`%s` 字符串、`%d` 整数、`%f` 小数（如 `%.2f`）、`%x`/`%X` 十六进制（如 `%04X`）、`%%` 百分号本身。 |
| `arg1, ...` | [可选] 与占位符一一对应的参数。 |

**返回值**：返回格式化后的新字符串。

**出参 / 副作用**：无。

**注意**：占位符类型需与实参匹配（数字用 `%d`/`%f`/`%X`，文本用 `%s`）。

```aardio
io.print(string.format("ID=%04X, price=%.2f, name=%s", 26, 9.5, "book"));
// ID=001A, price=9.50, name=book
```

## `string.hex / string.unhex`

在原始字节串与十六进制编码字符串之间互转。

```aardio
string.hex(str [, prefix = ""])  |  string.unhex(hexStr [, prefix = ""])
```

**参数**

| 参数 | 说明 |
|---|---|
| `str / hexStr` | [必需] 原始字符串或十六进制文本。 |
| `prefix` | [可选] 每个字节前的分隔/前缀标记（例如 URL 编码传 `"%"`，空格分隔传 `" "`）。 |

**返回值**：`string.hex` 返回编码字符串；`string.unhex` 成功返回解码字符串，格式非法时返回 `null`。

**出参 / 副作用**：无。

**注意**：`unhex` 传入 `prefix`（如 `"%"`）时会透传非前缀字符并仅解码前缀后的两位 hex。

```aardio
var h = string.hex("AB", "%");
io.print(h);                     // %41%42
io.print(string.unhex("%2Fx.gif", "%")); // /x.gif
```

## `string.toUtf16 / string.fromUtf16`

在 UTF-8 字符串与 Windows 宽字符（UTF-16LE）之间互转。

```aardio
string.toUtf16(str [, codepage = 65001])  |  string.fromUtf16(utf16Str [, codepage = 65001 [, len]])
```

**参数**

| 参数 | 说明 |
|---|---|
| `str / utf16Str` | [必需] 源字符串。 |
| `codepage` | [可选] 目标/源多字节代码页，默认 `65001`（UTF-8）；GBK 为 `936`。 |
| `len` | [可选] `fromUtf16` 要转换的宽字符长度；传 `-1` 表示自动在首个 UTF-16 `0x0000` 结束符处截断。 |

**返回值**：返回转换后的字符串。

**出参 / 副作用**：无。

**注意**：从 Windows 注册表或原生 API 拿到定长含尾零的 UTF-16 缓冲时，`len` 传 `-1` 可自动去掉尾部空字符。

```aardio
var u = string.toUtf16("你好");
io.print(#u, string.fromUtf16(u, 65001, -1)); // 4  你好
```

## `string.load`

一次性将整个文件读取为字符串。

```aardio
string.load(path)
```

**参数**

| 参数 | 说明 |
|---|---|
| `path` | [必需] 文件路径（以 `/` 开头表示程序所在目录）。 |

**返回值**：成功：返回文件全部字节内容字符串。 失败（文件不存在或无权限）：返回 `null`。

**出参 / 副作用**：读取磁盘文件。

**注意**：小文件首选；大文件请改用 `io.open` 流式读取。

```aardio
// var content = string.load("/config.json");
io.print(type(string.load)); // function
```

## `string.save`

一次性将字符串或二进制数据写入指定文件。

```aardio
string.save(path, data [, append = false])
```

**参数**

| 参数 | 说明 |
|---|---|
| `path` | [必需] 目标文件路径。 |
| `data` | [必需] 要写入的字符串或缓冲区数据。 |
| `append` | [可选] 是否追加写入，默认 `false`（覆盖原文件）。 |

**返回值**：成功：返回 `true`。 失败：返回 `null, 错误信息`。

**出参 / 副作用**：创建、覆盖或追加修改磁盘文件。

**注意**：写入前确保父目录已存在（必要时先调 `io.createDir`）。

```aardio
// var ok, err = string.save("/note.txt", "hello");
io.print(type(string.save)); // function
```
