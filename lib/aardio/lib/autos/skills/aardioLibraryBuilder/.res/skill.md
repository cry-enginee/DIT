# aardio 扩展库构建与维护技能包
<!-- autos.skill.namespace: autos.skills.aardioLibraryBuilder -->
<!-- autos.skill.description: 用于规划、生成、维护、验证与发布 aardio 扩展库的技能包 -->
<!-- autos.skill.version: 0.1.1 -->
<!-- autos.skill.minAutos: 4.5 -->
## 技能定位

本技能包用于高效建设和维护 aardio 扩展库：库文件结构、文档目录、智能提示、API 预研、示例迁移、自动验证与发布。只有当目标库依赖 .NET 程序集时，才有必要使用本技能包中基于 `dotNet.reflection` 的辅助函数。

## 核心原则

1. **文档是可选的部分，但智能提示是必须的部分**：只有用法较复杂或接口较多的扩展库需要在  `~/docs/library/`（或   `/docs/library/`）下创建独立的文档，但所有扩展库源码中必须包含智能提示部分。智能提示是指 aardio 库源码内由 `/*****intellisense() ... end intellisense*****/` 包围的注释，用于自动生成 IDE 的代码补全智能提示，也用于自动生成`库参考`文档，例如标准库 fsys 的库参考 `doc://library-reference/fsys/_.md` 就是根据 fsys 库内的智能提示自动生成。
2. **aardio 库指南文档（这里指交付用户的使用指南，非开发文档）路径必须符合规范**：公共库的文档都必须放在 `~/docs/library/`，工程中的用户库文档必须放在 `/docs/library/` 。将 aardio 库的源文件路径去掉 `~/lib/` 或 `/lib/` 根目录前缀，再去掉路径末尾的 `/_.aardio` 或 `.aardio` 后缀得到相对路径，然后拼接到库文档根目录 `~/docs/library/`或 `/docs/library/` 就得到了库文档路径。 例如扩展库 `~/lib/<example>.aardio` 的库文档目录为 `~/docs/library/<example>/`。每个库文档根目录下必须至少有一个 `.aar` 索引文件与默认首页 `index.md`，例如 `~/docs/library/<example>/index.md`。aardio 工具 » 开发环境 » 扩展库打包工具（也就是`\tools\IDE\extlib.aardio`）会按此规则查找并打包扩展库对应的文档。
3. **封装第三方组件时，先调研/反射（.NET 程序集），再编写代码、智能提示、文档**：例如封装 .NET 程序集时可用 `exportDotNetAssembly` 函数导出程序集的反射信息进行分析调研，对于开源组件可尝试查找并下载 GitHub 源码与文档。第三方组件提供的 API 数量太大时，智能提示仅加入高频、稳定、经验证的 API；复杂用法写文档示例，避免把当数量过多的 API 塞进 intellisense 导致扩展库的体积太大。
4. **先做最小链路验证**：库导入、核心对象构造、关键方法调用、文档代码块编译、`.aar` 链接检查必须自动化。
5. **分批深化库文档**：先补 `index.md`、快速上手、高频组件/函数，再批量补齐目录页；避免断链和占位页。

## 主库脚手架函数

```aardio
import autos.skills.aardioLibraryBuilder;
var lb = autos.skills.aardioLibraryBuilder;

// 查询已存在库，或给新库生成候选路径
var info,err = lb.getLibPath("yourPrefix.yourLibrary");
// info: { name; path; dir; exists; candidate; docDir }

// 按规范计算/创建文档目录，生成 index.md + .aar
var docInfo,err = lb.ensureDocDir("yourPrefix.yourLibrary",{
    title = "yourPrefix.yourLibrary";
});

// 创建新扩展库主文件 + 匹配的 docs/library 文档骨架
var scaffold,err = lb.createLibraryScaffold("example.myLib",{
    title = "示例扩展库";
    description = "示例扩展库说明";
    overwrite = false;
});

// 构造 intellisense 注释块，可手工追加到库源码
var block = lb.buildIntellisenseBlock("example.myLib",{
    version = "库版本";
    start = "启动示例功能";
});
```

这些函数底层使用 aardio 标准库 `io.libpath`、`fsys`、`fsys.aar`、`loadcode` 等，不是黑盒；返回路径与表对象后可继续用普通 aardio 文件/文本工具处理。

## .NET 程序集辅助路线

当扩展库包装 .NET 程序集时，可用本技能包直接调用标准库 `dotNet.reflection` 导出类型信息，作为“文档与提示的基线数据”，但最终仍要人工筛选高频 API。

