# 常用代码模板与实战避坑速查

> 返回总索引：[README.md](README.md) · 完整教程：[../AARDIO-TUTORIAL.md](../AARDIO-TUTORIAL.md)

汇总原生优先的跨平台实用骨架及 AI/工程实战中最高频的语法与运行时避坑对照表。

---

## 一、高频易错点全量对照表

| 容易误写的写法 | 正确写法 | 原因说明 |
|---|---|---|
| `arr[0]` | `arr[1]` | 数组、字符串、缓冲区下标均从 `1` 开始。 |
| `"a" + "b"` | `"a" ++ "b"` | `+` 仅做数值加法，字符串拼接统一用 `++`（请勿主动写 `a .. b`）。 |
| `"第一行\r\n第二行"` | `'第一行\r\n第二行'` | 双引号不解析转义，需要换行/制表/字节转义必须用单引号。 |
| `var n = opt : 10;`（当 `0` 合法） | `var n = opt !== null ? opt : 10;` | `0` 是假值，`:` 会把 `0` 当成缺省覆盖掉。 |
| `for(i = 1, 10)` | `for(i = 1; 10; 1)` | 计数 `for` 用分号且包含终点。 |
| `for(x in string.split(s, ","))` | `var a = string.split(s, ","); for(i=1; #a; 1){ var x = a[i]; }` | `for..in` 对表需要 `k, v` 双变量；数组按序请用计数 `for`。 |
| `table.insert(arr, v)` 追加到尾部 | `table.push(arr, v)` | `table.insert` 省略位置默认插入第 `1` 位（队首）。 |
| `table.sort(a, function(x,y){ return x<y })` | `table.sort(a, function(y){ return owner<y })` | 排序比较器仅传 1 个参数，左侧元素是 `owner`。 |
| `#dict == 0` 判字典是否为空 | `!table.next(dict)` | `#` 只计算连续整数数组部分的长度。 |
| `string.split("a::b", "::")` | `string.splitLiteral("a::b", "::")` | `string.split` 按字符集拆分；固定子串请用 `splitLiteral`。 |
| `new MyClass()` | `MyClass()` | 实例化类不需要 `new`。 |
| `class C { ctor(){ var x=1 }; m=function(){ return x } }` | `class C { ctor(){ this.x=1 }; m=function(){ return this.x } }` | `ctor` 内 `var` 局部变量对同级类方法不可见，必须挂 `this`。 |
| 在 `class` 内直接写 `this = Base()` | `this = ..Base()` | 类体有独立命名空间，引用外层全局类/库需加 `..`。 |
| `obj@ = { __tostring = ... }` | `obj@ = { _tostring = ... }` | 元方法名统一使用单下划线；普通 `_` 开头字段首次赋值后只读。 |
| 依赖 `true ? false : 3` 返回 `3` 或 `try { return }` 不退出外层 | 显式启用 `// @dialect aau` / `dit.dialect("aau")`；或通用写法用 `if/else` 与外层变量 | DIT 默认标准三元与 `try` 直接返回外层；官方 `aau` 方言需显式开启。 |
| 线程内直接使用主线程 `import` 的库 | 在线程函数内重新 `import` | 每个工作线程拥有独立 VM 环境，且跨线程传表丢失函数成员。 |
| GDI+ / `plus` 写颜色 `0x2563EB` 看不到 | `0xFF2563EB` | 颜色格式是 `0xAARRGGBB`，漏写高位 `FF` 会全透明。 |
| 在 `wb.external` 回调内同步调 `wb.eval` | 在回调内直接 `return` 给前端 `await` | 同步反向调用会与 WebView 互锁死锁。 |
| 拼 `osascript` / PowerShell 选目录 | `import fsys.dlg; fsys.dlg.openDir()` | 跨平台已原生对接 Win32 / macOS Cocoa `NSOpenPanel`。 |
| 为查环境变量/哈希/压缩裸调 DLL 或外调命令 | 用内置 `string.getenv` / `crypto.*` / `__rt_zlib` / `aio.*` | DIT 内核原生零依赖、零黑窗、跨平台。 |

---

## 二、原生优先端到端常用骨架

### 1. 安全读写 JSON 配置（跨平台路径）
```aardio
import JSON;
var cfgPath = io.joinpath(io.curDir(), "config.json");
var cfg = JSON.tryParse(string.load(cfgPath) : "") : { host = "127.0.0.1"; port = 8080 };
cfg.port = 9090;
string.save(cfgPath, JSON.stringify(cfg, true));
```

### 2. 跨平台原生文件/目录选择框（Win32 & macOS 自动原生）
```aardio
import fsys.dlg;
var dir = fsys.dlg.openDir(null, null, "请选择项目目录");
if(dir) io.print("已选择目录:", dir);
```

### 3. 发送 JSON POST 请求与跨平台 URL 解析
```aardio
import JSON;
import inet.url;
import inet.http;

var u = inet.url.split("https://httpbin.org/post?lang=aardio");
io.print("host=", u.host, "path=", u.path);

var resp, err, code = inet.http.post(
    "https://httpbin.org/post",
    JSON.stringify({ q = "aardio" }),
    "Content-Type: application/json"
);
if(resp) io.print(JSON.tryParse(resp));
else io.print("请求失败:", code, err);
```

### 4. 内核 `crypto`（AES-GCM 认证加密）与 `aio.workers` + `sync.atomic` 多核计算
```aardio
// 原生 AES-256-GCM 认证加解密（零外部 DLL）
var key = crypto.randomBytes(32);
var iv  = crypto.randomBytes(12);
var ct, tag = crypto.aesGcmSeal(key, iv, "header", "secret payload");
var pt = crypto.aesGcmOpen(key, iv, "header", ct, tag);
io.print("解密:", pt);

// 原生多核 Worker + 无锁原子计数
var ctr = sync.atomic("demo_sum", 0);
ctr.set(0);
aio.workers(4, "aardio", "var c = sync.atomic('demo_sum'); for(i=1; 1000; 1) c.add(1); return WORKER_ID;");
io.print("总计:", ctr.get()); // 4000
```

### 5. 跨平台 `win.form` + `plus` 自绘按钮
```aardio
import win.ui;
/*DSG{{*/
var winform = win.form(text="DIT 跨平台示例"; right=420; bottom=220)
winform.add(
edText={cls="edit"; text="Hello DIT"; left=24; top=32; right=396; bottom=62};
btnRun={cls="plus"; text="确认"; left=150; top=100; right=270; bottom=138; bgcolor=0xFF2563EB; color=0xFFFFFFFF; border={radius=6}};
)
/*}}*/
winform.btnRun.oncommand = function() {
    winform.msgbox("输入内容: " ++ winform.edText.text);
};
winform.show();
win.loopMessage();
```

### 6. 按需开启官方 `aau` 方言兼容旧脚本
```aardio
// @dialect aau
// 本文件自动采用官方 aardio 伪三元与闭包作用域 try/catch
var x = true ? false : 3; // 3
var f = function() {
    try { return "only-exits-try"; }
    return "after-try";
};
io.print(x, f()); // 3  after-try
```
