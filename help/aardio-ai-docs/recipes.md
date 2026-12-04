# 常用代码模板与避坑速查

> 返回总索引：[README.md](README.md)

## 常用代码模板与避坑速查

汇总读写 JSON、HTTP 请求、多线程任务、WebView2 界面等实用骨架及高频易错点对照表。

### 高频易错点对照表

| 容易误写的写法 | 正确写法 | 原因说明 |
|---|---|---|
| `arr[0]` | `arr[1]` | 数组与字符串下标均从 `1` 开始。 |
| `"a" + "b"` | `"a" ++ "b"` | `+` 仅做数值加法，字符串拼接用 `++`。 |
| `table.insert(arr, v)` 追加到尾部 | `table.push(arr, v)` | `table.insert` 省略位置默认插入第 `1` 位（队首）。 |
| `table.sort(a, function(x,y){ return x<y })` | `table.sort(a, function(y){ return owner<y })` | 排序比较器仅传 1 个参数，左侧元素是 `owner`。 |
| `#dict == 0` 判字典是否为空 | `!table.next(dict)` | `#` 只计算连续整数数组部分的长度。 |
| `new MyClass()` | `MyClass()` | 实例化类不需要 `new`。 |
| `obj@ = { __tostring = ... }` | `obj@ = { _tostring = ... }` | 元方法名统一使用单下划线。 |
| 在 `class` 内直接写 `this = Base()` | `this = ..Base()` | 类体有独立命名空间，引用外层全局类需加 `..`。 |
| 线程内直接使用主线程 `import` 的库 | 在线程函数内重新 `import` | 每个工作线程拥有独立环境。 |
| GDI+ 写颜色 `0x2563EB` 看不到 | `0xFF2563EB` | GDI+ 颜色格式是 `0xAARRGGBB`，高两位为透明度。 |

### 要点
- 读写配置文件推荐组合：`JSON.tryParse(string.load("/config.json") : "") : { ... }`，既安全又简洁。

### 示例
```aardio
import JSON;

// 安全解析配置并回退默认值
var rawText = '{"port":9090,"debug":true}';
var cfg = JSON.tryParse(rawText) : { port = 8080; debug = false };
io.print("端口:", cfg.port, "调试:", cfg.debug);
```

## 端到端常用骨架

### 读写 JSON 配置
```aardio
import JSON;
var cfg = JSON.tryParse(string.load("/config.json") : "") : { host = "127.0.0.1"; port = 8080 };
cfg.port = 9090;
string.save("/config.json", JSON.stringify(cfg, true));
```

### 发送 JSON POST 请求
```aardio
import JSON;
import inet.http;
var resp, err, code = inet.http.post("https://httpbin.org/post", JSON.stringify({ q = "aardio" }), "Content-Type: application/json");
if(resp) io.print(JSON.tryParse(resp));
```
