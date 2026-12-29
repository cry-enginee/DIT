# 函数参考 · 常用标准库（JSON / HTTP / GUI / WebView2 / GDI+）

> 返回总索引：[README.md](../README.md)

以下为项目开发最高频的官方标准库，均按需 `import` 后即可使用。

## 函数索引

| 函数 | 简介 | 出参 / 副作用 |
|---|---|---|
| `console（控制台交互）` | 提供表格展开打印、结构转储与终端交互（Windows 原生控制台 / POSIX `io.stdout` + ANSI 跨平台）。 | 写入标准输出或阻塞等待用户输入。 |
| `JSON.stringify` | 将 aardio 表或基本值编码为标准 JSON 字符串。 | 无。 |
| `JSON.parse / JSON.tryParse` | 将 JSON 文本解析为 aardio 表或对应基础值。 | 无。 |
| `string.builder` | 高性能可变字符串构建器，适合大循环高频拼接（全平台：Windows / Linux / macOS）。 | ⚠ `append` / `trim*` / `clear` 均原地修改内部缓冲区。 |
| `inet.http.get / inet.http.post / inet.httpFile` | 发起 HTTP/HTTPS 请求或直接下载文件到磁盘（Windows WinINet / macOS `macos.http`；Linux 无头端请用 `hpsocket.ssl.httpClient` 或 `aio`）。 | 发起网络请求；使用 `inet.httpFile(url, savePath).… |
| `win.form（跨平台原生桌面窗口）` | 创建原生桌面窗口、添加控件、响应点击事件并启动消息循环（Windows Win32 & macOS Cocoa）。 | 创建并显示原生系统桌面窗口。 |
| `web.view（跨平台嵌入浏览器）` | 在原生桌面窗口中嵌入 WebView2（Windows）/ WKWebView（macOS），建立网页 JS 与本地 aardio 双向调用。 | 在窗口中渲染网页并与 JS 建立异步通信桥。 |
| `gdip（跨平台图像与矢量绘图）` | 加载、缩放、保存 PNG/JPG/WebP/GIF/BMP 位图并进行抗锯齿矢量绘图（Windows GDI+ / macOS CoreGraphics / Linux 头解析 + `ffmpeg`）。 | 在位图内存中绘制像素并占用绘图句柄；绘制完毕需调用 `brush.delete()` / `g.delete()` / `bmp.dispose()`。 |
| `inet.url（跨平台 URL 解析）` | 纯 aardio 跨平台 URL 拆分、查询参数编解码与路径拼接（零外部 DLL）。 | 无。 |

---

## `console（控制台交互）`

提供表格展开打印、结构转储、清屏与行输入交互（Windows 自动打开/复用 UTF-8 控制台窗口；Linux / macOS 下 `log` / `write` / `printf` / `varDump` / `dumpTable` / `clearScreen` / `getText` 自动走 `io.stdout` + ANSI 转义序列与 `io.stdin.readLine`，仅控制台窗口句柄与底层键鼠事件 API 限 Windows）。

```aardio
import console;
console.log(...)  |  console.varDump(...)  |  console.getText(prompt)  |  console.pause([close])
```

**参数**

| 参数 | 说明 |
|---|---|
| `console.log(...)` | 输出多个值并换行，自动友好格式化表结构。 |
| `console.varDump(...)` | 递归打印任意值的完整嵌套结构与字段类型（调试神器）。 |
| `console.getText([prompt])` | 显示提示并读取一行用户输入文本。 |
| `console.pause([close, msg])` | 暂停等待按键；`close = true` 按键后直接关闭控制台。 |

**返回值**：`getText` 返回用户输入的字符串；其余返回 `null`。

**出参 / 副作用**：打开/写入控制台窗口或阻塞等待用户输入。

**注意**：自动化/无头命令行脚本不要调 `console.pause()`，请改用 `io.print`。

```aardio
import console;
console.log("你好 aardio");
console.varDump({ ok = true; items = { 1, 2, 3 } });
console.pause(true);
```

## `JSON.stringify`

将 aardio 表或基本值编码为标准 JSON 字符串。

```aardio
import JSON;
JSON.stringify(val [, pretty = false])
```

**参数**

| 参数 | 说明 |
|---|---|
| `val` | [必需] 要编码的表、数组或基本值（空表想输出为 `[]` 请用 `table.array()` 创建）。 |
| `pretty` | [可选] 是否输出带缩进换行的格式化 JSON，默认 `false`（紧凑单行）。 |

**返回值**：返回 JSON 字符串。

**出参 / 副作用**：无。

**注意**：中文默认直出 UTF-8，简洁可读。

```aardio
import JSON;
var s = JSON.stringify({ name = "aardio"; list = { 1, 2 } }, true);
io.print(s);
```

## `JSON.parse / JSON.tryParse`

将 JSON 文本解析为 aardio 表或对应基础值。

```aardio
import JSON;
JSON.parse(str)  |  JSON.tryParse(str)
```

**参数**

| 参数 | 说明 |
|---|---|
| `str` | [必需] JSON 格式字符串（自动兼容 UTF-8 BOM 头）。 |

**返回值**：`JSON.parse` 成功返回解码后的值，格式错误抛出异常； `JSON.tryParse` 成功返回值，格式错误安全返回 `null, 错误信息`。

**出参 / 副作用**：无。

**注意**：解析来自外部文件或网络接口的 JSON 时，**优先使用 `JSON.tryParse`**。

```aardio
import JSON;
var obj, err = JSON.tryParse('{"ok":true,"tags":["a","b"]}');
if(obj) io.print(obj.ok, obj.tags[1]); // true  a
```

## `string.builder`

高性能可变字符串构建器，适合大循环高频拼接（全平台支持 Windows / Linux / macOS，底层基于内核 `raw.buffer` / `raw.copy`）。

```aardio
import string.builder;
var sb = string.builder([initCapOrStr])
```

**参数**

| 参数 | 说明 |
|---|---|
| `sb.append(...)` | 向尾部原地追加一个或多个字符串。 |
| `sb.trim / trimLeft / trimRight([chars])` | 原地清理首尾字符。 |
| `sb.clear() / sb.save(path)` | 清空缓冲 / 直接保存到磁盘文件。 |

**返回值**：`tostring(sb)` 返回最终字符串；`#sb` 返回当前字节长度。

