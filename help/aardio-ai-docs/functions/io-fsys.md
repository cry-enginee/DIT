# 函数参考 · 文件与目录（io / fsys）

> 返回总索引：[README.md](../README.md)

`io` 已内置（全平台）；`fsys` 需 `import fsys;`，**绝大多数常用函数已跨平台支持 Windows / Linux / macOS**（Windows 走 Kernel32/Shell32，Linux/macOS 通过 `if(!_k32)` 自动回退至内核 `io.*` 与 `posix.*`；仅 `fsys.operation` / PIDL / `findData` / `getTime` / `deleteEx` 延迟重启删除及 Win32 属性位读写限 Windows）。路径以单个 `/` 或 `\` 开头（如 `"/config.json"`）默认定位到应用程序所在目录。

## 函数索引

| 函数 | 简介 | 出参 / 副作用 |
|---|---|---|
| `io.print` | 向标准输出打印一个或多个值并自动换行。 | 向标准输出（stdout）写入文本。 |
| `io.fullpath / exist / stat / splitpath / joinpath / createDir / remove` | 常用路径规范化、存在性与元数据检测、路径拆拼与基础文件目录操作（全平台）。 | `createDir`/`remove`/`rename` 修改磁盘文件系统。 |
| `io.open / io.file` | 打开或创建文件句柄，用于大文件流式读写、逐行处理与随机定位（全平台）。 | 占用系统文件句柄，写模式会创建或修改磁盘文件；用完必须 `f.close()`。 |
| `io.file 读写与定位方法` | `io.open` 返回的文件对象支持逐行、分块、缓冲区、结构体读写与随机定位。 | 推进/移动文件指针；`readBuffer` **⚠ 原地写入 `buf`**；… |
| `fsys.enum / list / each / searchFile` | 递归遍历与检索目录，按通配符筛选文件与子目录（全平台：Win32 & POSIX）。 | 读取磁盘目录；常用外部表收集结果。 |
| `fsys.copy / move / delete / createDir / getTempDir` | 批量复制、移动、递归删除文件与目录树（全平台：Win32 & POSIX；Shell UI/回收站选项限 Windows）。 | ⚠ 直接修改或删除磁盘上的文件与目录树。 |
| `fsys.dlg（跨平台原生文件/目录对话框）` | 弹出原生文件打开、多选、目录选择与保存对话框（Win32 & macOS Cocoa `NSOpenPanel`）。 | 模态弹出系统原生对话框。 |

---

## `io.print`

向标准输出打印一个或多个值并自动换行。

```aardio
io.print(val1 [, val2, ...])
```

**参数**

| 参数 | 说明 |
|---|---|
| `val1, ...` | [可选] 任意值，多参数间以制表符分隔。 |

**返回值**：无返回值（`null`）。

**出参 / 副作用**：向标准输出（stdout）写入文本。

**注意**：命令行脚本/自动化任务推荐用 `io.print`；交互式窗口调试可用 `console.log`。

```aardio
io.print("结果:", 100, true);
```

## `io.fullpath / exists / stat / isDir / isFile / list / move / splitpath / joinpath / createDir / remove`

常用路径规范化、存在性与元数据检测、目录列举、文件移动与基础文件目录操作（全平台）。

```aardio
io.fullpath(p)  |  io.exists(p [, mode])  |  io.stat(p)  |  io.isDir(p)  |  io.isFile(p)  |  io.list(dir [, mask])  |  io.move(oldPath, newPath [, flags])
io.splitpath(p)  |  io.joinpath(a, b, ...)  |  io.createDir(d)  |  io.remove(p)
```

**参数**

| 参数 | 说明 |
|---|---|
| `io.fullpath(p)` | 将相对路径或 `/...` 程序目录路径展开为完整绝对路径；非法/空串返回 `null`。 |
| `io.exists(p [, mode])` | 检测文件或目录是否存在（兼容旧名 `io.exist`）；存在返回完整路径，不存在或非法入参返回 `null` 不抛错。`mode` 可选：`0`/省略=存在、`2`=可写文件、`4`=可读文件、`6`=可读写文件（目录在 2/4/6 下返回 `null`）。 |
| `io.stat(p)` | 跨平台获取文件/目录元数据（不穿透符号链接），返回 `{ size; mtime; isDir; isFile; isSymlink; ... }`，不存在返回 `null`。 |
| `io.isDir(p) / io.isFile(p)` | 检测路径是否为目录（返回布尔）或文件（文件返回 `true`、目录返回 `false`、不存在返回 `null`）。 |
| `io.list(dir [, mask])` | 返回目录下所有文件/目录名称数组（非完整路径），默认 `dir="/"`、`mask="*.*"`。 |
| `io.move(oldPath, newPath [, flags])` | 移动/重命名文件，`flags` 为 `MoveFileEx` 兼容选项（默认 `2`，传 `3` 或 `true` 允许覆盖）。 |
| `io.splitpath(p)` | 拆解路径为 `{ drive; dir; file; name; ext }`。 |
| `io.joinpath(...)` | 拼接多个路径片段并自动规范斜杠。 |
| `io.createDir(d) / io.remove(p) / io.rename(a, b)` | 递归创建目录、删除文件、重命名文件。 |

**返回值**：`exists` 返回路径字符串或 `null`；`splitpath` 返回路径信息表；`list` 返回名称数组；`createDir`/`remove`/`rename`/`move` 返回布尔值或路径。

**出参 / 副作用**：`createDir`/`remove`/`rename`/`move` 修改磁盘文件系统。

**注意**：`if(io.exists(p))` 可直接判断文件是否存在（`io.exist` 仍作为兼容别名保留）。

```aardio
var sp = io.splitpath("C:\work\demo.aardio");
io.print(sp.dir, sp.name, sp.ext);
io.print(io.joinpath("C:\work", "sub", "a.txt"));
```

## `io.open / io.file`

打开或创建文件句柄，用于大文件流式读写、逐行处理与随机定位。

```aardio
io.open(path [, mode = "r"])   // 等价于 io.file(path, mode)
```

**参数**

| 参数 | 说明 |
|---|---|
| `path` | [必需] 文件路径。 |
| `mode` | [可选] 打开模式，默认 `"r"`（只读）。常用：`"rb"` 二进制只读、`"wb"` 覆盖写、`"ab"` 追加写、`"r+b"` 读写、`"w+b"` 清空并读写。 |

**返回值**：成功：返回 `io.file` 文件对象。 失败：返回 `null, 错误信息`。

**出参 / 副作用**：占用系统文件句柄，写模式会创建或修改磁盘文件；用完必须 `f.close()`。

**注意**：二进制文件务必在模式中带 `b`（如 `"rb"`/`"wb"`）。

```aardio
// var f, err = io.open("/demo.txt", "wb");
// if(f) { f.write("hello\n"); f.close(); }
io.print(type(io.open)); // function
```

## `io.file 读写与定位方法`

`io.open` 返回的文件对象支持逐行、分块、缓冲区、结构体读写与随机定位。

```aardio
f.read(arg) | f.readLine() | f.lines() | f.readBuffer(buf, len) | f.write(...) | f.writeBuffer(buf, len) | f.seek(whence, off) | f.size() | f.close()
```

**参数**

| 参数 | 说明 |
|---|---|
| `f.read(arg)` | 省略读一行；`n > 0` 读 `n` 字节；`-1` 读到文件尾；传入结构体则直接读入并返回该结构体。 |
| `f.readLine() / f.lines()` | 读取单行文本（不含换行）；`f.lines()` 返回供 `for(line in f.lines())` 使用的迭代器。 |
| `f.readTo(endStr) / f.readback(n)` | `readTo` 一直读到遇到 `endStr`；`readback` 向回倒读 `n` 字节。 |
| `f.readBuffer(buf [, len])` | 直接读入 `raw.buffer`，返回实际读取字节数（到末尾返回 `null`）。 |
| `f.write(...) / f.writeBuffer(buf [, len])` | 写入字符串/结构体，或直接写出 `raw.buffer` 并返回实际写入字节数。 |
| `f.seek(whence [, offset = 0])` | `whence` 为 `"set"`（开头）、`"cur"`（当前）或 `"end"`（末尾），返回新位置。 |
| `f.size() / f.size64() / f.seteof() / f.flush() / f.close()` | 获取文件大小、截断至当前位置、刷盘、关闭句柄。 |

**返回值**：`read*` 返回数据或 `null`；`readBuffer`/`writeBuffer` 返回字节数或 `null`；`size64()` 返回 `math.size64`。

**出参 / 副作用**：推进/移动文件指针；`readBuffer` **⚠ 原地写入 `buf`**；`write*`/`seteof` 修改磁盘文件。

**注意**：读写大块二进制数据用 `readBuffer` / `writeBuffer` 零多余字符串拷贝。

```aardio
// 逐行读取模式示意：
// var f = io.open("/app.log", "rb");
// for(line in f.lines()) { io.print(line); }
// f.close();
io.print(type(io.file)); // function
```

## `fsys.enum`

递归遍历目录，按通配符筛选文件与子目录（全平台支持 Windows / Linux / macOS；同族 `fsys.list`、`fsys.each`、`fsys.searchFile` 亦均跨平台）。

```aardio
import fsys;
fsys.enum(dir, wildcard, proc [, subdir = true])
```

**参数**

| 参数 | 说明 |
|---|---|
| `dir` | [必需] 起始目录路径。 |
| `wildcard` | [必需] 通配符字符串或数组，如 `"*.md"`、`{"*.png"; "*.jpg"}`。 |
| `proc` | [必需] 回调函数 `function(dirName, fileName, fullpath, findData)`：遇到**文件**时 `fileName` 为文件名；遇到**子目录**时 `fileName` 为 `null`、`dirName` 为子目录名。返回 `false` 立即中止遍历。 |
| `subdir` | [可选] 是否递归子目录（默认 `true`），也可传过滤函数决定是否进入该子目录。 |

**返回值**：无返回值（`null`）。

**出参 / 副作用**：读取磁盘目录；常用外部表收集结果。

**注意**：回调内用 `if(fileName)` 区分文件与子目录；Linux/macOS 下底层走 `io.list`，回调第 4 参 `findData` 提供 `{ cFileName; dwFileAttributes; isDir }`（不含 Win32 `FILETIME`，跨平台时间戳/元信息请用 `io.stat(fullpath)`）。

```aardio
import fsys;
// var files = {};
// fsys.enum("./docs", "*.md", function(dir, file, fullpath){
//     if(file) table.push(files, fullpath);
// }, true);
io.print(type(fsys.enum)); // function
```

## `fsys.copy / move / delete / createDir / getTempDir`

批量复制、移动、递归删除文件与目录树（全平台支持 Windows / Linux / macOS；同族 `fsys.rename`、`fsys.remove`、`fsys.clear`、`fsys.createParentDir`、`fsys.deleteEmptyDir`、`fsys.isDir`/`isFile`/`isEmptyDir`、`fsys.getFileName`/`getExtensionName`/`getParentDir`、`fsys.size`/`formatSize`、`fsys.file` 均已跨平台）。

```aardio
import fsys;
fsys.copy(src, dst)  |  fsys.move(src, dst)  |  fsys.delete(path)  |  fsys.createDir(dir)  |  fsys.getTempDir()
```

**参数**

| 参数 | 说明 |
|---|---|
| `src, dst` | [必需] 源与目标文件/目录路径。 |
| `path / dir` | [必需] 要删除或创建的路径。 |

**返回值**：`copy`/`move`/`delete` 返回布尔值；`createDir`/`getTempDir` 返回路径字符串或 `null`。

**出参 / 副作用**：⚠ 直接修改或删除磁盘上的文件与目录树。

**跨平台实现与 Windows 专属边界**：
- **POSIX（Linux / macOS）回退实现**：`copy` 使用 `io.open` 1MB 分块流式复制并通过 `posix.readlink`/`posix.symlink` 保留符号链接；`move` 优先 `io.rename`，跨文件系统（EXDEV）自动回退 `copy + delete`；`delete` 递归删除目录且不穿透符号链接；`getTempDir` 依次读取 `TMPDIR`/`TEMP`/`TMP` 并回退 `"/tmp/"`；`getSpecial` 回退 `io.getSpecial`。
- **仅 Windows 专属子集**：`fsys.operation`（`SHFileOperationW` 回收站/进度条/多目标通配符操作）、`fsys.idListFromPath` / `pathFromIdList`、`fsys.findData` / `getTime`（`WIN32_FIND_DATA`；跨平台请改用 `io.stat`）、`fsys.deleteEx` 延迟重启删除回退，以及 `setAttributes`/`isHidden`/`isReadonly`/`isSystem` 的 Win32 属性位。
- **注意**：`fsys.delete` 可递归删非空目录，调用前务必确认路径非空且正确。

```aardio
import fsys;
io.print("临时目录:", fsys.getTempDir());
```

## `fsys.dlg（跨平台原生文件/目录对话框）`

弹出系统原生文件选择、目录选择与文件保存对话框（Windows 自动走 Win32，macOS 自动走 Cocoa `NSOpenPanel`/`NSSavePanel`；**严禁**外调 `osascript` 或 PowerShell）。

```aardio
import fsys.dlg;
var path  = fsys.dlg.open([filter, title, initDir, ownerForm])
var paths = fsys.dlg.openEx([filter, title, initDir, ownerForm])
var dir   = fsys.dlg.openDir([initDir, ownerForm, title])
var save  = fsys.dlg.save([filter, title, initDir, ownerForm, defFile])
```

**参数**

| 参数 | 说明 |
|---|---|
| `filter` | [可选] 文件筛选器，如 `"脚本文件|*.aardio|所有文件|*.*||"`。 |
| `title` | [可选] 对话框标题。 |
| `initDir` | [可选] 初始打开目录。 |
| `ownerForm` | [可选] 所属父窗体 `winform`（可省略或传 `null`）。 |
| `defFile` | [可选，仅 `save`] 默认保存文件名。 |

**返回值**：用户确认返回选中的完整路径字符串（`openEx` 返回路径数组）；用户取消返回 `null`。

**出参 / 副作用**：弹出阻塞式原生系统对话框。

```aardio
import fsys.dlg;
var dir = fsys.dlg.openDir(null, null, "请选择项目目录");
if(dir) io.print("选中目录:", dir);
```
