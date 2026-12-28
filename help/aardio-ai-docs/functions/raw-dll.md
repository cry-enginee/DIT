# 函数参考 · 内存、结构体与外部 DLL（raw）

> 返回总索引：[README.md](../README.md)

已内置，无需 `import`。无需编写 C 胶水代码即可直接操作内存缓冲、定义结构体并调用 Windows API 或外部 DLL。

## 函数索引

| 函数 | 简介 | 出参 / 副作用 |
|---|---|---|
| `raw.buffer` | 分配一块可原地修改的字节缓冲区（常用于二进制处理与 DLL 缓冲接收）。 | ⚠ 支持 `buf[i] = byte`、`io.file.readBuffer… |
| `raw.sizeof` | 计算结构体表或类型在内存中的字节大小（含自然对齐）。 | 无。 |
| `raw.convert` | 将缓冲区、字符串或内存指针中的数据按结构体布局解包写入结构体表。 | ⚠ 原地更新 `dstStruct` 的各个字段值。 |
| `raw.copy / raw.realloc / raw.tostring / raw.toPointer` | 底层内存拷贝、动态分配、指针转字符串与获取缓冲区地址。 | `raw.copy` 原地写入 `dst`；`raw.realloc` 分配或释… |
| `raw.loadDll` | 加载外部 DLL 动态链接库，返回可直接声明和调用 API 的库对象。 | 将目标 DLL 载入当前进程。 |
| `dll.api（外部函数声明与 & 输出参数）` | 在已加载的 DLL 对象上声明函数原型；使用 `&` 标记自动接收输出参数。 | ⚠ 若传入结构体或 `raw.buffer` 对应 `&` 参数，除出现在返回值… |
| `raw.tostdcall / raw.tocdecl` | 将 aardio 函数包装为可供外部 DLL 回调的原生函数指针。 | 必须用变量保持对返回对象的引用直到不再回调，防止被垃圾回收。 |

### 结构体与 DLL 原型常用类型名一览

| 类型名 | 字节大小 | 说明 |
|---|---|---|
| `byte` / `BYTE` | 1 字节 | 有符号 / 无符号 8 位整数 |
| `word` / `WORD` | 2 字节 | 有符号 / 无符号 16 位整数 |
| `int` / `INT` | 4 字节 | 有符号 / 无符号 32 位整数 |
| `long64` / `LONG64` | 8 字节 | 有符号 / 无符号 64 位整数（可与 `math.size64` 互转） |
| `float` / `double` | 4 / 8 字节 | 单精度 / 双精度浮点数 |
| `bool` | 4 字节 | Windows `BOOL`（非 0 为 `true`，0 为 `false`） |
| `ptr` / `pointer` / `addr` | 4 或 8 字节 | 原生指针 / 句柄（随 32/64 位自动适配） |
| `string` / `str` | 指针 | UTF-8 / 字节串指针（加 `&` 时区分是否按 `\0` 截断） |
| `ustring` | 指针 | Windows UTF-16 宽字符串（自动与 UTF-8 互转） |
| `BYTE data[16]` | 数组 | 结构体内的定长数组字段 |

---

## `raw.buffer`

分配一块可原地修改的字节缓冲区（常用于二进制处理与 DLL 缓冲接收）。

```aardio
raw.buffer(sizeOrSrc [, initValue])
```

**参数**

| 参数 | 说明 |
|---|---|
| `sizeOrSrc` | [必需] 字节大小（整数，默认清零），或直接传入字符串/结构体以其内容初始化。 |
| `initValue` | [可选] 当第 1 参为整数时，指定初始填充字符串或字节值。 |

**返回值**：返回 `raw.buffer` 对象；支持 `#buf` 取长度、`buf[i]`（1-based）按字节读写、`tostring(buf)` 转为字符串。

**出参 / 副作用**：⚠ 支持 `buf[i] = byte`、`io.file.readBuffer`、`raw.copy` 等原地修改。

**注意**：需要向外部 DLL 提供可写字节缓冲时传 `raw.buffer`。

```aardio
var buf = raw.buffer(4, "ABCD");
buf[1] = 'Z'#;
io.print(#buf, tostring(buf)); // 4  ZBCD
```

## `raw.sizeof`

计算结构体表或类型在内存中的字节大小（含自然对齐）。

```aardio
raw.sizeof(structOrType)
```

**参数**

| 参数 | 说明 |
|---|---|
| `structOrType` | [必需] 带类型声明的结构体表（如 `{ int x; int y }`）或类型名字符串。 |

**返回值**：返回字节数（正整数）。

**出参 / 副作用**：无。

**注意**：许多 Windows API 结构体首字段 `cbSize` 需要填 `raw.sizeof(st)`。

```aardio
var pt = { int x = 10; int y = 20 };
io.print("大小(字节):", raw.sizeof(pt)); // 8
```

## `raw.convert`

将缓冲区、字符串或内存指针中的数据按结构体布局解包写入结构体表。

```aardio
raw.convert(src, dstStruct [, offset = 0])
```

**参数**

| 参数 | 说明 |
|---|---|
| `src` | [必需] 源二进制数据（`raw.buffer`、`string`、另一个结构体或 `pointer`）。 |
| `dstStruct` | [必需] 目标结构体表模板。 |
| `offset` | [可选] 从源数据起始位置跳过的字节偏移量。 |

**返回值**：返回填充完成的 `dstStruct`。

**出参 / 副作用**：⚠ 原地更新 `dstStruct` 的各个字段值。

