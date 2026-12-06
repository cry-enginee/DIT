# PDF 文档处理技能包
<!-- autos.skill.namespace: autos.skills.pdf -->
<!-- autos.skill.description: 面向 PDF 文档读取、文本/元信息/书签抽取、页面渲染、拆分合并、简单编辑，以及 HTML/Markdown 转 PDF 的任务 -->
<!-- autos.skill.version: 0.1.0 -->
<!-- autos.skill.minAutos: 4.13 -->

## 定位与边界

本技能包用于处理常见 PDF 任务：读取文本、页面尺寸、元信息、书签；搜索文本与文本区域；页面渲染为图片；拆分、抽取、合并；简单插入文本/图片；把 HTML、URL 或 Markdown 输出为 PDF。

两条首选路线：

1. **PDF 本体处理：`fsys.pdfium`**。底层是 Google PDFium 的 aardio 封装，适合读取、渲染、搜索、拆分合并、简单编辑 PDF。
2. **HTML/Markdown 转 PDF：`web.view` + CDP `Page.printToPDF`**。底层是 WebView2/Chromium 打印引擎，适合把网页、HTML 模板、Markdown 报告导出为 PDF。

边界：

- 扫描版/图片版 PDF 通常没有可提取文本，应先渲染页面为图片，再使用 OCR（如 `dotNet.ocr` 或视觉工具）。
- `fsys.pdfium` 只做 PDF 级基础编辑，不是完整排版/重排版引擎；复杂排版请先用 Word/HTML 生成后导出 PDF。
- 不做完整 PDF 表格语义识别；可先抽文本/文本坐标，复杂表格需要按业务规则或 OCR/视觉模型处理。
- PDFium 本身不是线程安全的。本技能包封装函数内部对 PDFium 操作加了同名 `thread.lock`；若直接拿 `fsys.pdfium` 对象跨任务并发操作，也要自己避免并发。

## fsys.pdfium 版本

本技能包最低支持的 fsys.pdfium 版本为 2026.6.4.1 。通常不必要先浪费时间检查 fsys.pdfium 版本号（正常情况下会随 aardio 自动更新），仅在 fsys.pdfium 不能正常工作时可使用 aardio 代码 `ide.getExtLibs()["fsys.pdfium"][["version"]]`获取版本。 

## 入口与返回类型

```aardio
import autos.skills.pdf;
var pdf = autos.skills.pdf;
```

关键函数与技术来源：

- `pdf.openPdf(pathOrData,password)`：直接返回 `fsys.pdfium` 对象，可继续调用 PDFium 封装的原生方法。
- `pdf.readPdf(path, options)` / `readDocument/readPDF/read`：一站式读取，返回普通表对象 `{info, meta, pages, text, bookmarks, warnings}`。
- `pdf.extractText(path, options)` / `extractPageText(path,page,options)`：提取文本。
- `pdf.getDocumentInfo(path, options)` / `getPageSizes` / `extractBookmarks`：元信息、页面尺寸、书签。
- `pdf.searchText(path, text, options)` / `getTextRects(path,page,options)`：文本搜索与文本坐标。
- `pdf.exportPageImage` / `exportPagesAsImages`：渲染 PDF 页面到 PNG/JPG 等图像文件。
- `pdf.mergePdfs` / `splitPdf` / `extractPages`：合并、拆分、抽页。
- `pdf.stampText` / `stampImage`：简单插入文本/图片。
- `pdf.htmlToPdf`：HTML 内容、HTML 文件、URL 转 PDF，底层 `web.view` + `Page.printToPDF`。
- `pdf.markdownToPdf` / `markdownToHtml`：Markdown 转 HTML/PDF，底层 `string.markdown` + `htmlToPdf`。

`fsys.pdfium` 返回对象可继续使用这些原生封装方法：`extractText`、`extractAllText`、`eachPageText`、`getMeta`、`extractBookmarks`、`asBitmap`、`exportPage`、`importPages`、`insertText`、`insertBitmap`、`save` 等。

## 常用最小示例

### 快速读懂 PDF

```aardio
import autos.skills.pdf;
var pdf = autos.skills.pdf;

var data,err = pdf.readPdf("/res/report.pdf",{
    maxPages = 20;
    maxTextBytes = 200000;
    includeBookmarks = true;
    trim = true;
});
if(!data) return err;

// data.text      合并后的文本
// data.pages     [{pageNum,width,height,text}, ...]
// data.info      {pageCount, meta, pageSizes, ...}
// data.bookmarks 书签树数组
```

### 只提取文本

```aardio
var text,err = pdf.extractText("/res/report.pdf",{
    startPage = 1;
    endPage = 5;
    separator = '\r\n---- page ----\r\n';
    trim = true;
});
```

### 搜索文本与取文本坐标

```aardio
var hits,err = pdf.searchText("/res/report.pdf","关键字",{
    maxResults = 100;
});

var rects,err = pdf.getTextRects("/res/report.pdf",1,{
    maxRects = 500;
    trim = true;
});
// rects: [{pageNum,left,top,right,bottom,text}, ...]
```

### 导出页面为图片

```aardio
var img,err = pdf.exportPageImage("/res/report.pdf",1,"/out/page1.png",{
    dpi = 144;
    bgcolor = 0xFFFFFFFF;
});

var files,err = pdf.exportPagesAsImages("/res/report.pdf","/out/pages",{
    startPage = 1;
    endPage = 10;
    imageFormat = "png";
    dpi = 144;
});
```