```aardio
import autos.skills.aardioLibraryBuilder;
var lb = autos.skills.aardioLibraryBuilder;

// 导出 yourNetLibrary 类型信息到库文档目录
var r = lb.saveDotNetReflection(
    "dotNet.NetNameSpace", 
    "~\lib\dotNet\NetLibraryNameSpace\.res\NetNameSpace.dll",
    {
        namespacePrefix = "NetNameSpace";
        includeMethods = false;      // 初筛时减少噪声
        includeEvents = true;
        includeFields = false;
        includeEnumValues = true;
        outputName = "reflection-baseline";
        //typeNames = ["NetNameSpace.ClassName","NetNameSpace.ClassName2"];
        typePattern = `<\.Dialog!>|<.View!>`; //等价于正则表达式 `(?>Dialog$|View$))` ，aardio 模式匹配`非捕获组`尾部只能用 `!` 表示尾部边界，`|`两侧通常应当放置`非捕获组`
    }
);

// r.markdownPath / r.jsonPath 可继续阅读、搜索或二次处理
```

经验：

- 反射数据是“候选清单”，不是智能提示最终内容。
- `typeNames` 精确筛选优先于宽泛模式；`typePattern` 使用 aardio 模式匹配，不是正则。
- 对 UI/.NET 控件，构造可行不等于真实显示可行；要补实际窗口冒烟测试。

## 库文档（使用指南）维护工作流

1. 用 `lb.ensureDocDir(libName)` 确认文档目录，公共库文档位于 `~/docs/library/...`，用户库文档位于 `/docs/library/...`。注意这是交付用户的使用指南文档，不要在此添加不适合交付用户的`开发与测试流水账`。
2. 每个目录写 `.aar`，格式 `显示名称=文件名或目录名`；目录索引指向目录，不要指向该目录下的 `.aar`。
3. `index.md` 放快速上手、安装/导入、最小示例、文档地图、常见坑。
4. API/组件页按“用途 → 最小可运行示例 → 常用属性/方法/事件 → 坑点”组织。
5. 用 `lb.validateDocTree(docDir)` 验证：
   - `.aar` 链接的文件/目录是否存在。
   - Markdown 中 ```aardio 围栏代码块是否能 `loadcode` 编译。

```aardio
import autos.skills.aardioLibraryBuilder;
var lb = autos.skills.aardioLibraryBuilder;

var report = lb.validateDocTree("yourPrefix.yourLibrary");
if(!report.ok){
    return report;
}
```

## details 内联文档

**可选**在库源码内使用以下格式的块注释添加 `内联文档`：

```aardio 

/******details(折叠状态的短标题，不要包含空白)

## 标题1 

请避免使用  `# 一级标题`（生成库参考文档时会自动添加一级标题）

## 标题2 

- 内联文档使用 Markdown 语法 
- 内联文档默认折叠显示
- 内联文档不要过多重复智能提示内容（库参考已包含智能提示）
- 内联文档要相对精简，不宜长篇大论
- details 块首尾标记的星号数目必须相同

end details******/

```

## 文档链接

在库源代码中可选添加一行 `//@guide [标题](doc://library/.../) [标题2](doc://library/.../)` 格式的相关链接，链接可以有 1 个或多个，但必须在同一行。

## 库首行注释（可选）

库文件源码的首行注释**可选**用 `//filename 中文短名` 格式（首行有且只能有 1 个空格）指定在 IDE 显示的`友好名称`。主库 `_.aardio` 首行惯例不写 `//`（IDE 显示`默认库`）。

其他库文件开头的注释请放入`块注释`，例如 fsys.batch 库：

```aardio 
//batch 批量处理
/*
可选的块注释
*/
namespace fsys;

class batch{}
```

## C/C++ 原生 DLL 与 COM/OCX 辅助路线

1. **TinyCC 编译器（`tcc`扩展库）**：
   适合用 C 语言实现的功能，可用 `tcc` 扩展库将 C 语言代码编译为原生 DLL 文件。
