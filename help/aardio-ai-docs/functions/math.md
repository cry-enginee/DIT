# 函数参考 · 数学与 64 位整数（math）

> 返回总索引：[README.md](../README.md)

已内置，无需 `import`。包含常规数学计算与精确 64 位无符号整数 `math.size64`。

## 函数索引

| 函数 | 简介 | 出参 / 副作用 |
|---|---|---|
| `math.abs / floor / ceil / round` | 常用绝对值与取整舍入函数。 | 无。 |
| `math.min / max / random` | 求最值与生成随机数。 | 无。 |
| `math.size64` | 创建精确的 64 位无符号长整数对象（支持大文件字节数与 64 位整数运算）。 | 注意区分：运算符 `a + 1` 不改原值；**实例方法 `add(n)` / … |

---

## `math.abs / floor / ceil / round`

常用绝对值与取整舍入函数。

```aardio
math.abs(x)  |  math.floor(x)  |  math.ceil(x)  |  math.round(x [, digits = 0])
```

**参数**

| 参数 | 说明 |
|---|---|
| `x` | [必需] 数值。 |
| `digits` | [可选] 仅 `math.round`：保留小数位数，默认 `0`（取整）。 |

**返回值**：返回计算后的数值。

**出参 / 副作用**：无。

**注意**：另有 `math.modf(x)` 返回 `整数部分, 小数部分`，`math.sqrt(x)`、`math.pow(x, y)`、`math.log(x)` 及三角函数。

```aardio
io.print(math.abs(-5), math.floor(3.9), math.ceil(3.1), math.round(3.14159, 2));
// 5  3  4  3.14
```

## `math.min / max / random`

求最值与生成随机数。

```aardio
math.min(a, b, ...)  |  math.max(a, b, ...)  |  math.random([min, max])
```

**参数**

| 参数 | 说明 |
|---|---|
| `a, b, ...` | [必需] 参与比较的多个数值。 |
| `min, max` | [可选] 仅 `math.random`：省略时返回 `[0, 1)` 小数；传入两整数时返回 `[min, max]` 闭区间随机整数。 |

**返回值**：返回最小值、最大值或随机数。

**出参 / 副作用**：无。

**注意**：对数组求最值可写 `math.max(table.unpack(arr))`。

```aardio
io.print(math.min(9, 2, 7), math.max(9, 2, 7)); // 2  9
io.print(math.random(1, 100));                  // 1~100 闭区间随机整数
```

## `math.size64`

创建精确的 64 位无符号长整数对象（支持大文件字节数与 64 位整数运算）。

```aardio
math.size64([valOrLow [, high]])
```

**参数**

| 参数 | 说明 |
|---|---|
| `valOrLow` | [可选] 数值、十进制大整数字符串（如 `"18446744073709551615"`）或低 32 位整数；省略默认为 `0`。 |
| `high` | [可选] 高 32 位无符号整数。 |

**返回值**：返回 `math.size64` 对象。支持 `+ - * / % == < <=`（运算符返回新对象）、`tostring(s)`、`tonumber(s)`。

**出参 / 副作用**：注意区分：运算符 `a + 1` 不改原值；**实例方法 `add(n)` / `sub(n)` / `mul(n)` / `div(n)` / `mod(n)` / `lshift(k)` / `rshift(k)` / `swap()` / `reset(lo, hi)` 会原地修改对象本身并返回自身**。

**注意**：不改原值方法：`split32()` 返回 `lo, hi`；`divf(n)` 返回浮点商；`formatSize()` 返回 KB/MB/GB 文本；`lessThan(b)` / `greaterThan(b)` 返回布尔值。

```aardio
var big = math.size64("18446744073709551615");
var b = math.size64(100);
io.print(b / 4, b.divf(4), tostring(b + 23)); // 25  25  123
var lo, hi = math.size64(2, 1).split32();     // 2  1
io.print(lo, hi, tostring(big));
```
