# 命名空间、import 与异常处理

> 返回总索引：[README.md](../README.md)
## 命名空间、import 与异常处理

说明模块化命名空间 `namespace`、按需导入 `import`、全局前缀 `..` 与 `try / catch` 错误捕获。

### 模块与异常关键字一览

| 语法 | 作用说明 |
|---|---|
| `import a.b;` | 从库搜索路径加载 `a/b.aardio` 或 `a/b/_.aardio` 并注册到全局命名空间 `a.b`。 |
| `namespace myMod { ... }` | 创建或进入命名空间 `myMod`，内部未加 `var` 的赋值都挂在该命名空间下。 |
| `self` | 始终指向当前所在的命名空间表。 |
| `..globalName` | 从顶层全局命名空间访问对象（在自定义 `namespace` 或 `class` 内调用 `..string`、`..JSON` 最稳妥）。 |
| `try { ... } catch(e) { ... }` | 捕获 `try` 块中抛出的运行时异常；参数 `e` 为错误消息或异常对象。 |

### 要点
- 若不需要错误对象，可简写为 `try { ... }` 忽略异常；但生产代码建议记录 `catch(e)` 便于定位问题。

### 示例
```aardio
import JSON;

namespace myApp {
    ver = "1.0";
    makeInfo = function(user){
        return ..JSON.stringify({ user = user; ver = self.ver });
    };
}

io.print(myApp.makeInfo("Tom"));

try {
    error("测试异常", 2);
}
catch(e) {
    io.print("已捕获:", e);
}
```
