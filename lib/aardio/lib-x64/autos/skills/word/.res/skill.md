# Word 文档自动化与内容读取技能包
<!-- autos.skill.namespace: autos.skills.word -->
<!-- autos.skill.description: 面向 Word/WPS 文档自动化与常用文档内容读取处理；Markdown 转 DOCX -->
<!-- autos.skill.version: 0.3.0 -->
<!-- autos.skill.minAutos: 4.13 -->

## 定位与依赖

处理 Word/WPS 文档的基础读取、媒体导出，以及有 Office/WPS 时的常见编辑、替换、另存和导出 PDF。

- **COM 高保真路线**：标准库 `com.doc`，Microsoft Word / WPS 对象模型。适合 `.doc/.docx/.docm/.rtf`、复杂格式和编辑导出。**本版 Office/WPS COM 实现及 auto/com/zip 分流策略保持不变。**
- **原生 OpenXML 路线**：统一使用 **`fsys.openXml` 0.4.0+ / `fsys.openXml.docx`**；使用原生受控编辑与结构化生成时要求当前 **0.14.0+**。支持 DOCX/DOCM/DOTX/DOTM 的基础读取、属性、可选附属文本、媒体导出、普通正文文字替换、普通矩形表格填值和结构化新建。系统 MSXML + ZIP，不启动 Office/WPS，不依赖 .NET。

技能包不再自行解压 ZIP 或用模式串解析 Word XML。仅调用 OpenXML 入口时加载读取器；COM 分支不强制加载 unzip。基础库不反向依赖技能包。

不做页面排版、完整修订/样式解释、域计算或完整 Word 对象模型。原生编辑仅覆盖明确的普通正文文字与未合并矩形表格，未知结构拒绝修改并保留源件；复杂保真编辑仍使用 COM。本次没有改动 `string.markdown.toDocx` 生成器；它仍是独立的 Markdown 转换入口。

## 路线选择

- 读取 `.doc/.rtf`、复杂/保真编辑、域/修订/排版、另存或导出 PDF：用 COM。
- 无 Office/WPS 或只需提取 DOCX 内容：新代码优先直接使用 `fsys.openXml.docx`，不要临时拼 ZIP/XML 解析代码。
- 已有 DOCX 只需受控替换普通文字或填未合并矩形表格：用 `editDocx`，不启动 Office/WPS；需另存并显式 `close`。
- 新建结构化 DOCX：用 `writeDocx` 或直接用 `fsys.openXml.docx.builder`；它不是已有文档模板导入或排版引擎。
- 维护旧代码：保留 `readWord(...,{method="zip"})` 或 `preferZip=true`。`auto` 仍默认先 COM；自动分流仍按扩展名选择降级，显式 ZIP/原生入口按实际包结构识别。
- COM 无法满足的对象模型操作：拿 `getApp/openDocument` 返回的对象继续调用 Word VBA 接口。

## 入口与返回数据

```aardio
import autos.skills.word;
var wordSkill = autos.skills.word;
```

COM 入口继续使用：`getApp`、`openDocument`、`createDocument`、`readText`、`readParagraphs`、`readTables`、`findReplace`、`saveAs`、`exportAsPdf`、`closeDocument`、`quitApp` 等。

原生入口：`writeDocx` 生成结构化文档，`editDocx` 返回受控编辑会话；会话提供 `listParagraphs`、`listTables`、`getTable`、`replaceText`、`setTableCell(s)`、`save`、`close`。

旧 OpenXML 入口全部保留为兼容转发：

| 技能入口 | 基础库入口 |
|---|---|
| `readDocumentByZip` | `docx.read` |
| `readDocxParagraphs` | `docx.readParagraphs` |
| `readDocxTables` | `docx.readTables` + 既有 `rowsToTable` |
| `extractTextFromDocx` | `docx.read`，只取文本/段落 |
| `getDocxCoreProperties` | `docx.getProperties` |
| `listDocxEntries` | `docx.listEntries` |
| `listDocxMedia` | `docx.listMedia` |
| `extractDocxMedia` | `docx.extractMedia` |
| `writeDocx` | `docx.builder.write` |
| `editDocx` | `docx.editor.open` |

保留 `path/method="zip"/info/text/paragraphs/tables/media`、条目 `path/isDir/size/formattedSize`、表格 `rows/rowCount/columnCount/source/path` 等原有字段。额外提供 `mainPart/sources/warnings/truncated` 等原生明细。

