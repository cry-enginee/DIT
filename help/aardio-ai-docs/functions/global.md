# 函数参考 · 全局函数（Global）

> 返回总索引：[README.md](../README.md)

启动即内置的全局基础函数，无需 `import` 即可在任意位置调用。

## 函数索引

| 函数 | 简介 | 出参 / 副作用 |
|---|---|---|
| `type` | 获取任意值的类型名称（及原生扩展子类型）。 | 无。 |
| `tostring` | 将任意值转换为字符串，数值支持按指定进制输出。 | 无。 |
| `tonumber` | 将字符串或支持 `_tonumber` 的对象解析为数值。 | 无。 |
| `topointer` | 将整数地址、指针或支持 `_topointer` 的对象转换为指针值。 | 无。 |
| `pcall` | 在受保护模式下调用函数，捕获运行时异常而不中断程序。 | 取决于被调函数 `fn` 本身。 |
| `call` | 在受保护模式下以指定 `owner` 对象调用函数。 | 取决于 `fn`（可能会修改 `ownerObj`）。 |
| `invoke` | 以指定 `owner` 对象直接调用函数（不拦截异常）。 | 取决于 `fn`。 |
| `eval` | 动态计算一段表达式字符串并返回结果。 | 取决于表达式内容。 |
| `loadcode` | 将源代码字符串或 `.aardio` 文件编译为可调用的函数。 | 编译阶段无副作用；调用返回的函数时才会执行其中的代码。 |
| `error` | 主动抛出一个运行时错误，中断当前正常执行流程。 | 中断当前调用栈。 |
| `assert` | 断言条件为真；若为假则抛出错误，若为真则原样返回全部参数。 | 条件为假时中断执行流。 |
| `sleep` | 使当前线程休眠暂停指定毫秒数。 | 阻塞当前线程。 |
| `lasterr` | 获取最近一次 Windows 系统 API 调用失败的错误描述与错误码（仅 Windows）。 | 无。 |
| `rget` | 从多返回值序列中截取从第 `idx` 个开始的全部值。 | 无。 |

---

## `type`

获取任意值的类型名称（及原生扩展子类型）。

```aardio
type(val)
```

**参数**

| 参数 | 说明 |
|---|---|
| `val` | [必需] 要检测类型的任意值。 |

**返回值**：成功：返回 1~2 个字符串。第 1 个为基本类型名（`"null"`、`"boolean"`、`"number"`、`"string"`、`"table"`、`"function"`、`"pointer"`、`"cdata"` 等）；若是原生扩展对象，第 2 个为子类型名（如 `"buffer"`、`"io.file"`、`"math.size64"`）。

**出参 / 副作用**：无。

**注意**：判断数组还是字典应结合 `table.isArray(t)`。

```aardio
io.print(type(123));            // number
io.print(type({ 1, 2 }));       // table
io.print(type(raw.buffer(4)));  // buffer
```

## `tostring`

将任意值转换为字符串，数值支持按指定进制输出。

```aardio
tostring(val [, radix = 10])
```

**参数**

| 参数 | 说明 |
|---|---|
| `val` | [必需] 要转换的值。 |
| `radix` | [可选] 转换进制（`2` ~ `36`，默认 `10`），仅当 `val` 为数值时生效。 |

**返回值**：成功：返回转换后的字符串。

**出参 / 副作用**：无。

**注意**：若对象元表定义了 `_tostring`，会自动调用之。

```aardio
io.print(tostring(255));     // 255
io.print(tostring(255, 16)); // ff
io.print(tostring(true));    // true
```

## `tonumber`

将字符串或支持 `_tonumber` 的对象解析为数值。

```aardio
tonumber(val [, radix = 10])
```

**参数**

| 参数 | 说明 |
|---|---|
| `val` | [必需] 待解析的字符串、数值或支持 `_tonumber` 的对象。 |
| `radix` | [可选] 解析进制（`2` ~ `36`，默认 `10`）。 |

**返回值**：成功：返回 `数值, 实际解析消耗的字符数`。 失败：无法解析为有效数字时返回 `null`。

**出参 / 副作用**：无。

**注意**：解析失败返回 `null`，不会抛出异常；对 `"123abc"` 会返回 `123, 3`。