**出参 / 副作用**：⚠ `append` / `trim*` / `clear` 均原地修改内部缓冲区。

**注意**：高频拼接几千次以上再使用；普通少量拼接直接用 `++` 或 `string.join`。

```aardio
import string.builder;
var sb = string.builder();
for(i = 1; 4; 1) sb.append("item-", tostring(i), ", ");
sb.trimRight(", ");
io.print(tostring(sb)); // item-1, item-2, item-3, item-4
```

## `inet.http.get / inet.http.post / inet.httpFile`

发起 HTTP/HTTPS 请求或直接下载文件到磁盘（支持 **Windows** WinINet 与 **macOS** 原生 `macos.http`；Linux 无头服务端请使用跨平台 `hpsocket.ssl.httpClient` 或内核 `aio`）。

```aardio
import inet.http;
var data, err, code = inet.http.get(url [, headers])
var data, err, code = inet.http.post(url, body [, headers])
```

**参数**

| 参数 | 说明 |
|---|---|
| `url` | [必需] 完整请求地址（自动支持 HTTPS 与系统代理）。 |
| `body` | [必需，仅 post] 请求体字符串或表单表；发送 JSON 时传 `JSON.stringify(tbl)` 并加请求头 `"Content-Type: application/json"`。 |
| `headers` | [可选] 附加 HTTP 请求头字符串或键值表。 |

**返回值**：成功：返回响应正文字符串。 失败：返回 `null, 错误信息, HTTP状态码`。

**出参 / 副作用**：发起网络请求；使用 `inet.httpFile(url, savePath).download()` 会直接将文件写入磁盘。

**注意**：需保持 Cookie、自定义超时或连续发多请求时，创建实例 `var http = inet.http(); ... http.close();`。

