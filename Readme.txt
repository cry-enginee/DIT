================================================================================
  DIT v2.0 - 多语言、跨平台高性能脚本运行时与 AI 原生 IDE（发行版）
================================================================================

DIT 是一套面向多语言协作与轻量部署的跨平台脚本运行时与开发工具集。单个可执行
程序内置 6 大语言族 / 8 套语言环境：
  aardio / aardio-jit / Lua 5.5 / Lua 5.4 / Teal / Starlark / JavaScript / PHP 8

支持 Windows（x64 / x86）、Linux（x64 / ARM64 无头服务端）与 macOS（ARM64 / x64），
开箱即带统一多语言标准扩展库、原生异步并发与加密/压缩能力、单文件零解压打包，
以及独立可运行的 DIT Studio 图形化工作台。

配套文档与函数参考：
  -> DIT-Guide.pdf                  概念与使用手册（图文 PDF）
  -> help\FUNCTION-REFERENCE.md     内核函数与标准扩展库用法速查总表
  -> help\aardio-ai-docs\README.md  渐进式语言与函数参考文档

--------------------------------------------------------------------------------
一、性能特点与实测基准
--------------------------------------------------------------------------------

DIT 的核心性能优势体现在四个方面：
  1. 原生 x64 循环即时编译（JIT）：数值计算、数组/表高频访问与分支循环自动加速
     9x ~ 13x，并支持安全回退机制，兼顾速度与兼容性。
  2. 跨语言零拷贝互调：同一虚拟机内不同语言直接共享对象、表与函数，无需 JSON
     序列化或进程间通信，跨语言函数调用仅约 35 纳秒，5 万元素大表共享耗时 0 ms。
  3. 轻量内存与高复用：单进程可同时承载多个独立或共享虚拟机，按需懒加载语言环境，
     常驻内存仅十余 MB，单进程批量任务复用率接近 90%。
  4. 零外部依赖原生加速：内置跨平台异步网络/并发、主流密码算法与压缩加速能力，
     无需额外安装第三方 DLL 或运行时组件。

1. 一键复现本发行包性能基准
--------------------------------------------------------------------------------
在发行包根目录运行以下命令即可直接复现（Windows 用 bin\dit.exe，Linux 用
bin/dit-linux-x64-headless-jit）：

  # (1) 8 语言同 VM 算术热循环同台对比（N = 1,000,000，结果 = 500000500000）
  .\bin\dit.exe run .\example\dit\01_polyglot_compute_bench.aardio

  # (2) Lua 5.5 综合 6 项基准（整数循环 / 浮点 pi / 分支 / 数组 / 表访问 / 质数筛）
  .\bin\dit.exe run .\example\dit\02_lua55_jit_bench.lua

  # (3) aardio-jit 循环 JIT 实时性能剖析（输出 JSON 指标）
  .\bin\dit.exe profile .\example\aardio-jit\01_jit_hot_loop.aarjit

  # (4) 跨语言零拷贝互调与 5 万元素大表共享基准（200,000 次跨语言调用）
  .\bin\dit.exe run .\example\dit\04_cross_lang_zero_copy_bench.aardio

  # (5) 多核并发 Workers + 无锁原子计数基准
  .\bin\dit.exe run .\example\dit\05_multicore_workers_bench.lua

2. 本发行包实测成绩参考（Windows x64 JIT 版）
--------------------------------------------------------------------------------
[A] 8 语言同 VM 算术循环（N = 1,000,000）：
  - Lua 5.5 / Lua 5.4 / Teal / aardio-jit / aardio :   1 ms（触发原生 x64 JIT）
  - PHP 8                                          :  87 ms
  - Starlark                                       :  98 ms
  - JavaScript                                     : 165 ms

[B] 跨语言零拷贝互调（N = 200,000 次跨语言函数调用）：
  - aardio -> Lua 5.5      :  7 ms（ 35.0 ns / 次）
  - aardio -> aardio-jit   :  8 ms（ 40.0 ns / 次）
  - aardio -> JavaScript   : 36 ms（180.0 ns / 次）
  - 50,000 元素表 -> Lua   :  0 ms（共享内存直读，零拷贝）

[C] `dit profile` 实时剖析（500 万次循环，aardio-jit）：
  总耗时 4.78 ms | JIT 编译成功 1 处 | 回退 0 次 | 活跃堆内存约 306 KB

