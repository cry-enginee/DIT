# 创建与维护 aardio 工程
<!-- autos.skill.namespace: autos.skills.aardioProjectBuilder -->
<!-- autos.skill.description: 用于创建、检查、维护 aardio 工程（*.aproj、main.aardio、lib/res 等） -->
<!-- autos.skill.version: 0.1.0 -->
<!-- autos.skill.minAutos: 4.13 -->

## 技能定位

本技能包用于创建与维护 aardio 工程，目标是把 `ide`、`ide.project`、`web.msxml`、`fsys` 等标准库的常用工程自动化入口封装成少量可直接调用的 helper，并把工程结构、路径规则与常见坑集中说明。

适用场景：

- 新建空白窗口、控制台、网站、FastCGI、WebView React/Vue、服务、ActiveX、py3/process.python、Java、Native Messaging 等工程。
- 读取或修改 `*.aproj` 根节点属性，例如工程名、输出文件名、版本号。
- 在工程内创建 `res`、`lib`、`test` 等目录，写入 `main.aardio` 或用户库文件。
- 打开、编译、运行、发布当前 IDE 工程或获取 IDE 工程状态快照。

不替代：复杂 UI 设计、发布器插件、安装包生成、具体业务代码编写。遇到工程模板内部细节变化时，仍可查 `ide.project` 源码与模板目录。

## 首选路线

1. **新建工程优先调用 `ide.project.create*`**，不要手工拼一个不完整的 `default.aproj`。
2. **维护工程优先使用技能包提供的接口**,仅在确有必要时读取工程文件（`*.aproj`）格式规范 `~/docs/specs/aproj.md`。`*.aproj` 本质是一个 XML 文件，本技能包用 `web.msxml` 解析/保存 XML。
3. **工程内文件统一基于工程目录拼相对路径**，不要依赖当前工作目录；工程根目录通常只放 `main.aardio` 与 `default.aproj`，用户库放 `/lib/`，资源放 `/res/`。
4. **写入 aardio 代码时默认做编译检查**。`writeMain` 默认检查并拒绝覆盖既有文件；`createFile` 可用 `options.compile=true` 对 `.aardio` 文件执行 `loadcode`。
5. **调用 IDE 操作要意识到异步性**：`ide.openProject/openDocument` 打开工程通常是异步命令；本技能包 `openProject()` 底层走 `ide.project.open()` 并短暂延时，但复杂自动化仍应等待状态变化或后续验证。

## 代码入口

```aardio
import autos.skills.aardioProjectBuilder;

// 短别名，后续示例都用 pb。
var pb = autos.skills.aardioProjectBuilder;
```

技术来源与返回值：

- `pb.createProject()` 底层调用 `ide.project.createWinform/createConsole/...`，成功返回普通表对象 `{projectFile; dir; name; output; mainFile; attributes; projectType}`，失败返回 `null,err`。
- `pb.getProjectInfo()/setProjectAttributes()` 底层使用 `web.msxml` 读写 `*.aproj` XML，返回普通表对象；`getAprojAttributes()` 额外返回 `xmlDoc,root` 以便继续使用 MSXML COM 对象。
- `pb.openProject()/compileCurrent()/runCurrent()/publishCurrent()` 底层调用 `ide` / `ide.project`。`ide` 操作可能需要 aardio IDE 正在运行，并可能转发到 IDE 进程执行。
- `pb.ensureProjectDirs()/createFile()/readMain()/writeMain()` 底层使用 `fsys`、`io`、`string` 操作工程文件。

## 支持的工程类型

`pb.createProject(projectType, projectDir, projectName, options)` 支持这些规范类型：

- `winform`：空白窗口工程，调用 `ide.project.createWinform`
- `console`：控制台工程，调用 `ide.project.createConsole`
- `website`：网站工程，调用 `ide.project.createWebsite`
- `fastcgi`：FastCGI.EXE 工程
- `service`：NT 服务工程
- `sfx`：7zip 自解压工程
- `webviewreact`：React + WebView2 工程
- `webviewvue`：Vue + WebView2 工程
- `py3`、`processpython`、`java`、`nativemessaging`、`activex`

常用别名已内置：`window/gui/win/win.form -> winform`，`cmd/cli -> console`，`web/site/http -> website`，`react -> webviewreact`，`vue -> webviewvue`，`python -> processpython` 等。可调用：

```aardio
var arr = pb.supportedProjectTypes();
var methodName,normalizedType = pb.getCreateMethod("window");
```

## 最小示例：创建并验证工程

```aardio
import autos.skills.aardioProjectBuilder;
var pb = autos.skills.aardioProjectBuilder;

// projectDir 是“存放工程的父目录”，实际工程目录为 projectDir + projectName。
var info,err = pb.createProject("console","C:\Users\Public\Documents","DemoConsole",{
    chkArgv = false; // 是否生成启动参数示例
    chkRunAs = false; // 是否在 main.aardio 顶部加入 //RUNAS//
    open = false; // true 则创建后在 IDE 中打开
});
if(!info) return err;

var report = pb.validateProject(info.projectFile);
if(!report.ok) return report;

return info;
```

ActiveX 工程额外可指定 `progId`：

```aardio
var info,err = pb.createProject("activex","/","DemoActiveX",{
    progId = "MyLib.MyControl";
});
```

## 维护 `*.aproj` 属性

