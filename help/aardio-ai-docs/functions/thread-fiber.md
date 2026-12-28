# 函数参考 · 多线程与协程（thread / fiber）

> 返回总索引：[README.md](../README.md)

已内置，无需 `import`。每个工作线程拥有独立变量环境（不能直接读外层局部变量，扩展库需在线程函数内各自 `import`）。

## 函数索引

| 函数 | 简介 | 出参 / 副作用 |
|---|---|---|
| `thread.create / thread.waitClose` | 创建后台工作线程并返回句柄，配合 `waitClose` 等待结束并释放句柄。 | 启动新的操作系统线程并发执行；未调用 `waitClose` 时需用 `raw.… |
| `thread.invoke / thread.invokeAndWait` | 免管理句柄地启动后台线程，或阻塞等待线程函数返回结果。 | 创建操作系统线程并自动回收线程句柄。 |
| `thread.set / thread.get / thread.add` | 在进程内多个线程之间安全读写共享变量或执行原子累加。 | 读写进程级线程安全共享存储区。 |
| `thread.lock` | 通过命名互斥锁串行保护临界区代码，防止多线程竞争。 | 进入前阻塞加锁，退出时自动解锁。 |
| `fiber.create / resume / yield / status` | 在单线程内创建、暂停与恢复轻量协作式协程。 | 推进或暂停协程内部执行状态。 |

---

## `thread.create / thread.waitClose`

创建后台工作线程并返回句柄，配合 `waitClose` 等待结束并释放句柄。

```aardio
var h, tid = thread.create(fn [, arg1, ...])  |  thread.waitClose(h)
```

**参数**

| 参数 | 说明 |
|---|---|
| `fn` | [必需] 线程入口函数（在独立环境中执行）。 |
| `arg1, ...` | [可选] 传递给线程入口函数的实参（支持基本类型、表、结构体、句柄等）。 |

**返回值**：`create` 返回 `线程句柄, 线程ID`；`waitClose` 等待结束并关闭句柄，返回布尔值。

**出参 / 副作用**：启动新的操作系统线程并发执行；未调用 `waitClose` 时需用 `raw.closeHandle(h)` 释放句柄。

**注意**：不需要等待线程结束时直接用 `thread.invoke`（免手工释放句柄）；等待多句柄可用 `thread.waitAll(h1, h2)`。

```aardio
var h = thread.create(function(v){
    thread.set("worker_out", v * 2);
}, 21);
thread.waitClose(h);
io.print(thread.get("worker_out")); // 42
```

## `thread.invoke / thread.invokeAndWait`

免管理句柄地启动后台线程，或阻塞等待线程函数返回结果。

```aardio
thread.invoke(fn [, arg1, ...])  |  var res = thread.invokeAndWait(fn [, arg1, ...])
```

**参数**

| 参数 | 说明 |
|---|---|
| `fn` | [必需] 线程入口函数。 |
| `arg1, ...` | [可选] 传递给线程的参数。 |

**返回值**：`invoke` 立即返回 `null`（后台异步运行）；`invokeAndWait` 阻塞等待并返回 `fn` 的返回值。

**出参 / 副作用**：创建操作系统线程并自动回收线程句柄。

**注意**：发射即忘的后台任务用 `thread.invoke`；同步拿子线程计算结果用 `thread.invokeAndWait`。

```aardio
var sum = thread.invokeAndWait(function(a, b){
    return a + b;
}, 100, 250);
io.print("结果:", sum); // 350
```

## `thread.set / thread.get / thread.add`

在进程内多个线程之间安全读写共享变量或执行原子累加。

```aardio
thread.set(name, val)  |  thread.get(name)  |  thread.add(name, delta)
```

**参数**

| 参数 | 说明 |
|---|---|
| `name` | [必需] 共享变量名（字符串）。 |
| `val` | [必需] 要写入的值（传 `null` 删除）。 |
| `delta` | [必需] 仅 `thread.add`：原子增减的数值。 |

**返回值**：`get` 返回当前共享值；`add` 返回增减后的新数值；`set` 返回 `null`。

**出参 / 副作用**：读写进程级线程安全共享存储区。

**注意**：复合读改写逻辑请配合 `thread.lock` 保护。

```aardio
thread.set("jobs", 10);
io.print(thread.add("jobs", 5), thread.get("jobs")); // 15  15
```

## `thread.lock`

通过命名互斥锁串行保护临界区代码，防止多线程竞争。

```aardio
thread.lock(lockName, fn)
```

**参数**

| 参数 | 说明 |
|---|---|
| `lockName` | [必需] 锁名称（同名锁在进程内互斥）。 |
| `fn` | [必需] 在持锁期间执行的回调函数；函数执行结束或异常退出时自动释放锁。 |

**返回值**：透传回调函数 `fn` 的返回值。

**出参 / 副作用**：进入前阻塞加锁，退出时自动解锁。

**注意**：始终优先使用回调形式 `thread.lock(name, fn)`，避免手工配对 `unlock` 遗漏引发死锁。

```aardio
var v = thread.lock("demo_lock", function(){
    return thread.add("counter", 1);
});
io.print("锁内计数:", v);
```

## `fiber.create / resume / yield / status`

在单线程内创建、暂停与恢复轻量协作式协程。

```aardio
var fb = fiber.create(fn)  |  var ok, v = fiber.resume(fb, ...)  |  fiber.yield(...)  |  fiber.status(fb)
```

**参数**

| 参数 | 说明 |
|---|---|
| `fn` | [必需] 协程体函数。 |
| `fb` | [必需] 由 `fiber.create` 返回的协程对象。 |
| `...` | [可选] 双向传递的数据：`resume` 传入值成为 `yield` 的返回值，`yield` 传入值返回给 `resume`。 |

**返回值**：`resume` 返回 `ok, 产出值或错误信息`；`status` 返回 `"suspended"` / `"running"` / `"dead"`。

**出参 / 副作用**：推进或暂停协程内部执行状态。

**注意**：状态变为 `"dead"` 后不可再次 `resume`。

```aardio
var fb = fiber.create(function(){
    for(i = 1; 3; 1) fiber.yield(i * 10);
    return "done";
});
while(fiber.status(fb) != "dead") {
    var ok, val = fiber.resume(fb);
    io.print(ok, val);
}
```