[D] 纯 Lua 9 项综合基准同台对比（同机 x64）：
  测试项              DIT（解释器）   DIT（JIT）   官方 Lua 5.5.0   LuaJIT(-joff)
  ------------------------------------------------------------------------------
  整数循环 (10M)         84.45 ms      6.91 ms         49.00 ms        43.00 ms
  浮点 pi (5M)          122.47 ms     31.57 ms         99.00 ms        57.00 ms
  稠密数组读写 (2M)      55.16 ms      3.40 ms         28.00 ms        24.00 ms
  表字段访问 (2M)        90.65 ms     16.03 ms         70.00 ms        51.00 ms
  表分配与回收 (200K)    46.09 ms     50.51 ms         57.00 ms        27.00 ms
  9 项完整总耗时        642.57 ms    305.30 ms        500.00 ms       334.00 ms
  说明：开启 JIT 后总耗时快于官方 Lua 5.5.0 约 1.64x，并优于 LuaJIT 关闭 JIT 模式。

[E] aardio 三大经典负载对照（5 轮取最快）：
  负载                           官方 aardio   DIT x64（普通）   DIT x64（JIT）
  ------------------------------------------------------------------------------
  算术 300 万循环                      62 ms            43 ms            33 ms
  表 20 万读写 + 10 万哈希写          141 ms            81 ms            53 ms
  字符串 2000 拼接 + 10 万格式化       46 ms            22 ms            13 ms


--------------------------------------------------------------------------------
二、CLI 调试方法（`dit debug` / `dit check` / `dit profile` / `dit dap`）
--------------------------------------------------------------------------------

DIT 的调试能力采用“零热路径损耗”设计：正常运行时保持全速执行，仅在开启断点、
单步或调试协议时进入调试模式，支持精确源码行断点、单步步入跨语言函数、局部/全
局变量查看与清晰的 Python 风格跨语言调用栈。

1. 启动交互式 CLI 调试
--------------------------------------------------------------------------------
基本语法：
  .\bin\dit.exe debug <脚本路径> [-b [文件:]<行号>] [--lang <语言>] [--project <ID>] [--max-steps <N>]

常用示例：
  # 在第 5 行设置断点并开始调试（支持重复使用 -b 设置多个断点）
  .\bin\dit.exe debug .\example\lua\01_lua55_aio_sync.lua -b 5

  # 跨文件、跨语言断点调试
  .\bin\dit.exe debug app.aardio -b helper.lua:12 -b app.aardio:25

  # 指定语言并限制最大执行步数（防止死循环）
  .\bin\dit.exe debug script.txt --lang lua --max-steps 1000000 -b 1

2. `(dit-dbg)` 交互命令速查
--------------------------------------------------------------------------------
命中断点后进入 `(dit-dbg)` 提示符（直接回车重复上一次步进命令）：

  命令               简写    说明
  ------------------------------------------------------------------------------
  next               n       单步跳过（Step Over，不进入子函数）
  step               s       单步步入（Step Into，支持跨语言进入子函数）
  out / finish       o       单步跳出当前函数（Step Out）
  si                 si      单步执行一条虚拟机指令
  continue           c       继续运行至下一个断点或结束
  break [file:]<ln>  b       动态新增断点（省略文件名时默认当前文件）
  delete <id>        d       按编号删除断点
  breakpoints        bl      查看全部断点状态与命中次数
  where              bt      打印 Python 风格跨语言调用栈（自动折叠尾调用）
  list               l       查看当前暂停行前后各 3 行源码上下文
  locals             -       列出当前栈帧的全部活跃局部变量
  print <name>       p       查看指定局部变量或全局变量的值
  help / quit        h / q   查看帮助 / 中止程序并退出