**注意**：反向打包结构体为二进制请用 `raw.buffer(struct)`。

```aardio
var bin = raw.buffer({ int x = 10; int y = 20 });
var out = { int x; int y };
raw.convert(bin, out);
io.print(out.x, out.y); // 10  20
```

## `raw.copy / raw.realloc / raw.tostring / raw.toPointer`

底层内存拷贝、动态分配、指针转字符串与获取缓冲区地址。

```aardio
raw.copy(dst, src, len)  |  raw.realloc(size, ptr, init)  |  raw.tostring(src, from, to)  |  raw.toPointer(obj)
```

**参数**

| 参数 | 说明 |
|---|---|
| `raw.copy(dst, src, len)` | 将 `src` 的 `len` 字节拷贝到 `dst`（支持缓冲、指针、结构体）。 |
| `raw.realloc(size [, ptr, init])` | 在堆上分配或调整原生内存大小；**不再使用时必须 `raw.realloc(0, ptr)` 释放**。 |
| `raw.tostring(src [, from, to])` | 从缓冲区、结构体或指针按 1-based 区间提取为字符串。 |
| `raw.toPointer(obj)` | 获取 `raw.buffer` 等对象的底层内存指针。 |

**返回值**：`realloc` 返回指针（`size=0` 返回 `null`）；`tostring` 返回字符串；`toPointer` 返回指针。

**出参 / 副作用**：`raw.copy` 原地写入 `dst`；`raw.realloc` 分配或释放堆内存。

**注意**：绝大多数场景优先使用自动回收内存的 `raw.buffer`，仅需跨 API 手动控生命周期时用 `raw.realloc`。

```aardio
var buf = raw.buffer(6, "ABCDEF");
io.print(raw.tostring(buf, 2, 4)); // BCD
```

## `raw.loadDll`

加载外部 DLL 动态链接库，返回可直接声明和调用 API 的库对象。

```aardio
raw.loadDll(dllPath [, shareName [, callConv = "stdcall"]])
```

**参数**

| 参数 | 说明 |
|---|---|
| `dllPath` | [必需] DLL 名称或路径（系统 DLL 直接写名称如 `"user32.dll"`）。 |
| `shareName` | [可选] 共享缓存名，通常省略留空。 |
| `callConv` | [可选] 默认调用约定：Windows API 用默认的 `"stdcall"`；C 语言库（如 `msvcrt.dll`）必须传 `"cdecl"`。 |

**返回值**：成功：返回 DLL 对象。 失败：抛出错误或返回 `null`。

**出参 / 副作用**：将目标 DLL 载入当前进程。

**注意**：常用系统库 `::Kernel32`、`::User32`、`::Msvcrt`（已配 `cdecl`）、`::Imm32` 已预加载，无需重复 `loadDll`。

```aardio
var pid = ::Kernel32.GetCurrentProcessId();
io.print("当前进程 PID:", pid);
```

## `dll.api（外部函数声明与 & 输出参数）`

在已加载的 DLL 对象上声明函数原型；使用 `&` 标记自动接收输出参数。

```aardio
var fn = dll.api(funcName, proto [, callConv])
```

**参数**

| 参数 | 说明 |
|---|---|
| `funcName` | [必需] DLL 导出函数名（或序号）。 |
| `proto` | [必需] 原型字符串：`"返回类型(参数1类型, 参数2类型, ...)"`。在任意参数类型后加 **`&`** 表示该参数为输出（或输入输出）参数。 |
| `callConv` | [可选] 覆盖当前函数的调用约定（`"stdcall"` 或 `"cdecl"`）。 |

**返回值**：`dll.api` 返回可调用函数。 调用该函数时的返回值顺序：**`函数本身返回值, 第1个&参数新值, 第2个&参数新值, ...`**。

**出参 / 副作用**：⚠ 若传入结构体或 `raw.buffer` 对应 `&` 参数，除出现在返回值中外，原结构体/缓冲区对象也会同步更新。

**注意**：**关键区分**：`string&` 保留完整缓冲区原始字节（不按 `\0` 截断）；`str&` 按首个 `\0` 截断为 C 串；`ustring&` 按 UTF-16 `0x0000` 截断并自动转回 UTF-8（传整数 `N` 自动分配 `N` 宽字符缓冲）。

```aardio
var GetComputerName = ::Kernel32.api("GetComputerNameW", "bool(ustring& buf, int& size)");
var ok, name, len = GetComputerName(256, 256);
io.print("成功:", ok, "计算机名:", name, "长度:", len);
```

## `raw.tostdcall / raw.tocdecl`

将 aardio 函数包装为可供外部 DLL 回调的原生函数指针。

```aardio
raw.tostdcall(fn, proto [, ownerObj])  |  raw.tocdecl(fn, proto [, ownerObj])
```

**参数**

| 参数 | 说明 |
|---|---|
| `fn` | [必需] aardio 回调函数。 |
| `proto` | [必需] 回调原型字符串，如 `"bool(addr hwnd, addr lParam)"`。 |
| `ownerObj` | [可选] 回调触发时绑定的 `owner` 对象。 |

**返回值**：返回回调包装对象（可直接作为 `pointer` 传给外部 DLL）。

**出参 / 副作用**：必须用变量保持对返回对象的引用直到不再回调，防止被垃圾回收。

**注意**：Windows API 回调（如 `EnumWindows`）用 `tostdcall`，C 库回调（如 `qsort`）用 `tocdecl`。

```aardio
var cb = raw.tostdcall(function(x){ return x + 1; }, "int(int)");
io.print(type(cb));
```
