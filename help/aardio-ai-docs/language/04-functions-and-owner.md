# 函数、多返回值与 owner

> 返回总索引：[README.md](../README.md)
## 函数、多返回值与 owner

说明函数定义、`lambda`、可变参数 `...`、多返回值以及对象方法调用时的隐式 `owner` 机制。

### 函数特性一览

| 特性 | 语法 / 写法 | 说明 |
|---|---|---|
| 常规函数 | `var fn = function(a, b){ return a + b; };` | 未传实参默认为 `null`，多余实参自动忽略。 |
| 简写匿名函数 | `var dbl = lambda(x) x * 2;` | 单表达式自动作为返回值，适合回调与排序比较。 |
| 多返回值 | `return ok, data;` / `var ok, data = fn();` | 未接收的多余返回值自动丢弃；用 `{ fn() }` 可全部收集进数组，用 `(fn())` 强制只取第 1 个。 |
| 可变参数 `...` | `function(head, ...){ var rest = { ... }; }` | `...` 代表全部剩余实参，也可直接透传给另一个函数。 |
| 方法调用 `owner` | `obj.method(x)` | 函数体内自动获得 `owner == obj`；直接调用 `fn(x)` 时 `owner == null`。 |
| 显式指定 `owner` | `invoke(fn, obj, x)` / `call(fn, obj, x)` | 把独立函数绑定指定 `owner` 执行。 |

### 要点
- 把方法取出存成普通变量后直接调用（`var f = obj.say; f()`）时，因为没有点号前缀，`owner` 为 `null`。
- 标准库中 `table.sort(arr, cmp)` 的比较器也利用了 `owner`：左侧元素是 `owner`，右侧元素是唯一参数 `next`。

### 示例
```aardio
var divide = function(a, b){
    b = b : 1;
    if(b == 0) return null, "除数不能为 0";
    return math.floor(a / b), a % b;
};
var q, r = divide(10, 3);
io.print("商与余:", q, r); // 3  1

var greet = function(prefix){ return prefix ++ ", " ++ owner.name; };
var user = { name = "Alice"; say = greet };
io.print(user.say("你好")); // 你好, Alice
```
