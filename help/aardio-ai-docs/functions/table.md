# 函数参考 · 表与数组管理（table）

> 返回总索引：[README.md](../README.md)

已内置，无需 `import`。使用 `table` 库最核心的注意点是分清**原地修改原表**与**返回新表**两类函数。

## 函数索引

| 函数 | 简介 | 出参 / 副作用 |
|---|---|---|
| `table.push` | 向数组表的末尾追加一个或多个元素。 | ⚠ 原地修改 `tbl`。 |
| `table.pop` | 从数组表的末尾移除并返回元素。 | ⚠ 原地缩短 `tbl`。 |
| `table.append` | 将一个或多个源数组的元素依次原地追加到目标数组末尾。 | ⚠ 原地修改 `dst`（不修改 `src`）。 |
| `table.insert` | 在数组表的指定位置插入一个元素。 | ⚠ 原地修改 `tbl` 并将 `pos` 及之后的元素后移。 |
| `table.remove` | 从数组表中移除指定位置的元素，并将后续元素前移补位。 | ⚠ 原地修改 `tbl`。 |
| `table.splice` | 在指定位置删除若干元素，并可选原地插入新元素。 | ⚠ 原地修改 `tbl`。 |
| `table.sort` | 对数组表进行原地排序，支持自定义比较函数。 | ⚠ 原地重新排列 `tbl` 中的元素。 |
| `table.reverse` | 将数组表的元素顺序原地反转。 | ⚠ 原地修改 `tbl`。 |
| `table.unique` | 原地去除数组表中的重复元素。 | ⚠ 原地修改 `tbl`。 |
| `table.slice` | 截取数组表的指定区间，返回一个新数组。 | 无（不修改原表）。 |
| `table.concat` | 将多个数组表依次合并为一个新数组表。 | 无（不修改任何输入数组）。 |
| `table.clone` | 深拷贝整张表（递归复制所有嵌套子表）。 | 无（修改返回表不会影响原表）。 |
| `table.unpack` | 将数组元素展开为多个独立返回值（常用于把数组当实参传入函数）。 | 无。 |
| `table.tostring` | 将表序列化为人类可读的 aardio 表字面量字符串。 | 无。 |
| `table.next` | 获取表中的下一对键值，常用于判断字典表是否为空。 | 无。 |
| `table.isArray` | 判断表是否为数组形态（另有 `table.array()` 创建显式空数组）。 | 无。 |
| `table.mix / table.assign` | 将源表的键值对合并到目标表中。 | ⚠ 原地修改 `dst`：`table.mix` **仅填充 `dst` 中缺失… |
| `table.range` | 获取表内最小/最大整数索引，或生成数值范围数组。 | 无。 |
| `table.gc` | 为对象注册 GC 析构回调（存隐藏槽，零键污染，LIFO 执行）。 | 注册终结器。 |

---

## `table.push`

向数组表的末尾追加一个或多个元素。

```aardio
table.push(tbl, val1 [, val2, ...])
```

**参数**

| 参数 | 说明 |
|---|---|
| `tbl` | [必需] 目标数组表。 |
| `val1, ...` | [必需] 要追加到末尾的元素（可一次传多个）。 |

**返回值**：返回追加后的数组新长度。

**出参 / 副作用**：⚠ 原地修改 `tbl`。

**注意**：尾部追加必须用 `table.push`，不要用 `table.insert(t, v)`（后者默认插在队首）。

```aardio
var arr = { 10, 20 };
var len = table.push(arr, 30, 40);
io.print(len, table.tostring(arr)); // 4  {10;20;30;40}
```

## `table.pop`

从数组表的末尾移除并返回元素。

```aardio
table.pop(tbl [, count = 1])
```

**参数**

| 参数 | 说明 |
|---|---|
| `tbl` | [必需] 目标数组表。 |
| `count` | [可选] 弹出个数，默认 `1`。 |

**返回值**：返回被弹出的元素（`count > 1` 时返回多个值；空数组返回 `null`）。

**出参 / 副作用**：⚠ 原地缩短 `tbl`。

**注意**：弹出开头元素请用 `table.remove(tbl, 1)`。

