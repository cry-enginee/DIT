# 命名空间、import、方言开关与异常处理

> 返回总索引：[README.md](../README.md)

说明模块化命名空间 `namespace`、按需导入 `import`、全局前缀 `..`、`try / catch` 错误捕获以及 `dit` / `aau` 方言开关。

---

## 模块与异常关键字一览

| 语法 | 作用说明 |
|---|---|
| `import a.b;` | 从库搜索路径（自动省略 `lib/aardio/` 前缀）加载 `a/b.aardio` 或 `a/b/_.aardio` 并注册到全局命名空间 `a.b`；透明兼容官方预编译 `.aau` 二进制（`=aardio\x10`）。 |
| `namespace myMod { ... }` | 创建或进入命名空间 `myMod`，内部未加 `var` 的赋值都挂在该命名空间下。 |
| `self` | 始终指向当前所在的命名空间表。 |
| `..globalName` | 从顶层全局命名空间访问对象（在自定义 `namespace` 或 `class` 内调用 `..string`、`..JSON`、`..Base` 最稳妥）。 |
| `try { ... } catch(e) { ... }` | 捕获 `try` 块中抛出的运行时异常；参数 `e` 为错误消息或异常对象（省略 `catch` 可忽略异常）。 |

---

## `dit`（默认） vs `aau`（官方方言）开关

| 对比维度 | 默认模式（`dit`） | 官方方言模式（`aau`） |
|---|---|---|
| `try { return x; }` | `return` 直接返回外层函数 | `try` 为独立闭包，`return` 仅退出 `try` 块，继续执行 `try` 之后语句 |
| `catch(e) { return y; }` | `return` 直接返回外层函数 | `catch` 为独立闭包，`return` 仅退出 `catch` 块；`break`/`continue` 报语法错误 |
| `true ? false : 3` / `true ? 0 : 3` | `false` / `0`（标准三元） | `3` / `3`（伪三元 `(cond and a) : b`） |
| `false ? 1` / `0 ? 1` | `null` / `null` | `false` / `0` |

**三种启用方式（优先级从高到低）**：
1. **文件头注释指令（单文件级，最高优先级）**：`// @dialect aau`、`// @dialect: aau`、`// @aau`、`/* @dialect aau */`；显式切回默认用 `// @dialect dit` / `default`。
2. **启动/运行期函数 `dit.dialect(mode)`**：置于文件首条语句（如 `dit.dialect("aau");`）时编译期立即对当前文件生效，运行期同时切换当前 VM 标志，使后续 `import`/`loadcode`/`eval`/`thread.create`/`dit.runFile` 全部继承；`dit.dialect()` 无参返回 `"aau"` 或 `"dit"`。
3. **启动参数与环境变量**：`dit --dialect aau run main.aardio` 或 `DIT_DIALECT=aau`。

---

## 示例

```aardio
import JSON;

namespace myApp {
    ver = "2.0";
    makeInfo = function(user){
        return ..JSON.stringify({ user = user; ver = self.ver });
    };
}

io.print(myApp.makeInfo("Tom"));

// 跨 dit / aau 双模式通用写法：用外层变量接收 try/catch 结果
var safeCalc = function(){
    var out;
    try {
        error("测试异常", 2);
    }
    catch(e) {
        out = "已捕获: " ++ tostring(e);
    }
    return out;
};
io.print(safeCalc());
```