### 拆分、抽页、合并

```aardio
// 抽取 1、3、5-7 页
var out,err = pdf.extractPages("/res/report.pdf","/out/part.pdf","1,3,5-7");

// 拆分为单页 PDF
var parts,err = pdf.splitPdf("/res/report.pdf","/out/split");

// 合并；每项也可指定 pages/range/password
var merged,info = pdf.mergePdfs([
    "/res/a.pdf",
    { path="/res/b.pdf"; pages="2-4" }
],"/out/merged.pdf");
```

### 简单加文字或图片

```aardio
// 英文可直接用 Helvetica；中文建议指定可嵌入的中文 TTF 字体文件。
var out,err = pdf.stampText("/res/in.pdf","/out/stamped.pdf","CONFIDENTIAL",{
    x = 36; y = 36;
    fontSize = 18;
    color = 0x80FF0000;
    startPage = 1;
    endPage = 3;
    // fontPath = "C:\Windows\Fonts\msyh.ttc"; // 中文字体示例
});

var out2,err = pdf.stampImage("/res/in.pdf","/out/image-stamp.pdf","/res/logo.png",{
    x = 36; y = 36;
    width = 120;
    height = 60;
});
```

### HTML / URL 转 PDF

```aardio
var out,infoOrErr = pdf.htmlToPdf("<html><body><h1>Hello</h1></body></html>","/out/html.pdf",{
    printBackground = true;
    preferCSSPageSize = true;
    timeout = 30000;
    // paperWidth = 8.27; paperHeight = 11.69; // 英寸，A4 近似值
    // marginTop = 0.4; marginBottom = 0.4; marginLeft = 0.4; marginRight = 0.4;
});

// 也可传 URL 或 HTML 文件路径：
// pdf.htmlToPdf("https://example.com","/out/page.pdf")
// pdf.htmlToPdf("/res/report.html","/out/page.pdf")
```

### Markdown 转 PDF

```aardio
var out,err = pdf.markdownToPdf("# 报告\n\n正文内容", "/out/report.pdf",{
    title = "报告";
    printBackground = true;
});

// 自定义 CSS
var out2,err = pdf.markdownToPdf("/res/report.md", "/out/report2.pdf",{
    css = "body{font-family:Microsoft YaHei;padding:40px;}";
});
```

## 重要选项

通用 PDF 读取：

- `password`：打开加密 PDF 的密码。
- `startPage/endPage/page/pageNum/maxPages`：页码范围，页码自 1 开始。
- `includeText/includePages/includePageSizes/includeMeta/includeBookmarks`。
- `maxTextBytes/maxPageTextBytes/maxBookmarkDepth`。
- `trim`、`normalizeLineBreaks`、`crlf`、`separator`。

渲染与导图：

- `dpi`：如 72、144、200；也可用小于 10 的 `scale` 表示缩放倍数。
- `bgcolor`：GDI+ ARGB，默认 `0xFFFFFFFF`。
- `imageFormat/ext`、`prefix`、`digits`。

HTML/Markdown 转 PDF（对应 CDP `Page.printToPDF` 常用参数）：

- `printBackground`：默认 true。
- `landscape`、`scale`、`paperWidth`、`paperHeight`、`marginTop`、`marginBottom`、`marginLeft`、`marginRight`。
- `pageRanges`、`preferCSSPageSize`、`displayHeaderFooter`、`headerTemplate`、`footerTemplate`。
- `timeout`、`delay`、`waitComplete`。

## 已验证坑点

- `fsys.pdfium` 线程不安全；本技能包封装函数内部会用 `thread.lock("$autos.skills.pdf.pdfium", ...)` 串行化 PDFium 操作。直接使用 `fsys.pdfium` 时也要避免并发。
- `fsys.pdfium(path)` 打开 URL 依赖提前导入 `inet.http`；本技能包主库已导入 `inet.http`。
- PDFium 页码以 1 开始；PDFium 底层/某些 API 可能使用 0 基索引，本技能包对外统一使用 1 基页码。
- `fsys.pdfium.insertText` 的坐标是相对页面左上角；内部已处理 PDF 底层左下角坐标系。
- 中文文字插入建议用 `loadFont`/`fontPath` 指定 TTF/TTC 中文字体；标准字体如 Helvetica 适合英文。
- 并非所有 PDF 都有文本层。`extractText` 为空不一定是失败，可能是扫描件。
- `htmlToPdf` 必须导入 `win.ui` 后创建 `web.view`；本技能包函数内部已处理。大 HTML 建议让函数写临时 HTML 文件后打开，避免 WebView2 内存加载过大卡顿。
- `Page.printToPDF` 返回 Base64，必须用 `crypt.decodeBin` 解码后保存；本技能包内部已处理。

## 默认工作流

1. 读 PDF：先 `readPdf`，限制 `maxPages/maxTextBytes`，需要目录时加 `includeBookmarks=true`。
2. 扫描件：先 `exportPagesAsImages`，再 OCR。
3. 抽页/合并/拆分：使用 `extractPages/mergePdfs/splitPdf`，页码范围可写 `"1,3,5-7"`。
4. 生成 PDF：内容来自 HTML/Markdown 时优先 `htmlToPdf/markdownToPdf`，复杂 Office 文档则优先用 Word/Excel/PPT 技能包导出 PDF。
5. 简单水印/盖章：`stampText/stampImage`；复杂版式不要强改 PDF，改源文档或 HTML 再导出。