```aardio
var arr = { "a", "b", "c" };
var last = table.pop(arr);
io.print(last, #arr); // c  2
```

## `table.append`

将一个或多个源数组的元素依次原地追加到目标数组末尾。

```aardio
table.append(dst, src1 [, src2, ...])
```

**参数**

| 参数 | 说明 |
|---|---|
| `dst` | [必需] 目标数组表（原地修改）。 |
| `src1, ...` | [必需] 一个或多个源数组表。 |

**返回值**：返回追加后 `dst` 的新长度。

**出参 / 副作用**：⚠ 原地修改 `dst`（不修改 `src`）。

**注意**：不想改动原数组请用 `table.concat(a, b)`。

```aardio
var a = { 1, 2 };
table.append(a, { 3, 4 }, { 5 });
io.print(table.tostring(a)); // {1;2;3;4;5}
```

## `table.insert`

在数组表的指定位置插入一个元素。

```aardio
table.insert(tbl, val [, pos = 1])
```

**参数**

| 参数 | 说明 |
|---|---|
| `tbl` | [必需] 目标数组表。 |
| `val` | [必需] 要插入的值。 |
| `pos` | [可选] 插入位置（从 `1` 开始），**省略时默认为 `1`（插入到开头）**。 |

**返回值**：返回插入后的新长度。

**出参 / 副作用**：⚠ 原地修改 `tbl` 并将 `pos` 及之后的元素后移。

**注意**：重要区别：省略 `pos` 时插在开头第 1 位，不是末尾！尾部追加请用 `table.push`。

```aardio
var a = { "b", "c" };
table.insert(a, "a");     // 省略位置 -> 插在第 1 位
io.print(table.tostring(a)); // {"a";"b";"c"}
```

## `table.remove`

从数组表中移除指定位置的元素，并将后续元素前移补位。

```aardio
table.remove(tbl [, pos = 1])
```

**参数**

| 参数 | 说明 |
|---|---|
| `tbl` | [必需] 目标数组表。 |
| `pos` | [可选] 要删除的位置（从 `1` 开始，默认 `1`；负数表示倒数）。 |

**返回值**：返回被删除的元素（越界时返回 `null`）。

**出参 / 副作用**：⚠ 原地修改 `tbl`。

**注意**：在循环中按条件删除数组元素时，请**从后往前**遍历 `for(i = #arr; 1; -1)`，避免漏删。

```aardio
var a = { 10, 20, 30 };
var del = table.remove(a, 2);
io.print(del, table.tostring(a)); // 20  {10;30}
```

## `table.splice`

在指定位置删除若干元素，并可选原地插入新元素。

```aardio
table.splice(tbl, pos, deleteCount [, item1, item2, ...])
```

**参数**

| 参数 | 说明 |
|---|---|
| `tbl` | [必需] 目标数组表。 |
| `pos` | [必需] 起始位置（从 `1` 开始）。 |
| `deleteCount` | [必需] 要删除的元素个数（传 `0` 则只插入不删除）。 |
| `item1, ...` | [可选] 在删除位置插入的新元素。 |

**返回值**：返回被删除的元素组成的新数组。

**出参 / 副作用**：⚠ 原地修改 `tbl`。

**注意**：用法与 JavaScript `Array.prototype.splice` 类似，但 `pos` 从 `1` 开始。

```aardio
var a = { 1, 2, 3, 4 };
var removed = table.splice(a, 2, 2, 20, 30, 35);
io.print(table.tostring(removed), table.tostring(a));
```

## `table.sort`

对数组表进行原地排序，支持自定义比较函数。

```aardio
table.sort(tbl [, cmpFunc])
```

**参数**

| 参数 | 说明 |
|---|---|
| `tbl` | [必需] 目标数组表。 |
| `cmpFunc` | [可选] 比较函数 `function(next)`：返回 `true` 表示 `owner` 应排在 `next` 之前。省略时按默认升序排序。 |

**返回值**：无返回值（`null`）。

**出参 / 副作用**：⚠ 原地重新排列 `tbl` 中的元素。

**注意**：极易出错：`cmpFunc` **只接 1 个参数 `next`，另一个比较元素是 `owner`**！绝不能写成 `function(a, b)`。