```aardio
import inet.http;
var html, err, code = inet.http.get("https://example.com");
if(html) io.print("字节数:", #html);
else io.print("失败:", code, err);
```

## `win.form（跨平台原生桌面窗口）`

创建原生桌面窗口、添加控件、响应点击事件并启动消息循环（Windows 走 Win32，macOS 走原生 Cocoa，一套代码跨平台运行）。

```aardio
import win.ui;
var winform = win.form(text="标题"; right=480; bottom=300)
```

**参数**

| 参数 | 说明 |
|---|---|
| `win.form({...})` | 配置窗口标题 `text`、宽高 `right`/`bottom`、样式等。 |
| `winform.add({...})` | 批量创建子控件（常用 `cls`：`"button"`、`"edit"`、`"static"`、`"plus"` 自绘控件）。 |
| `ctrl.oncommand` | 绑定点击事件函数 `function(id, event){ ... }`。 |
| `winform.show() / win.loopMessage()` | 显示窗口并启动消息循环，直到主窗口关闭后返回。 |

**返回值**：`win.form` 返回窗口对象；`winform.add` 返回控件集合。

**出参 / 副作用**：创建并显示原生系统桌面窗口。

**注意**：主界面线程切忌长时间 `sleep()`；延时用 `winform.setTimeout(fn, ms)`，耗时任务放 `thread.invoke`。使用可视化设计器与原生截屏预览时，请用 `/*DSG{{*/` ... `/*}}*/` 包裹 `win.form` 与 `winform.add(...)`，控件之间预留 `8~12px` 间距避免重叠；多行文本换行请使用单引号 `'\r\n'`（双引号不转义）。

```aardio
import win.ui;
/*DSG{{*/
var winform = win.form(text="窗口示例"; right=400; bottom=220)
winform.add(
btn={cls="button";text="点我";left=140;top=80;right=260;bottom=120;};
)
/*}}*/
winform.btn.oncommand = function(){
	winform.msgbox("你好，桌面程序！");
};
winform.show();
win.loopMessage();
```

## `web.view（跨平台嵌入浏览器）`

在原生桌面窗口中嵌入 Edge WebView2（Windows）或 WKWebView（macOS）现代浏览器，并建立网页 JS 与本地 aardio 的双向调用。

```aardio
import win.ui;
import web.view;
var wb = web.view(winform)
```

**参数**

| 参数 | 说明 |
|---|---|
| `winform` | [必需] 承载浏览器的宿主 `win.form` 窗口对象。 |
| `wb.external` | 导出给网页 JS 调用的本地函数表，网页中通过 `await aardio.方法名(...)` 异步调用。 |
| `wb.html / wb.go(url)` | 直接加载 HTML 字符串或跳转到指定网址。 |
| `wb.doScript(js) / wb.invoke(fnName, ...)` | 从本地异步执行网页中的 JavaScript 代码或函数。 |

**返回值**：返回 `web.view` 浏览器实例。

**出参 / 副作用**：在窗口中渲染网页并与 JS 建立异步通信桥。

**注意**：**关键约束**：在被网页调用的 `wb.external` 函数内部，禁止同步阻塞调用 `wb.eval` / `wb.xcall`（容易互锁）；请直接 `return` 返回给 `await`，或异步调用 `wb.invoke` / `wb.doScript`。

```aardio
import win.ui;
import web.view;

var winform = win.form(text="WebView2"; right=640; bottom=420);
var wb = web.view(winform);
wb.external = {
    hello = function(name){ return "你好, " ++ name; };
};
wb.html = '<!doctype html><html><body><button id="b">调用本地</button><p id="p"></p><script>document.getElementById("b").onclick=async()=>{document.getElementById("p").innerText=await aardio.hello("WebView2");};</script></body></html>';
winform.show();
win.loopMessage();
```

## `gdip（跨平台图像与矢量绘图）`

加载、缩放、保存位图并进行抗锯齿矢量绘图（Windows 走原生 GDI+；macOS 走 CoreGraphics `macos.gfx`；Linux 支持纯 aardio PNG/JPEG/WebP/GIF/BMP 头部尺寸解析，并可经 `ffmpeg` 完成 `resize`/`clone`/`save`/`saveToBuffer`）。