```aardio
io.print(tonumber("42"));       // 42  2
io.print(tonumber("FF", 16));   // 255  2
io.print(tonumber("abc"));      // null
```

## `topointer`

将整数地址、指针或支持 `_topointer` 的对象转换为指针值。

```aardio
topointer(val)
```

**参数**

| 参数 | 说明 |
|---|---|
| `val` | [必需] 数值地址、指针或定义了 `_topointer` 元方法的对象。 |

**返回值**：成功：返回 `pointer` 指针值。 失败：无法转换或地址为 0 时返回 `null`。

**出参 / 副作用**：无。

**注意**：调用外部 DLL 需要将整数句柄转为指针时常用。

```aardio
var p = topointer(0x1000);
io.print(type(p), p != null); // pointer  true
```

## `pcall`

在受保护模式下调用函数，捕获运行时异常而不中断程序。

```aardio
pcall(fn [, arg1, arg2, ...])
```

**参数**

| 参数 | 说明 |
|---|---|
| `fn` | [必需] 要调用的函数。 |
| `arg1, ...` | [可选] 依次传递给 `fn` 的实参。 |

**返回值**：成功：返回 `true, fn的返回值1, fn的返回值2, ...`。 失败（抛出异常）：返回 `false, 错误信息`。

**出参 / 副作用**：取决于被调函数 `fn` 本身。

**注意**：`pcall` 第 2 参数直接是 `fn` 的第 1 实参（不带 `owner`）；需传 `owner` 请用 `call`。

```aardio
var safeDiv = function(a, b){
    if(b == 0) error("除数不能为 0", 2);
    return a / b;
};
var ok, res = pcall(safeDiv, 10, 0);
io.print(ok, res); // false  除数不能为 0
```

## `call`

在受保护模式下以指定 `owner` 对象调用函数。

```aardio
call(fn, ownerObj [, arg1, arg2, ...])
```

**参数**

| 参数 | 说明 |
|---|---|
| `fn` | [必需] 要调用的函数。 |
| `ownerObj` | [必需] 在 `fn` 内部作为 `owner` 的对象（不需要时可传 `null`）。 |
| `arg1, ...` | [可选] 依次传递给 `fn` 的实参。 |

**返回值**：成功：返回 `true, fn的返回值...`。 失败（抛出异常）：返回 `false, 错误信息`。

**出参 / 副作用**：取决于 `fn`（可能会修改 `ownerObj`）。

**注意**：注意与 `pcall` 的参数区别：`call` 第 2 参是 `ownerObj`，第 3 参起才是 `fn` 的实参。

```aardio
var say = function(prefix){ return prefix ++ ":" ++ owner.name; };
var ok, text = call(say, { name = "Bob" }, "Hi");
io.print(ok, text); // true  Hi:Bob
```

## `invoke`

以指定 `owner` 对象直接调用函数（不拦截异常）。

```aardio
invoke(fn, ownerObj [, arg1, arg2, ...])
```

**参数**

| 参数 | 说明 |
|---|---|
| `fn` | [必需] 要调用的函数。 |
| `ownerObj` | [必需] 作为 `fn` 内部 `owner` 的对象。 |
| `arg1, ...` | [可选] 透传给 `fn` 的实参。 |

**返回值**：直接返回 `fn` 的全部返回值（不附带 `true/false` 状态前缀）。

**出参 / 副作用**：取决于 `fn`。

**注意**：与 `call` 的唯一区别是不捕获异常、直接原样返回结果。

```aardio
var show = function(tag){ return tag ++ "=" ++ owner.id; };
io.print(invoke(show, { id = 99 }, "UID")); // UID=99
```

## `eval`

动态计算一段表达式字符串并返回结果。

```aardio
eval(expr)
```

**参数**

| 参数 | 说明 |
|---|---|
| `expr` | [必需] 合法的 aardio 表达式字符串（如 `"1 + 2 * 3"` 或 `"{ a = 1 }"`）。 |

**返回值**：成功：返回表达式的计算结果。 失败：表达式存在语法或运行错误时抛出异常。

**出参 / 副作用**：取决于表达式内容。

**注意**：不可用于解析不可信外部数据；解析 JSON 请用 `JSON.tryParse`。

```aardio
io.print(eval("10 + 20 * 3")); // 70
var t = eval("{ x = 1; y = 2 }");
io.print(t.x, t.y);            // 1  2
```