```aardio
import autos.skills.aardioProjectBuilder;
var pb = autos.skills.aardioProjectBuilder;

var info,err = pb.getProjectInfo("/path/to/default.aproj" /* 也可传工程目录 */);
if(!info) return err;

// 修改输出文件名。
var updated,err = pb.setProjectOutput(info.projectFile,"Demo.exe");
if(!updated) return err;

// 修改版本号。
updated,err = pb.setProjectVersion(info.projectFile,"1.0.0.0");
if(!updated) return err;

// 批量修改根节点属性；值为 null 会删除属性。
updated,err = pb.setProjectAttributes(info.projectFile,{
    ProductName = "Demo";
    FileDescription = "Demo application";
    SomeUnusedAttr = null;
});
```

`getAprojAttributes(path)` 返回 `attrs,projectFile,xmlDoc,root`，当 helper 不够用时可以继续直接操作 MSXML：

```aardio
var attrs,projectFile,xmlDoc,root = pb.getAprojAttributes("/path/to/project");
root.setAttribute("LegalCopyright","Copyright (C) 2026");
xmlDoc.save(projectFile);
```

## 工程内目录与文件

```aardio
import autos.skills.aardioProjectBuilder;
var pb = autos.skills.aardioProjectBuilder;

// 创建默认目录 res/lib/test，或传入自定义相对目录数组。
pb.ensureProjectDirs("/path/to/project",["res","lib/app","test"]);

// 在工程内创建用户库文件。
var code = 'namespace app.helper;\r\nvalue = 123;';
var path,err = pb.createFile("/path/to/project","lib/app/helper.aardio",code,{
    overwrite = false;
    compile = true;
});
if(!path) return err;

// 读取 main.aardio。
var mainCode,mainPath = pb.readMain("/path/to/project");

// 写 main.aardio：默认编译检查且不覆盖既有文件。
var newMainPath,err = pb.writeMain("/path/to/project",mainCode,{
    overwrite = true;
    compile = true;
});
```

注意 aardio 字符串字面值：生成真实 CRLF 要用单引号字符串里的 `'\r\n'` 或对最终内容调用 `string.crlf(code)`；双引号字符串里的 `"\r\n"` 是字面反斜杠 r/n。

> 可选在工程的 `docs/` 子目录下添加 `*.md` 文档，可选在工程的 `docs/library/` 子目录下添加用户库文档（`*.md` 格式）。aardio 文档浏览器的`工程/文档`与 `工程/库参考`将动态关联当前打开工程的`docs/` 子目录与用户库参考（提取自库智能提示段）

## 当前 IDE 工程操作

```aardio
import autos.skills.aardioProjectBuilder;
var pb = autos.skills.aardioProjectBuilder;

var snapshot = pb.getIdeSnapshot();
var info,err = pb.getCurrentProjectInfo();

// 读取 / 修改当前打开工程属性。
var publishDir = pb.getCurrentProjectProperty("publishDir");
pb.setCurrentProjectProperty("publishDir","/dist");

// 编译、运行、发布当前视图/工程。
pb.compileCurrent();
pb.runCurrent();
pb.publishCurrent();

// 打开工程。
pb.openProject("/path/to/default.aproj");
```

## 自定义构建（可选）

aardio 工程目录下的 `/.build/` 目录下的文件作用：

- `/.build/<project-file-name>.init.aardio` 发布工程前执行
- `/.build/<project-file-name>.main.aardio` 发布工程后执行
- `/.build/<project-file-name>.Manifest.xml` EXE 的 Manifest

> 如果不存在这些文件，首次发布时将会自动创建。

对于默认的工程文件名 `default.aproj` 来说 `<project-file-name>` 就是 `default`。
被自动执行的 `*.init.aardio` 或 `*.main.aardio` 始终将工程目录作为基准目录。

## 常见坑与排查

- `ide.project.create*` 的 `projectDir` 是父目录，函数会创建 `projectDir/projectName`；目标目录已存在会失败。
- 工程名必须是合法文件夹名；`ide.project` 会用 `fsys.path.validName()` 校验。
- `ide` 库用于 IDE 扩展与自动化：如果 `import ide` 是程序第一个 import，插件会在 IDE 进程内线程模式运行；通常更建议独立进程模式。本技能包主库先导入其他库再导入 `ide`。
- `ide.openProject/openDocument` 打开工程异步返回；打开后再读 `ide.getProjectPath()` 可能需要等待。
- 工程根目录不要塞多个入口文件；常规入口是 `/main.aardio`，库代码应放 `/lib/`。
- 写 `*.aardio` 文件前优先 `loadcode` 编译；写 UI 工程时窗体设计器区域 `/*DSG{{*/ ... /*}}*/` 尽量保持完整。
- 修改 `.aardio` 库文件后，用 `execute_code` 在新的干净线程中验证，忽复用相同线程以避免旧库缓存影响结论。

## 默认工作流

1. 判断任务是“新建工程”“维护已有工程”还是“当前 IDE 工程操作”。
2. 新建工程：调用 `pb.createProject()`，记录返回的 `info.projectFile/info.dir/mainFile`。
3. 维护工程：先 `pb.getProjectInfo()`，再修改属性、目录、文件。
4. 关键修改后运行 `pb.validateProject()`；写入 `.aardio` 文件时启用编译检查。
5. 需要用户查看或继续手工编辑时调用 `pb.openProject()` 或 IDE 工具打开文件。
6. 需要发布时先保存/编译，再调用 `pb.publishCurrent()` 或让用户在 IDE 中确认发布设置。