- `paragraphs` 含段落顺序、文本、来源和包内部件名；`tables[].rows` 是物理单元格二维文本数组。
- `firstRowAsHeader/asObjects` 仍由技能包原有 `rowsToTable` 生成 `table/fields`，不向基础库添加技能依赖。
- 媒体列表中的 `path` 是包内 URI；导出结果中的 `path` 是完整输出文件路径。
- 段落/表格专用读取成功时第三返回值为 `warnings`。导出成功返回文件数组，第三返回值为批次明细；失败返回 `null,err,partial`。

## 常用示例

### 一站式读取（保留原来的 COM 优先策略）

```aardio
import autos.skills.word;
var wd = autos.skills.word;

var docData,err = wd.readWord("/res/example.docx",{
    maxParagraphs = 200;
    maxTables = 20;
    maxRows = 200;
    maxColumns = 30;
});
if(!docData) return err;

// docData.text / docData.paragraphs / docData.tables
```

### 不启动 Office，直接读 DOCX

```aardio
import fsys.openXml.docx;
var data,err = fsys.openXml.docx.read("/input.docx",{
    includeHeaders = true;
    includeFooters = true;
    includeMedia = true;
    maxParagraphs = 2000;
    maxTextBytes = 1048576;
});
if(!data) return null,err;
for i,w in data.warnings print(w.message,w.partName);
return data;
```

### 沿用旧的首行字段转换

```aardio
import autos.skills.word;
var tables,err,warnings = autos.skills.word.readDocxTables("/input.docx",{
    firstRowAsHeader = true;
    includeRowNumber = true;
    maxRows = 200;
});
if(!tables) return null,err;
return tables;
```

### 原生受控编辑：替换文字与填表

```aardio
import autos.skills.word;
var wd = autos.skills.word;

var ed,err = wd.editDocx("/input.docx");
if(!ed) return null,err;

// 区分大小写的字面替换；可跨相邻普通运行，但不跨段落、TAB、软换行或域。
var count,replaceErr,detail = ed.replaceText("{{客户}}","张三",{expectedCount=1});
if(count===null){ ed.close(); return null,replaceErr; }

// 物理行列从 1 开始；null 跳过，空串清空，0/false 保留。
var written,fillErr = ed.setTableCells(1,[["张三",0],[false,""]],{row=2;column=1});
if(written===null){ ed.close(); return null,fillErr; }

var saved,saveErr = ed.save("/output/report.docx",{overwrite=true});
ed.close();
if(!saved) return null,saveErr;
return saved,{replaced=count;written=written;detail=detail};
```

编辑会话只提交 `word/document.xml`；未修改部件保留原始解压字节。含域、修订、书签/权限标记、链接边界、内容控件、嵌套表或合并表的目标按能力拒绝，不把未知内容重建掉。

### 原生结构化生成 DOCX

```aardio
import autos.skills.word;
var wd = autos.skills.word;

var document={
    blocks=[
        {style="Heading1";text="月度报告"},
        {text="正文内容。"},
        {kind="table";rows=[["项目","值"],["完成",0],["通过",false]]}
    ]
};
var path,err,report = wd.writeDocx("/output/report.docx",document,{overwrite=true;title="月度报告"});
if(!path) return null,err;
return path,report;
```

`writeDocx` 的内容模型见 `fsys.openXml.docx.builder`；它生成新文档，不把读取结果当作可保真回写模型。

### 打开文档、替换文本、导出 PDF

```aardio
import autos.skills.word;
var wd = autos.skills.word;

var doc,word,err = wd.openDocument("/res/report.docx",{
    visible = false;
    readOnly = false;
});
if(!doc) return err;

wd.findReplace(doc,"旧文本","新文本");
wd.exportAsPdf(doc,"/res/report.pdf");
wd.closeDocument(doc,false);
wd.quitApp(word);
```

### 不覆盖已有文件地导出媒体

```aardio
import fsys.openXml.docx;
var result,err,partial = fsys.openXml.docx.extractMedia("/input.docx","/media",{
    overwrite = false;
    maxMedia = 50;
});
if(!result) return null,err,partial;
return result;
```

只复制原始字节，不执行或转码。当前只列 `word/media/` 及主部件同级 `media/`，含子目录和未引用项，不保证发现任意位置的全部媒体。平铺重名预先报错；每项先校验再提交。不是整批事务，失败不回滚此前成功项。