```aardio
import gdip;
var bmp = gdip.bitmap(pathOrW [, h])
var g = bmp.getGraphics()
```

**参数**

| 参数 | 说明 |
|---|---|
| `gdip.bitmap(pathOrW [, h])` | 传路径/缓冲区加载图片，或传宽高创建空白画布。 |
| `bmp.getGraphics()` | 获取绘图画布对象；设置 `g.smoothingMode = 4` 开启抗锯齿。 |
| `gdip.solidBrush(argb)` | 创建纯色画刷，颜色格式必须为 **`0xAARRGGBB`**（如不透明蓝 `0xFF2563EB`）。 |
| `bmp.save(path [, quality])` | 按扩展名保存为 `.png`/`.jpg`/`.bmp`，JPG 支持质量 `0..100`。 |

**返回值**：返回位图或画布对象；`save` 返回布尔值。

**出参 / 副作用**：在位图内存中绘制像素并占用 GDI+ 句柄；绘制完毕需调用 `brush.delete()`、`g.delete()`、`bmp.dispose()`。

**注意**：颜色必须是 **`0xAARRGGBB`**，漏写高位 `FF` 会变成完全透明不可见！

```aardio
import gdip;
var bmp = gdip.bitmap(200, 80);
var g = bmp.getGraphics();
g.smoothingMode = 4;
var brush = gdip.solidBrush(0xFF2563EB); // 0xAARRGGBB
g.fillRectangle(brush, 0, 0, 200, 80);
brush.delete();
g.delete();
bmp.save("/out.png");
bmp.dispose();
```

---

## 更多 DIT 自研跨平台与系统标准库速览

以下均为 DIT 自研 `lib/aardio/` 内置标准库（零外部第三方 DLL），完整函数入参/出参/返回值列表见 [../../AARDIO-TUTORIAL.md](../../AARDIO-TUTORIAL.md)：

| 库模块 | 典型导入与核心用法 | 说明 |
|---|---|---|
| **`win.ui` 与 `win.{sys,gfx,runtime}.*`** | `import win.ui;` / `import win.ui.agent;` / `import win.sys.reg;`（兼容 `import win.reg;`）/ `import win.gfx.font;` / `import win.runtime.timer;` | `win.ui` 已整合至 `win/ui/_.aardio`（含跨平台 `win.backend`）；系统、图形、运行时子模块按 `win.sys.*`、`win.gfx.*`、`win.runtime.*` 组织，并内置无侵入式 `win.ui.agent` 自动化驱动 |
| **`hpsocket.*`** | `import hpsocket.tcpServer;` / `tcpPackServer` / `httpServer` / `ssl.httpClient` / `socks5Server` | 基于内核 `aio` 的高并发 TCP/Pull/Pack/UDP/HTTP/SSL/SOCKS5 网络库（零外部 DLL） |
| **`crypt.*` & `zlib.*`** | `import crypt.aes;` / `crypt.jwt` / `crypt.hmac` / `crypt.rsa`；`import zlib.zip;` / `zlib.unzip` | 跨平台 AES-CTR/GCM、JWT（强制密钥与 `exp`/`nbf` 校验）、HMAC、RSA、ZIP/GZIP 压缩与大包按需解压 |
| **`dns` / `ssh` / `sftp`** | `import dns;` / `import ssh;` / `import sftp;` | Do53/DoT/DoH 统一 DNS 客户端；纯 aardio SSH-2 与 SFTP 客户端（含严格主机密钥与路径安全校验） |
| **`fsys.excel` / `word` / `ppt`** | `import fsys.excel;` / `import fsys.word;` / `import fsys.ppt;` | 跨平台零 COM Office 读写套件，覆盖新版 `.xlsx`/`.docx`/`.pptx` 与 97–2003 `.xls`/`.doc`/`.ppt` |

> **安全提示**：`inet.http` 与 `inet.whttp` 默认开启 HTTPS 证书严格校验；仅在受控内网自签场景下按需调用 `http.ignoreCertErrors(true)`。