```aardio
var nums = { 3, 1, 4, 2 };
table.sort(nums, function(next){ return owner > next; }); // 降序
io.print(table.tostring(nums)); // {4;3;2;1}

var users = { { name="B"; age=30 }; { name="A"; age=20 } };
table.sort(users, lambda(next) owner.age < next.age);
io.print(users[1].name); // A
```

## `table.reverse`

将数组表的元素顺序原地反转。

```aardio
table.reverse(tbl)
```

**参数**

| 参数 | 说明 |
|---|---|
| `tbl` | [必需] 目标数组表。 |

**返回值**：返回原地反转后的 `tbl` 本身。

**出参 / 副作用**：⚠ 原地修改 `tbl`。

**注意**：修改原数组。

```aardio
var a = { 1, 2, 3 };
table.reverse(a);
io.print(table.tostring(a)); // {3;2;1}
```

## `table.unique`

原地去除数组表中的重复元素。

```aardio
table.unique(tbl)
```

**参数**

| 参数 | 说明 |
|---|---|
| `tbl` | [必需] 目标数组表。 |

**返回值**：返回去重后的 `tbl` 本身。

**出参 / 副作用**：⚠ 原地修改 `tbl`。

**注意**：保留首次出现顺序并移除后续重复值。

```aardio
var a = { "x", "y", "x", "z", "y" };
table.unique(a);
io.print(table.tostring(a)); // {"x";"y";"z"}
```

## `table.slice`

截取数组表的指定区间，返回一个新数组。

```aardio
table.slice(tbl [, start = 1 [, stop = -1]])
```

**参数**

| 参数 | 说明 |
|---|---|
| `tbl` | [必需] 源数组表。 |
| `start` | [可选] 起始下标（1-based，支持负数倒数）。 |
| `stop` | [可选] 结束下标（闭区间，默认 `-1` 到末尾）。 |

**返回值**：返回包含该区间元素的新数组。

**出参 / 副作用**：无（不修改原表）。

**注意**：另有快捷版 `table.left(tbl, n)` 与 `table.right(tbl, n)`。

```aardio
var a = { 10, 20, 30, 40 };
io.print(table.tostring(table.slice(a, 2, 3))); // {20;30}
```

## `table.concat`

将多个数组表依次合并为一个新数组表。

```aardio
table.concat(tbl1, tbl2 [, tbl3, ...])
```

**参数**

| 参数 | 说明 |
|---|---|
| `tbl1, tbl2, ...` | [必需] 要合并的多个数组表。 |

**返回值**：返回合并后的新数组表。

**出参 / 副作用**：无（不修改任何输入数组）。

**注意**：把字符串数组连接成字符串请用 `string.join`，不要错用 `table.concat`！

```aardio
var all = table.concat({ 1, 2 }, { 3, 4 });
io.print(table.tostring(all)); // {1;2;3;4}
```

## `table.clone`

深拷贝整张表（递归复制所有嵌套子表）。

```aardio
table.clone(tbl)
```

**参数**

| 参数 | 说明 |
|---|---|
| `tbl` | [必需] 源表。 |

**返回值**：返回全新的深拷贝表。

**出参 / 副作用**：无（修改返回表不会影响原表）。

**注意**：支持处理嵌套子表与自引用表。

```aardio
var src = { a = 1; sub = { x = 10 } };
var dst = table.clone(src);
dst.sub.x = 99;
io.print(src.sub.x, dst.sub.x); // 10  99
```

## `table.unpack`

将数组元素展开为多个独立返回值（常用于把数组当实参传入函数）。

```aardio
table.unpack(tbl [, start = 1 [, stop = #tbl]])
```

**参数**

| 参数 | 说明 |
|---|---|
| `tbl` | [必需] 源数组表。 |
| `start, stop` | [可选] 展开的起止下标。 |

**返回值**：返回 `tbl[start], tbl[start+1], ..., tbl[stop]`。

**出参 / 副作用**：无。

**注意**：常与 `math.max(table.unpack(nums))` 或动态参数透传搭配。

```aardio
var nums = { 7, 2, 19, 4 };
io.print(math.max(table.unpack(nums))); // 19
```

## `table.tostring`

将表序列化为人类可读的 aardio 表字面量字符串。