## `loadcode`

将源代码字符串或 `.aardio` 文件编译为可调用的函数。

```aardio
loadcode(codeOrPath)
```

**参数**

| 参数 | 说明 |
|---|---|
| `codeOrPath` | [必需] 源代码字符串或脚本文件路径。 |

**返回值**：成功：返回编译后的函数对象。 失败：返回 `null, 错误信息`。

**出参 / 副作用**：编译阶段无副作用；调用返回的函数时才会执行其中的代码。

**注意**：编译后的函数支持接收实参（函数内通过 `...` 获取）。

```aardio
var fn, err = loadcode("var x = ...; return x * x;");
if(fn) io.print(fn(9)); // 81
```

## `error`

主动抛出一个运行时错误，中断当前正常执行流程。

```aardio
error(msg [, level = 1])
```

**参数**

| 参数 | 说明 |
|---|---|
| `msg` | [必需] 错误信息字符串或异常对象。 |
| `level` | [可选] 报错定位层级，默认 `1`（当前函数）；传 `2` 将报错行号归责到调用方，传 `0` 不附加位置前缀。 |

**返回值**：不返回（直接跳转到外层 `try / catch` 或 `pcall`）。

**出参 / 副作用**：中断当前调用栈。

**注意**：编写工具函数做参数校验时，推荐传 `level = 2`。

```aardio
var ok, err = pcall(function(){
    error("参数不能为空", 2);
});
io.print(ok, err);
```

## `assert`

断言条件为真；若为假则抛出错误，若为真则原样返回全部参数。

```aardio
assert(cond [, msg, ...])
```

**参数**

| 参数 | 说明 |
|---|---|
| `cond` | [必需] 判断条件（`false`、`null`、`0` 视为失败）。 |
| `msg` | [可选] 断言失败时抛出的错误信息。 |
| `...` | [可选] 其他附带参数，断言成功时会原样一并返回。 |

**返回值**：成功：原样返回传入的所有参数。 失败：抛出错误。

**出参 / 副作用**：条件为假时中断执行流。

**注意**：可直接包裹返回 `(值, err)` 的函数：`var f = assert(io.open(p))`。

```aardio
var a, b = assert(100, "不可能失败");
io.print(a, b); // 100  不可能失败
```

## `sleep`

使当前线程休眠暂停指定毫秒数。

```aardio
sleep(ms)
```

**参数**

| 参数 | 说明 |
|---|---|
| `ms` | [必需] 休眠时长，单位为毫秒（`ms`）。 |

**返回值**：无返回值（`null`）。

**出参 / 副作用**：阻塞当前线程。

**注意**：GUI 主线程避免长时间 `sleep`，应改用 `winform.setTimeout` 或工作线程。

```aardio
var t0 = time.tick();
sleep(10);
io.print("经过毫秒:", time.tick() - t0);
```

## `lasterr`

获取最近一次 Windows 系统 API 调用失败的错误描述与错误码（仅 Windows）。

```aardio
lasterr([errCode])
```

**参数**

| 参数 | 说明 |
|---|---|
| `errCode` | [可选] 指定 Windows 错误码；省略时自动读取当前线程最近一次系统错误码。 |

**返回值**：返回 `错误描述文本, 错误码整数`（无错误时错误码为 `0`）。

**出参 / 副作用**：无。

**注意**：仅在 Windows 平台调用外部系统 API 失败后排查原因使用。

```aardio
var msg, code = lasterr(5);
io.print(code, msg);
```

## `rget`

从多返回值序列中截取从第 `idx` 个开始的全部值。

```aardio
rget(idx, val1, val2, ...)
```

**参数**

| 参数 | 说明 |
|---|---|
| `idx` | [必需] 起始位置（从 `1` 开始；负数表示从末尾倒数，如 `-1` 取最后一个）。 |
| `val1, ...` | [必需] 多个输入值或一个多返回值函数调用。 |

**返回值**：返回从 `idx` 位置起到末尾的全部值。

**出参 / 副作用**：无。

**注意**：只想取多返回值函数的第 2 个结果时可写 `var n = rget(2, string.replace(...))`。

```aardio
var count = rget(2, string.replace("a1b2c3", "\d", "#"));
io.print("替换次数:", count); // 3
```
