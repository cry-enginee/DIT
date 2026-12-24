# DIT CLI 与协议服务参考

内置 7 套语言插件：`aardio`（`.aardio`/`.aau`，默认 JIT，支持 `--dialect aau|dit`）、`lua`（Lua 5.5 默认）、`lua54`（Lua 5.4 兼容）、`teal`（`.tl`/`.d.tl`）、`starlark`（`.star`/`.bzl`）、`js`（`.js`/`.mjs`）、`php`（`.php`/`.phtml`）。

| 命令 | 说明 |
|---|---|
| `dit run <file\|-> [--lang ...] [--dialect aau\|dit] [--project id]` | 执行任意已注册语言脚本（按扩展名自动识别，支持 `--lang` 与 `--dialect` 覆盖） |
| `dit eval "<code>"` / `dit -e "<code>"` | 单行求值（支持 `--lang` / `--project` / `--max-steps`） |
| `dit repl [--lang ...]` | 交互式多语言持久会话 REPL（`.lang` 切换语言共享 `shared`） |
| `dit debug <file> [-b [file:]<line>]` | 交互式源码调试器（断点、单步、跨语言 Python 风格调用栈） |
| `dit check <file\|-> [--lang ...] [--json]` | 零执行真实编译器静态诊断与符号抽取 |
| `dit dsg <parse\|set-prop\|set-form-prop\|add\|remove>` | 外科式 `/*DSG{{*/` 窗体解析与逐字节保真补丁 |
| `dit doc <list\|search\|read>` | 查询 `help/aardio-ai-docs/` L1 权威文档 |
| `dit init [dir] [--name ...] [--lang ...]` | 初始化 `dit.toml` 多语言工程 |
| `dit ui-shot <form.aardio> [-o out.png]` | 离屏渲染真 Win32 窗体预览并导出 PNG |
| `dit profile <script> [--lang ...]` | Tier B x64 JIT OSR 编译统计、执行耗时与 GC 剖析 |
| `dit build <entry> [options]` | 打包 `DITPK01` 跨语言零解压独立可执行文件（支持 `--inspect` 校验） |
| `dit lsp` / `dit dap` / `dit mcp` / `dit rpc` | 标准协议服务（LSP 3.17 / DAP / MCP v2 / JSON-RPC 2.0 stdio） |
| `dit serve --port 9123 --token <tok>` | 启动纯 API 本地 WebSocket + HTTP 网关 |
| `dit studio [--port N] [--workspace DIR]` | 启动 DIT Studio Web IDE 服务（自动定位 `studio/web` / `ide/web`） |
| `dit info` / `dit help` | 查看运行时平台、JIT、已注册语言与 OS 模块状态 |
