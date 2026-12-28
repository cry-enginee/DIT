# 表、类（class）与元表（@）

> 返回总索引：[README.md](../README.md)
## 表、类（class）与元表（@）

说明表容器、`class` / `ctor` / `this` 面向对象与继承，以及通过元表 `@` 定制运算符和属性读写。

### 类（class）核心要点

| 要素 | 写法 | 说明 |
|---|---|---|
| 定义与实例化 | `class Box { ... }` / `var b = Box(1);` | 直接像函数一样调用类名创建实例，**不要写 `new`**。 |
| 构造函数 `ctor` | `ctor(x){ this.x = x; };` | 实例化时自动执行；若 `ctor` 显式 `return null, err` 则以返回值取代默认 `this`。 |
| 实例指针 `this` | `this.field` | 在类内永远指向当前实例（即使方法被取出来当回调也不丢失）。 |
| 继承写法 | `ctor(x){ this = ..Base(x); };` | 在 `ctor` 开头将 `this` 设为父类实例；在类体内访问外层全局类需加 `..` 前缀。 |

### 常用元方法一览（元表通过 `obj@ = meta` 或 `{ ...; @meta }` 绑定，统一单下划线）

| 元方法名 | 签名 | 触发时机与说明 |
|---|---|---|
| `_get` | `table` 或 `function(k)` | 读取表内不存在的键时触发；设为一张表时自动向该表查找（原型/方法共享）。 |
| `_set` | `function(k, v)` | 写入属性时触发（常用于参数校验或只读拦截）。 |
| `_tostring` | `function()` | 调用 `tostring(obj)`、`io.print(obj)` 或 `++` 拼接时触发，对象为 `owner`。 |
| `_tonumber` | `function()` | 调用 `tonumber(obj)` 时触发。 |
| `_add` / `_sub` | `function(b)` | 重载 `+`、`-` 运算（左操作数为 `owner`，右操作数为 `b`）。 |
| `_mul` / `_div` / `_mod` | `function(b)` | 重载 `*`、`/`、`%` 运算。 |
| `_eq` / `_lt` / `_le` | `function(b)` | 重载 `==`、`<`、`<=` 比较运算。 |
| `_call` | `function(...)` | 让表对象可以像函数一样被 `obj(...)` 调用（对象本身在 `owner` 中）。 |
| `_topointer` | `function()` | 将对象传给需要指针的系统 API 或 `topointer(obj)` 时触发。 |

### 要点
- **⚠ `ctor` 内 `var` 陷阱**：在 `ctor` 内用 `var x = 1;` 声明的局部变量对同级类方法**不可见**！所有实例状态必须挂载到 `this.x = 1;` 上。
- 在 `class` 内部访问实例字段优先用 `this.xxx`，访问外层全局命名空间中的其他类或库请加 `..` 前缀（如 `..Animal(name)`）。
- aardio 的元方法全部使用**单下划线**（如 `_tostring`、`_add`），切勿写成双下划线；表内以 `_` 或 `__` 开头的普通字段首次赋值后变为只读（设元表 `_readonly = false` 可关闭）。
- 注册对象析构回调推荐使用 `table.gc(obj, fn)`（存在隐藏槽，零键污染，不影响 `table.count` 与序列化）。

### 示例
```aardio
class Animal {
    ctor(name){
        if(!name) return null, "缺少名称";
        this.name = name;
    };
    speak = function(){ return this.name ++ " 发出声音"; };
}

class Dog {
    ctor(name){
        this = ..Animal(name); // 在 class 内访问外层类加 ..
    };
    bark = function(){ return this.name ++ ": 汪汪"; };
}

var d = Dog("小黄");
io.print(d.speak(), d.bark());

// 元表重载 + 与 tostring
var vMeta = {
    _add = function(b){ return { x = owner.x + b.x; @vMeta }; };
    _tostring = function(){ return "Vec(" ++ owner.x ++ ")"; };
};
var v = { x = 3; @vMeta } + { x = 4; @vMeta };
io.print(tostring(v)); // Vec(7)
```
