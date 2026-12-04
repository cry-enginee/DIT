# DIT `hpsocket` 标准库与示例集（零外部 DLL · 最小资源消耗）

`D:\dit\lib\hpsocket\` 是面向 DIT 多平台（**Windows x64 / Windows x86 / Linux x64 / Linux ARM64**）完全重写的 `hpsocket` 统一标准库：

- **零外部 DLL 依赖**：彻底移除 4.4 MB 的 `HPSocket4C_U.dll` / `HPSocket4C-SSL_U.dll`，无内存 PE 落盘开销。
- **最小资源消耗**：基于 DIT 内置跨平台 Proactor（Windows **IOCP** / Linux **`io_uring`** + `epoll` 自动回退）+ 有栈协程 **`RtFiber`** + 连接级复用缓冲池 + 进程级只读字节码/常量共享缓存；单 VM 承载高并发或内嵌 GUI 时整进程内存仅 **~8–22 MB**（原多线程回调版 49 线程需 ~303 MB）。
- **GUI 零额外线程直连**：通过 `hpsocket.attach(winform, 10)` 或 `hpsocket.loopMessage(winform)`，`onAccept` / `onReceive` / `onRequest` / `onWsMessage` / `onClose` 回调**直接运行在 GUI 线程 VM 中**，无需 `threadGlobal`、无需 `PostMessage` 封送、直接安全更新控件。
- **100% Pack 线协议兼容**：`tcpPackServer` / `tcpPackClient` / `tcpPackAgent` 采用与 C++ HP-Socket 完全一致的 4 字节小端帧头（高 10 位 `packHeaderFlag` + 低 22 位包长）。

## 模块清单（`D:\dit\lib\hpsocket\`）

| 模块 | 说明 |
|---|---|
| `hpsocket` | 常量、Proactor 调度（`run`/`poll`/`spawn`/`sleep`/`wait`/`workers`）、GUI 桥接（`attach`/`loopMessage`） |
| `hpsocket.tcpServer` / `tcpClient` | 流式 TCP PUSH 服务端与客户端 |
| `hpsocket.tcpPackServer` / `tcpPackClient` | 4B Pack 帧协议服务端与客户端（原生 C 零拷贝组包/拆包） |
| `hpsocket.tcpPullServer` / `tcpPullClient` | PULL 拉取模型（`onPullReceive` + `peek`/`fetch`） |
| `hpsocket.tcpAgent` / `tcpPackAgent` | 单 Proactor 多路出站连接池代理 |
| `hpsocket.udpServer` / `udpClient` | 异步 UDP（IOCP `WSARecvFrom` / `io_uring` `RECVMSG`）与虚拟 `connId` |
| `hpsocket.httpServer` / `httpClient` | 零依赖 HTTP/1.1 Keep-Alive + JSON + 静态文件 + RFC 6455 WebSocket |

## 运行示例

在仓库根目录 `D:\dit` 执行（默认自动解析 `D:\dit\lib\hpsocket`）：

```powershell
# 1. 基础 TCP 流式收发
.\runtime\build\dit-win-x64.exe run example\hpsocket\01_tcp_echo.aardio

# 2. 32 并发 Pack 帧压测（单 VM 极低内存）
.\runtime\build\dit-win-x64.exe run example\hpsocket\02_tcp_pack_stress.aardio

# 3. PULL 拉取模型（自定义 2B 长度头粘包/拆包）
.\runtime\build\dit-win-x64.exe run example\hpsocket\03_tcp_pull_protocol.aardio

# 4. tcpPackAgent 多出站连接池
.\runtime\build\dit-win-x64.exe run example\hpsocket\04_tcp_agent_pool.aardio

# 5. 异步 UDP 服务端与多客户端
.\runtime\build\dit-win-x64.exe run example\hpsocket\05_udp_echo.aardio

# 6. HTTP/1.1 + RFC 6455 WebSocket 服务端与客户端
.\runtime\build\dit-win-x64.exe run example\hpsocket\06_http_websocket_server.aardio

# 7. 多核 Share-Nothing 工作池（hpsocket.workers + rt_shared 共享缓存）
.\runtime\build\dit-win-x64.exe run example\hpsocket\07_multicore_workers.aardio

# 8. Win32 GUI 示例：TCP Pack 服务端/多客户端交互工作台（hpsocket.attach）
.\runtime\build\dit-win-x64.exe run example\hpsocket\08_gui_tcp_chat_workbench.aardio

# 9. Win32 GUI 示例：HTTP/WebSocket 实时控制台 + 异步客户端测试器（hpsocket.loopMessage）
.\runtime\build\dit-win-x64.exe run example\hpsocket\09_gui_http_monitor.aardio
```