3. 真实调试会话示例
--------------------------------------------------------------------------------
  > .\bin\dit.exe debug .\example\lua\01_lua55_aio_sync.lua -b 5
  AIO backend:    iocp
  [bp #1] .\example\lua\01_lua55_aio_sync.lua:5 in <main> [lua]
  => 5 | ctr:set(0)
  (dit-dbg) l
        2 | -- Lua 5.5 + Proactor Async IO + Cross-Thread Sync Demo
        3 | print('AIO backend:', aio.backend())
        4 | local ctr = sync.atomic('dist_demo_ctr', 0)
  =>    5 | ctr:set(0)
        6 | aio.workers(4, 'lua', [[
  (dit-dbg) locals
    ctr = <table:0000022D2E938960>
  (dit-dbg) n
  [step] .\example\lua\01_lua55_aio_sync.lua:6 in <main> [lua]
  => 6 | aio.workers(4, 'lua', [[
  (dit-dbg) bt
  Traceback (most recent call last):
    File ".\example\lua\01_lua55_aio_sync.lua", line 6, in <main> [lua]
      aio.workers(4, 'lua', [[
  (dit-dbg) c
  LUA_SYNC_OK     4000

4. 其他常用诊断与图形化调试命令
--------------------------------------------------------------------------------
  # 零执行静态语法检查与符号提取（支持 --json 输出）
  .\bin\dit.exe check .\example\lua\01_lua55_aio_sync.lua --json

  # 性能与内存剖析（耗时、JIT 编译数、回退数、GC 内存）
  .\bin\dit.exe profile .\example\aardio-jit\01_jit_hot_loop.aarjit

  # 启动标准 DAP 调试服务（供 VS Code / DIT Studio 图形化断点调试）
  .\bin\dit.exe dap


--------------------------------------------------------------------------------
三、VM 切换概念（语言环境切换 vs 共享/独享虚拟机）
--------------------------------------------------------------------------------

在 DIT 中，“切换”包含两个清晰层次：

                  +-----------------------------------------------+
                  |           单个 OS 进程 (dit / dit serve)       |
                  +---------------------+-------------------------+
                                        |
         +------------------------------+------------------------------+
         | 共享命名 VM (projectId="biz") |   独享隔离 VM (projectId="")  |
         | 多会话复用 · 缓存热启动       |   完全沙箱 · 关闭即销毁       |
         +------------------------------+------------------------------+
         |  shared (跨语言零拷贝共享区)   |  shared (完全私有，互不可见)  |
         |  +-------+ +--------+ +----+ |  +-------+                   |
         |  |  Lua  | | aardio | | JS | |  |  Lua  |  零全局污染       |
         |  | 全局区 | | 全局区  | |全局| |  | 全局区 |  零内存残留       |
         |  +-------+ +--------+ +----+ |  +-------+                   |
         +------------------------------+------------------------------+

概念 1：同一 VM 内的【语言环境切换】
--------------------------------------------------------------------------------
- 同一个虚拟机按需加载多种语言环境，每门语言拥有独立的全局命名空间（互不覆盖
  全局变量），但共享同一份 `shared` 公共表与对象内存；
- 切换方式：
  1) REPL 中输入 `.lang <语言名>`（如 `.lang lua` / `.lang aardio` / `.lang js`）；
  2) 脚本中调用 `dit.eval("<语言>", "<代码>")` 或 `dit.runFile("<语言>", "<文件>")`；
  3) JSON-RPC / WebSocket 调用 `session.eval` 时指定 `"lang"` 字段；
- 性能特点：切换无需启动新进程、无需序列化数据，跨语言互调仅数十纳秒。

概念 2：同进程内的【共享命名 VM vs 独享隔离 VM】
--------------------------------------------------------------------------------
单个 DIT 进程可以同时托管多个彼此独立的虚拟机，由 `projectId` 决定运行模式：

  运行模式              projectId 参数      特点与适用场景
  ------------------------------------------------------------------------------
  共享命名 VM (Shared)  非空名称            多会话/多语言按名称复用同一个 VM，共享
                        如 "biz-shared"     `shared` 数据、已导入标准库与扩展缓存；
                                            适合常驻服务、交互调试与高频批处理。
  独享隔离 VM (Isolated) 留空 ""            分配完全独立的私有匿名 VM（如 anon#1），
                                            与其他 VM 零数据共享、零变量污染；会话
                                            关闭时立即彻底回收内存，适合多租户沙箱
                                            与互不干扰的自动化任务。

同时支持单轮异常自动恢复：某次脚本报错或超时中断后，当前共享 VM 保持健康状态，
可继续执行下一轮请求而无需重启进程。


--------------------------------------------------------------------------------
四、同进程多 VM 使用例子（全部经本发行包实测通过）
--------------------------------------------------------------------------------

例子 1：交互式 REPL 跨语言热切换（同 VM 零拷贝共享）
--------------------------------------------------------------------------------
启动交互式终端：
  .\bin\dit.exe repl --lang lua --project demo

交互示例：
  lua> shared.price = 120
  lua> function shared.discount(rate) return shared.price * rate end
  lua> .lang aardio
  switched lang -> aardio
  aardio> shared.discount(0.8)
  96
  aardio> .lang js
  switched lang -> js
  js> shared.discount(0.5)
  60
  js> .reset
  (session reset)
  js> .exit

REPL 点命令：`.lang <语言>` / `.reset` / `.info` / `.help` / `.exit` / `.quit`。

例子 2：单个 `dit rpc` 进程内同时托管【共享多语言 VM】+【独享隔离 VM】
--------------------------------------------------------------------------------
仅启动一个 `.\bin\dit.exe rpc` 进程，通过标准输入/输出发送 JSON-RPC 2.0 请求
（一行一条 JSON），即可同时操作多个隔离的虚拟机并在同一 VM 内切换多种语言：

  {"jsonrpc":"2.0","id":1,"method":"session.open","params":{"projectId":"biz-shared","lang":"lua"}}
  {"jsonrpc":"2.0","id":2,"method":"session.eval","params":{"sessionId":"sess-1","lang":"lua","code":"shared.rate = 0.08; function shared.calcTax(v) return v * shared.rate end; return shared.calcTax(1000)"}}
  {"jsonrpc":"2.0","id":3,"method":"session.eval","params":{"sessionId":"sess-1","lang":"aardio","code":"return shared.calcTax(2500)"}}
  {"jsonrpc":"2.0","id":4,"method":"session.eval","params":{"sessionId":"sess-1","lang":"js","code":"shared.calcTax(500)"}}
  {"jsonrpc":"2.0","id":5,"method":"session.open","params":{"projectId":"","lang":"lua"}}
  {"jsonrpc":"2.0","id":6,"method":"session.eval","params":{"sessionId":"sess-2","lang":"lua","code":"return tostring(shared.rate)"}}
  {"jsonrpc":"2.0","id":7,"method":"runtime.status","params":{}}
  {"jsonrpc":"2.0","id":8,"method":"session.close","params":{"sessionId":"sess-1"}}
  {"jsonrpc":"2.0","id":9,"method":"session.close","params":{"sessionId":"sess-2"}}

实测执行效果：
  - id=1 : 创建共享命名 VM `biz-shared` -> 返回 `sessionId="sess-1"`
  - id=2 : Lua 在 `biz-shared` 定义 `shared.rate=0.08` 与函数 `shared.calcTax` -> `[80]`
  - id=3 : 同一会话切 aardio 直接调用 Lua 函数 -> `[200]`
  - id=4 : 同一会话切 JavaScript 直接调用 Lua 函数 -> `[40]`
  - id=5 : 同进程创建独享隔离 VM（`projectId=""`）-> 返回 `sessionId="sess-2", projectId="anon#1"`
  - id=6 : 在 `anon#1` 中读取 `shared.rate` -> `["nil"]`（完全隔离，无法看到 `biz-shared` 数据）
  - id=7 : `runtime.status` 返回单进程实时状态（总 RSS 仅约 13 MB，同时承载 2 个 VM：
           共享 VM 已挂载 `["lua","aardio","js"]`，隔离 VM 仅挂载 `["lua"]`）
  - id=8,9: 关闭会话，隔离 VM `anon#1` 随即自动销毁回收

例子 3：常驻 WebSocket 多 VM 网关（`dit serve`）
--------------------------------------------------------------------------------
启动单个常驻服务进程，供前端工作台、自动化测试框架或业务后端统一调用：

  .\bin\dit.exe serve --port 9123 --token my-secret-token --workspace .\example

连接 `ws://127.0.0.1:9123/ws?token=my-secret-token` 后，支持全套多 VM 管理接口：
  - `session.open` / `session.eval` / `session.reset` / `session.close` / `session.list`
  - `runtime.launch`（按 `mode: "shared" | "isolated"` 一键执行）
  - `runtime.status`（查询进程内存、活跃会话与各 VM 状态）
  - `runtime.project.gc` / `runtime.project.reset` / `runtime.project.close`

例子 4：脚本内跨语言协同 & 单文件多语言零解压打包
--------------------------------------------------------------------------------
  # 跨语言桥接与原生 Win32 GUI + Lua 5.5 协同运行
  .\bin\dit.exe run .\example\tests\02_cross_lang_bridge.aardio
  .\bin\dit.exe run .\example\polyglot\02_win_gui_lua.aardio

  # 将多语言脚本与资源打包为独立单文件可执行程序（启动零临时解压，支持跨平台打包）
  .\bin\dit.exe build .\example\polyglot\main.aarjit ^
    --preload .\example\polyglot\helper.lua ^
    --asset .\example\polyglot\config.json -o .\polyglot-demo.exe


--------------------------------------------------------------------------------
五、发行包目录与快速开始
--------------------------------------------------------------------------------

  launcher.exe    Windows 桌面快速启动器（双击零黑窗启动 DIT Studio 工作台）
  DIT-Guide.pdf   DIT v2.0 概念说明与使用指南（图文 PDF 版）
  Readme.txt      本说明文档
  bin/            Windows (x64/x86)、Linux (x64/ARM64) 与 macOS (ARM64/x64) 主程序及打包宿主
  lib/            各语言标准扩展库（aardio/、lua/、php/，导入时自动省略语言前缀）
  ide/            独立可运行的 DIT Studio 工作台与 VS Code 扩展
  plugins/        动态多语言 Agent 插件包
  example/        多语言性能基准、网络协议、跨语言协同与回归示例
  help/           CLI / IDE / 打包手册、内核与标准库函数总表及语言参考文档

快速体验命令：
  .\bin\dit.exe info                                    # 查看版本、平台、JIT 与已启用语言
  .\bin\dit.exe run .\example\aardio\01_hello_stdlib.aardio
  .\bin\dit.exe run .\example\php\01_php8_jit_and_stdlib.php
  .\ide\start-studio.cmd                                # 启动 DIT Studio 图形工作台