2. **VC++ 6.0 编译器（`vc6`扩展库）**：
   可用 vc6`扩展库生成 DLL。
3. **现代 VS/C++ 编译自动化（`process.vswhere`）**：
   - 单次执行 `cl` / `link` / `nmake` / `midl` / `rc`：`var res, err = process.vswhere.exec("cl /nologo /LD /O2 /MD ...", workDir)`（默认 `arch="x86"`，首次调用自动缓存 `vsdevcmd.bat` 环境变量到进程共享区，后续跨线程调用 <15ms）。
   - 编译 `.sln` / `.vcxproj`：`var res, err = process.vswhere.buildReport(projectPath, "Release", "Build", "/p:Platform=Win32")`，自动提取 `errors` 与 `warnings`。
4. **GCC 编译器（`process.gcc`）**：
   `process.gcc(workDir).exec(cmdArgs?,...)`
5. **PE 与 COM/OCX 静态探查（`raw.peFile` / `com.typeAttrs` / `com.tlbDoc`）**：
   - `raw.peFile.inspect(path)` 一句探查：返回 `machine`（必须为 `"x86"`）、`exports`、`dependencies`、`missingDependencies`、`debugRuntimes`（自动拦截误用 `/MDd` Debug 运行库）、`isComServer`、`comTypeLib`（无需注册直接提取内嵌 TypeLib 的 CoClass CLSID、接口 IID/DIID）以及 `notes`（含 `sys.vc14.require()` 与 `com.lite` 建议）。
   - `raw.peFile.verifyFile(path, {"fn1","fn2"}, {load=true})` 全自动验证架构、依赖、导出并真实加载一次。
   - `lb.inspectNativeBinary(path, {tlbDoc=true})` 或 `lb.saveComTypeLibDoc(libName, ocxPath)` 可直接导出 COM/OCX 类型库基线文档。
6. **免注册加载与热更新（`com.lite.appData` / `io.updateData`）**：
   - 优先使用 `com.lite.appData("aardio/std/...", $"/path/to/xxx.ocx")` 免注册加载。`io.updateData` 已内置 PE 时间戳 + 内容比对，且当旧 DLL 被进程占用或已映射入当前进程 PEB 时自动通过 `.old` 改名与 `.CRC32` 路径分流，避免“重编后仍命中旧缓存 DLL”。
7. **子进程崩溃隔离测试（`execute_code` 的 `mode="process"`）**：
   - 测试 C++ 原生 DLL、vtable 调用、OCX 宿主嵌入时，优先使用 `execute_code(code=..., mode="process")` 在独立子进程运行。子进程支持直接 `return` 返回结果、捕获 `print`/`msgbox`/运行时错误。原生崩溃会返回 `crashed=true`、数值 `exitCode`，以及含十六进制退出码的 `error`（如 `Child exited with 0xC0000005.`）。

## 其他辅助提示

- 优先使用纯 aardio 代码编写扩展库，但如有必要也可以考虑调用 .NET 程序集或原生 DLL 作为辅助。操作系统本身自带了大量可直接调用的 .NET 程序集与原生 Win32 API 可以直接使用，在 aardio 中也可以自动编写或编译 .NET 程序集 / 原生 DLL：
- 优先使用纯 aardio 代编写扩展库，但如有必要也可以考虑调用其他方法，例如调用 .NET 程序集或原生 DLL 作为辅助。操作系统本身自带了大量可直接调用的 .NET 程序集与原生 Win32 API 可以直接使用，在 aardio 中也可以自动编写或编译 .NET 程序集 / 原生 DLL 。

    * 在 aardio 中可以用 `dotNet.createCompiler("C#")` 调用 CLR 编译 .NET 程序集，生成的程序集通常体积很小，可以内存加载，仍然可以方便地发布为独立 EXE 文件。
    * 

## 智能提示

### 建议的设计策略

- 顶层只提示常用类、函数、枚举与关键对象入口。
- 对象二级提示只收录高频属性/方法/事件，例如 `Text`、`Value`、`Items`、`Columns`、`DataSource`、`Checked`、`Selected*`、`Click`、`Changed` 等。
- 复杂构造对象、数组、回调参数、数据绑定细节优先写文档示例。
- 每次大改后可用：
  ```aardio
  var docInfo = ide.doc.library("库名");
  return docInfo;
  ```
  检查库参考文档结构与提示块是否按预期解析。

### 语法

详细语法: `~/docs/library-guide/intellisense.md` 一般不必特意查阅。

智能提示基于简单的字符串属性表：每行一个 ` = ` 号分隔名值对； ` = ` 前 `.` 是命名空间或调用路径分隔符，用 `->`表示字面`.`；  ` = ` 后的提示内容用 `\n` 代替物理换行。

`object.method(.(x,y,args->->->) = 说明` 仅提示参数列表（在尾行加 `!resultObject.` 无效）；直接写 `func(x,y,__/*仅用于显示的插入提示*/) = 说明` 则参数列表直接补全到编辑器，`__`标注插入点。

`func() = !resultObject.` 表示函数调用语句 `func(...)`返回对象的智能提示重定向到 `!resultObject`，首字符`!`表示它不是静态的命名空间，尾部`.`表示重定向。`!`前面只能出现可选的`函数说明\n`（不写函数说明则无参调用无提示）。

示例：

```aardio 
/*****intellisense()
gdip.bitmap(.(path) = 加载图像
gdip.bitmap(.(100,100) = 创建指定大小空位图
gdip.bitmap() = !gdip_bitmap.
!gdip_bitmap.width = 宽度
!gdip_bitmap.height = 高度
end intellisense*****/
```

## 如何发布库的依赖文件

> 本节是可选功能，大多数 aardio 库并不需要依赖外部文件。

### 1. 库的发布触发器（可选）

aardio 在发布 EXE 文件后，会自动执行所有引用的 aardio 库目录下的 `.build/main.aardio` 文件里的代码。例如 aardio 代码中使用 `import py3` 引用了 php 库，则发布 EXE 后就会自动执行 `~\lib\py3\.build\main.aardio`，其关键代码如下：

```aardio 
import fsys;
import ide;

var publisDir = ide.getPublisDir();
if(!#publisDir)return; 
 
var publishResDir =  fsys.joinpath(publisDir,"\lib\py3\" ); 
if( ! io.exist(libPubDir) ){  
	var libPath,libDir = io.libpath("py3")
	var libResDir = io.joinpath(libDir,"\.res\");
	
	..io.createDir(publishResDir);
	..fsys.copy(libResDir,publishResDir,,"正在发布 DLL");  
}

```

这种方法通常用于发布某些不支持自内存加载的 DLL 动态链接库。

## 2. 自内存或 AppData 加载依赖文件

可参考 tcc 扩展库源代码里的写法：

```aardio 
// 内存加载 DLL
_libtcc = ..raw.loadDll($"~/lib/tcc/.dll/libtcc.dll","libtcc.dll","cdecl")

// 通过 AppData 加载资源
if(!(..io.exist(_libdir) && ..io.exist(_includedir))){
	import sevenZip.lzma.tar;
	sevenZip.lzma.tar($"~\lib\tcc\.res.tar.lzma",..io.appData("aardio/std/lib/"))
}
```

## 验证与发布工作流

```aardio
import autos.skills.aardioLibraryBuilder;
var lb = autos.skills.aardioLibraryBuilder;

// 编译库主文件 + 验证对应 docs/library 文档树
var report = lb.validateLibrary("yourPrefix.yourLibrary");
if(!report.ok) return report;

// 发布扩展库安装包（可选，一般不需要发布）：底层调用 ide.libPublish(libName)
var result = lb.publish("yourPrefix.yourLibrary");
return result;
```

建议分层验证：

1. `loadcode`：文档代码块编译。
2. `execute_code`：库源码编译检查、干净线程重新 `import`。
3. `util.testRunner`：核心函数与关键 API 构造断言。
4. 实际冒烟：UI/COM/.NET/浏览器类库要创建真实对象，必要时截图/OCR 检查。
5. `lb.validateDocTree`：检查 `.aar` 链接和文档代码块。如果文档代码块标题包含 `--no-check` 则会直接通过。

## 默认任务流程

遇到“创建/维护/升级 aardio 扩展库”任务时：

1. 明确库类型：纯 aardio、系统 API、COM、.NET、HTTP SDK、UI 控件、外部程序封装等。
2. 定位库文件：`lb.getLibPath(libName)`；新库则 `lb.createLibraryScaffold(libName)`。
3. 创建并固定文档目录：`lb.ensureDocDir(libName)`，必须在 `~\docs\library`（或`\docs\library`）。
4. 预研关键 API：查文档/源码/反射/上游示例；用最小代码验证。
5. 实现或修改库源码；智能提示只加高频、稳定、常输入项。
6. 写文档与示例；每个目录补 `.aar`。
7. 自动验证：库编译、干净导入、文档代码块、`.aar` 链接、实际冒烟。
8. 可选发布：`lb.publish(libName)`，并在交付中说明验证证据和剩余风险。除非用户明确要求，一般不必自动发布扩展库安装包（大多 aardio 库无此需求）。**不要浪费时间去解压缩库安装包进行检查（这完全是浪费 token，过度设防）**
