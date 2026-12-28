# 条件分支与循环语句

> 返回总索引：[README.md](../README.md)
## 条件分支与循环语句

说明 `if / elseif / else`、`select / case`、`for`（三种形式）、`while`、`do..while` 及 `break / continue`。

### 条件与循环语句速查

| 语句 | 语法格式 | 说明 |
|---|---|---|
| `if / elseif / else` | `if(c1) { ... } elseif(c2) { ... } else { ... }` | 常规条件判断；`elseif` 连写不增加嵌套层级。 |
| `select / case` | `select(v) { case a, b { ... } case 1; 5 { ... } else { ... } }` | 多分支匹配；支持逗号列举多值、分号范围匹配，命中后自动退出，无需 `break`。 |
| 计数 `for` | `for(i = 起点; 终点; 步长) { ... }` | 用**分号**分隔，包含终点；步长省略默认 `1`（递减时传负数如 `-1`）。 |
| 表遍历 `for..in` | `for(k, v in 表) { ... }` | 遍历表中全部非 `null` 键值对（字典顺序不保证；数组按序请用计数 `for(i=1; #arr; 1)`）。 |
| 迭代器 `for..in` | `for(x in 迭代器函数) { ... }` | 循环调用迭代器直至返回 `null`（如 `string.gmatch`、`f.lines()`）。 |
| `while` | `while(条件) { ... }` | 先判断条件再执行循环体。 |
| `do..while` | `do { ... } while(条件);` | 至少执行一次循环体，再判断条件。 |
| `break` / `continue` | `break`、`break 2`、`continue` | `break` 退出当前循环（带数字可跳出多层）；`continue` 跳过本轮剩余代码。 |

### 要点
- 计数循环 `for(i = 1; 10; 1)` 中间是**分号 `;`** 而非逗号，且终点 `10` 是闭区间包含在内的。
- 在 `for(k, v in tbl)` 遍历期间，将当前键置为 `null`（删除）是安全的，但不要在遍历期间新增未存在的键。

### 示例
```aardio
var sum = 0;
for(i = 1; 5; 1) {
    if(i == 3) continue;
    sum += i;
}

var code = 200;
select(code) {
    case 200, 206 { io.print("成功", sum); }
    case 404 { io.print("未找到"); }
    else { io.print("其他"); }
}

for(k, v in { a = 1; b = 2 }) {
    io.print(k, v);
}
```
