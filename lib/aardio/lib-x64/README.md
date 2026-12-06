# lib-x64（**由 lib/ 生成的 x64 库树**）

> **本目录不是手改目录** —— 任何修正都要落进生成器的输入（规则表 / payload / dll 包），再重新生成。
> 生成器：dist/src/gen-x64.aardio（**aardio 源码, 由 x86 运行时执行**）：
> aardio-x86.exe run src/gen-x64.aardio
> （AARDIO_LIB_SRC = 官方 lib 树，AARDIO_LIB_X64 = 本目录）。

## 1. 口径

- **x86 只读 lib/；x64 只读 lib-x64/；两架构互不回落**（内核 import.c 的架构分派）。
- lib/ 是**官方发行版 lib 的逐字节副本**：**不得修改其中任何文件**（**含 builtin/**）。
- **不通过 C 实现 builtin 库 / lib 库的任何功能**：这些功能一律由官方源码提供，C 只做内核。

## 2. 生成模型（三段，全部在 dist/src/gen-x64.aardio 里）

| 段 | 语义 |
|---|---|
| ① **逐字节复制** | 官方 lib 原样复制到本目录 |
| ② **锚点式替换** | 「官方原文锚点 → 替换文本」（规则表 src/rules.txt）；锚点必须**逐字命中官方 lib**，官方自己已改好的条目**跳过并打印** |
| ③ **x64 专属 DLL** | 解压 dll-package.zip 叠加（多个包用分号分隔；**没有就跳过**） |

两个例外（大块替换文本放独立 payload 文件）：dist/src/payload/
- sys-cpu-x64.txt：官方那两段是**内嵌 x86 机器码**，x64 必须换。
- inet-downBox-headless.txt：官方版是 Win32 模态下载框，无头宿主用不了。

## 3. 规则

- **官方 lib 原文只读**；lib/ 里任何文件都不许改（改了就失去官方判据）。
- 覆盖率不为绿而改：**缺陷应在引擎（runtime/x64rt/）修**，不得用规则表掩盖。
- 每个规则项都必须在官方 lib 里有出处（锚点即出处）；新增项走评审。
- 生成后校验：sys/cpu.aardio 必须含 ..raw.sizeof('pointer')==8（W4-210 的 x64 架构判据），
  且 zlib/.res/x64/zlibwapi.dll 的 PE machine = 0x8664。