```aardio
table.tostring(tbl)
```

**参数**

| 参数 | 说明 |
|---|---|
| `tbl` | [必需] 要转换的表。 |

**返回值**：返回文本形式的字符串表示。

**出参 / 副作用**：无。

**注意**：调试打印表结构最快捷工具；需要标准 JSON 请用 `JSON.stringify`。

```aardio
io.print(table.tostring({ 1, 2; name = "demo" }));
```

## `table.next`

获取表中的下一对键值，常用于判断字典表是否为空。

```aardio
table.next(tbl [, lastKey])
```

**参数**

| 参数 | 说明 |
|---|---|
| `tbl` | [必需] 目标表。 |
| `lastKey` | [可选] 上一个键；省略或传 `null` 获取第一对键值。 |

**返回值**：存在下一项时返回 `key, value`；遍历完毕或空表时返回 `null`。

**出参 / 副作用**：无。

**注意**：判断任意表（含字典表）是否为空的唯一可靠方式：`!table.next(tbl)`。

```aardio
io.print("空表:", !table.next({}));         // true
io.print("非空:", !table.next({ a = 1 }));  // false
```

## `table.isArray`

判断表是否为数组形态（另有 `table.array()` 创建显式空数组）。

```aardio
table.isArray(tbl)  |  table.isArrayLike(tbl)  |  table.array()
```

**参数**

| 参数 | 说明 |
|---|---|
| `tbl` | [必需] 待检测的值。 |

**返回值**：`isArray` / `isArrayLike` 返回 `true` 或 `false`；`table.array()` 返回带数组标记的空表（JSON 编码为 `[]`）。

**出参 / 副作用**：无。

**注意**：JSON 序列化空数组时请用 `table.array()` 创建，避免 `{}` 被编码为 `{}` 对象。

```aardio
io.print(table.isArray({ 1, 2 }));     // true
io.print(table.isArray({ a = 1 }));    // false
```

## `table.mix / table.assign`

将源表的键值对合并到目标表中。

```aardio
table.mix(dst, src1 [, src2, ...])  |  table.assign(dst, src1 [, src2, ...])
```

**参数**

| 参数 | 说明 |
|---|---|
| `dst` | [必需] 目标表（原地修改）。 |
| `src1, ...` | [必需] 一个或多个源表。 |

**返回值**：返回合并后的 `dst`。

**出参 / 副作用**：⚠ 原地修改 `dst`：`table.mix` **仅填充 `dst` 中缺失的键（不覆盖已有值）**；`table.assign` **强制覆盖已有键**。

**注意**：合并默认配置推荐 `table.mix(userCfg, defaultCfg)`。

```aardio
var cfg = { port = 9000 };
table.mix(cfg, { host = "127.0.0.1"; port = 8080 });
io.print(cfg.host, cfg.port); // 127.0.0.1  9000
```

## `table.range`

获取表内最小/最大连续整数键，或生成数值区间数组。

```aardio
var minIdx, maxIdx = table.range(tbl)
var arr = table.range(start, stop [, step = 1])
```

**参数**

| 参数 | 说明 |
|---|---|
| `tbl` | [必需，表模式] 目标表，返回该表的最小与最大整数索引。 |
| `start, stop, step` | [数值模式] 起止值（闭区间）与步长（默认 `1`），生成顺序数组。 |

**返回值**：表模式返回 `minIdx, maxIdx`；数值模式返回范围数组。

**出参 / 副作用**：无。

```aardio
var minI, maxI = table.range({ [2] = "a"; [5] = "b" });
io.print(minI, maxI); // 2  5
```

## `table.gc`

为对象绑定 GC 垃圾回收析构回调（存储于隐藏 `gc_aux` 槽，不污染表键与序列化，按 LIFO 后进先出执行）。

```aardio
table.gc(obj, fnOrMethodName)
```

**参数**

| 参数 | 说明 |
|---|---|
| `obj` | [必需] 目标表对象。 |
| `fnOrMethodName` | [必需] 析构函数或对象上的方法名字符串（如 `"close"`）。 |

**返回值**：返回 `obj` 本身。

**出参 / 副作用**：注册终结器，在对象被 GC 回收时自动触发。
