# 函数参考 · 日期与时间（time）

> 返回总索引：[README.md](../README.md)

已内置，无需 `import`。`time` 既是构造函数也是静态命名空间。

## 函数索引

| 函数 | 简介 | 出参 / 副作用 |
|---|---|---|
| `time / time.now / time.gmt / time.iso8601` | 创建时间对象，支持从当前时间、时间戳或格式字符串解析。 | 无。 |
| `time.tick / time.stamp` | 获取高精度启动毫秒计时或当前 Unix 秒时间戳。 | 无。 |
| `time 实例方法（加减 / 差值 / 时区）` | 在时间对象上进行日期推进、间隔计算、时区切换与毫秒时间戳转换。 | ⚠ `add*` 与 `setMilliTime` 会**原地修改 `tm` 本… |

---

## `time / time.now / time.gmt / time.iso8601`

创建时间对象，支持从当前时间、时间戳或格式字符串解析。

```aardio
time([val [, fmt = "%Y/%m/%d %H:%M:%S"]])
```

**参数**

| 参数 | 说明 |
|---|---|
| `val` | [可选] 省略取当前本地时间；传数字视为 Unix 秒时间戳；传字符串则按 `fmt` 解析；传另一个 `time` 对象则复制。 |
| `fmt` | [可选] 格式化模板，如 `"%Y-%m-%d %H:%M:%S"`。 |

**返回值**：成功：返回 `time` 对象（含可读写字段 `year`、`month`、`day`、`hour`、`minute`、`second`、`milliseconds`、`format`）。

**出参 / 副作用**：无。

**注意**：`tostring(tm)` 按模板输出字符串，`tonumber(tm)` 返回 Unix 秒时间戳；`tm.format` **既是可读写的模板字符串属性（`tm.format = "%Y-%m-%d"`），也可直接作为方法调用（`tm.format("%Y-%m-%d")`）**。

```aardio
var now = time(null, "%Y-%m-%d %H:%M:%S");
var t1 = time("2026-05-01 08:30:00", "%Y-%m-%d %H:%M:%S");
io.print(tostring(now), t1.year, t1.month, t1.day);
```

## `time.tick / time.stamp`

获取高精度启动毫秒计时或当前 Unix 秒时间戳。

```aardio
time.tick()  |  time.stamp()
```

**参数**：无。

**返回值**：`time.tick()` 返回系统启动后的单调递增毫秒数；`time.stamp()` 返回当前 Unix 秒时间戳。

**出参 / 副作用**：无。

**注意**：测耗时用 `time.tick()`，拿当前 Unix 秒用 `time.stamp()`。

```aardio
var t0 = time.tick();
var ts = time.stamp();
io.print("tick=", t0, "stamp=", ts);
```

## `time 实例方法（加减 / 差值 / 时区）`

在时间对象上进行日期推进、间隔计算、时区切换与毫秒时间戳转换。

```aardio
tm.addday(n)  |  tm.diffday(t2)  |  tm.utc()  |  tm.local()  |  tm.getMilliTime()
```

**参数**

| 参数 | 说明 |
|---|---|
| `addsecond / addminute / addhour / addday / addmonth` | 传入正数向后推进、负数向前推进（自动处理跨月与闰年）。 |
| `diffsecond / diffminute / diffhour / diffday / diffmonth` | 传入另一个 `time` 对象 `t2`，返回 `tm - t2` 的差值。 |
| `utc() / local()` | 无参；返回对应 UTC 或本地时区的新副本。 |
| `getMilliTime() / setMilliTime(ms)` | 读取或设置毫秒级 Unix 时间戳。 |

**返回值**：`add*` 系列返回自身（可链式调用）；`diff*` 返回差值数值；`utc`/`local` 返回新 `time` 对象。

**出参 / 副作用**：⚠ `add*` 与 `setMilliTime` 会**原地修改 `tm` 本身**（想保留原对象请先 `time(tm)` 复制）。

**注意**：链式修改前先 `var t2 = time(t1).addday(7);` 防止意外改动 `t1`。

```aardio
var t1 = time("2026-01-01 00:00:00", "%Y-%m-%d %H:%M:%S");
var t2 = time(t1).addday(10).addhour(2);
io.print(tostring(t2), "差天数:", t2.diffday(t1)); // 10
```