### Markdown 转 DOCX（独立功能，仍保留）

```aardio
import string.markdown.toDocx;
var markdown = '# 报告\n\n这是正文。';
var path,err,report = string.markdown.toDocx.save("/output/report.docx",markdown,{
    overwrite = false;
    title = "原生 DOCX 导出示例";
});
if(!path) return null,err;
for i,w in report.warnings print(w.message);
return path;
```

## 选项与兼容差异

COM 的 `visible/readOnly/closeAfterRead/quitAfterRead` 保持原样；关闭文档默认不保存。传入正在使用的应用实例时请明确设置 `quitAfterRead=false`，避免退出用户的 Word/WPS。

| 行为 | 旧技能兼容入口 | `fsys.openXml.docx` 原生入口 |
|---|---|---|
| 空段落 | 默认跳过 | 默认保留 |
| 表格单元格 trim | 默认 true | 默认 false |
| `maxParagraphs/maxTables/maxRows/maxColumns/maxTextBytes/maxMedia=0` | 保留“不限制”语义 | 表示“不取” |
| 媒体覆盖 | 默认覆盖；仅 `overwrite=false` 跳过 | 默认不覆盖 |
| 表格首行字段对象 | 支持原有 `firstRowAsHeader/asObjects` | 返回二维数组，由上层转换 |

- `includeText/includeParagraphs/includeTables/includeProperties` 默认 true，`includeMedia` 默认 false；关闭段落输出不影响正文读取。
- `includeHeaders/includeFooters/includeFootnotes/includeEndnotes/includeComments` 默认 false。页眉页脚按节引用首次出现顺序去重追加；脚注/尾注/批注按部件内顺序追加，不按页面或正文锚点展开。
- `paragraphSeparator` 默认 CRLF；`cellParagraphSeparator` 默认 LF；真实行内 TAB 和换行保留。不会把制表位定义等 XML 元数据当正文。
- 内容限额用于选择输出，发生截取时返回 `warnings/truncated`；`maxTextBytes` 不截断 UTF-8 码点。不是流式读取或解析内存上限。
- 所有 OpenXML 入口还可透传包层 `maxEntries/maxPartBytes/maxReadBytes/maxXmlDepth/maxXmlNodes`，这些安全限额超限直接失败，不能用 0 禁用。
- `maxMedia` 在文档读取时限制媒体清单输出，在导出时限制成功导出个数，跳过不计数；单独 `listDocxMedia/docx.listMedia` 返回完整目录元信息。

## 正确性与范围

- 按真实关系、命名空间 URI 和本地名解析，不要求固定 `word/document.xml` 或 `w:` 前缀；不创建临时解压目录。
- 合法空文档返回空数据；损坏、错误类型、缺失主文档/body、无效已读取关系明确失败，不再悄悄返回空数组。`requireBody=false` 不再绕过这些错误。
- 基础修订仅处理插入/移入与删除/移出容器，不是完整修订视图；域只读保存的结果，不计算指令；自动编号不生成标签。
- 表格按物理单元格读取，不展开合并格。嵌套表独立列出，外层单元格也包含其文本；汇总正文不重复收录内表段落。
- 不读取文本框/图形的显示文字、公式、altChunk、完整样式继承或布局。`AlternateContent` 仅取 Fallback 并警告。警告不是完整遗漏清单。
- 页数、字数等属性是保存时的元数据，不是重新计算值。媒体清单成功不代表全部媒体 CRC 已校验。
- 不跟随外部关系，不执行宏、嵌入对象或导出的文件。原生编辑会话只提交支持的主部件修改；复杂编辑、保真排版和对象模型操作继续走 COM。

## 默认工作流

1. 判断是读取、编辑、导出媒体还是排版预览。
2. 基础读取直接用 `fsys.openXml.docx`；维护旧代码时保留技能兼容入口。
3. 普通正文替换/矩形表格填值用 `editDocx`，结构化新建用 `writeDocx`；复杂编辑、保真导出使用既有 COM。
4. 检查 `err`、`warnings` 和 `truncated`，不要把截取或省略的内容当全文。
5. 使用输出限额控制结果规模，并保留通用包/XML 安全限额。
6. 对 COM 对象的更多操作继续使用 Word VBA 对象模型，不改造基础包层为完整 Office 引擎。