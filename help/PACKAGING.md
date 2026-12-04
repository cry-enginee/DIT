# DIT M5 独立多语言打包指南 (`DITPK01`)

DIT 打包器与其他单一语言工具不同，核心特点为：
1. **超精简独立宿主 `bin/runners/dit-runner-*`**：剥离全部 IDE/LSP/DAP/WS/MCP/UI 代码。
2. **多语言混合单文件**：同一可执行文件可同时内嵌 `Lua 5.5/5.4`、`aardio-jit`、`aardio`、`Teal`、`Starlark`、`JS`、`PHP` 与静态资源。
3. **零临时解压内存 VFS**：启动直读自身尾部并校验全部 CRC-32，不污染系统临时目录，所有语言内自动暴露 `bundle.{info,exists,read,list,exec}`。
4. **毫秒级跨平台交叉打包**：Windows 上可直接产出 Linux x64 / ARM64 ELF 可执行文件。

## 示例命令

```powershell
# 打包 Windows x64 JIT 单文件 EXE
.\bin\dit.exe build .\example\polyglot\main.aarjit --preload .\example\polyglot\helper.lua --asset .\example\polyglot\config.json --target win-x64-jit -o my_app.exe

# 在 Windows 上直接交叉打包 Linux x64 ELF
.\bin\dit.exe build .\example\polyglot\main.aarjit --preload .\example\polyglot\helper.lua --target linux-x64 -o my_app_linux

# 检查并校验任意已打包文件的清单元数据与 CRC-32
.\bin\dit.exe build --inspect my_app_linux
```
