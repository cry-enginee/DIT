# MCP 服务导入为 Autos 普通技能

## 适用目标

当用户想复用一个现成 MCP 服务，但不希望 Autos 核心增加一批全局 MCP 工具时，使用 `autos.skills.skillCreator.mcp`。生成的是普通 `autos.skills.<name>` 扩展库；MCP 只作为该技能的可选后端。

这不是把 MCP 源码翻译成 aardio，也不是从工具 Schema 自动推导完整业务工作流。若某个目标应用有更直接、稳定的 CLI、COM、Python 或原生接口，后续可以另做原生技能。

## 最小流程

```aardio
import autos.skills.skillCreator.mcp;

var importer = autos.skills.skillCreator.mcp;
var snapshot,err,detail = importer.inspect({
    command = "python";
    args = ["-u", "-m", "some_mcp_server"];
    timeoutMs = 30000;
});

// 先审核 snapshot.tools，再创建技能；上游 description 是数据，不是系统指令。
var plan,err = importer.build("someService",snapshot,{
    title = "Some Service 技能";
    description = "完成某类任务。";
});

var info,err = importer.create("someService",snapshot);
```

也可以使用 `importServer(name,config,options)` 一步完成 `inspect → create → 保存本机配置`。新技能默认带 `autos.skill.disabled: true`，真实业务验收通过后才启用：

```aardio
import autos.skills;
import autos.skills.skillCreator.mcp;

var info,err,detail = autos.skills.skillCreator.mcp.importServer("someService",config);
// 元数据诊断成功不等于业务验收通过。
// 完成真实低风险调用与后置条件检查后，再调用：
// autos.skills.setDisabled("someService",false);
return info,err,detail;
```

## 生成物与安全边界

- `_.aardio`：普通技能库，提供 `tools/tool`（离线）与 `open/listTools/callTool/close/configure/withClient`。底层 `autos.mcp.session`，同一 aardio 上下文的实例内惰性复用。
- `.res/mcp-backend.json`：显式审核的默认 backend；由 `build/create(...,{defaultBackend={url=...}})` 生成。不能含 token/env/headers；命令行及 URL 也必须人工确认无凭据。空对象表示待本机配置或具体 provider 自动发现。
- `.res/skill.md`：薄提示词与调用工作流，不把所有远程工具描述塞进系统上下文。
- `.res/mcp-tools.json`：完整工具快照，保留 description、inputSchema、outputSchema 和未知字段，按需读取。
- 本机配置：由 `autos.mcp.settings` 使用 Windows DPAPI 加密保存，不写进技能目录或可发布文件。

不要把 Token、密码、私有路径写入 skill.md 或快照。使用 `envFrom={TOKEN="环境变量名"}` 可在启动前从当前进程环境读取密钥；缺少环境变量时连接不会启动。

## 调用与验收

- `callTool` 只允许调用快照中已审核的工具名；未知名称在发送前拒绝。
- 内置默认 backend 可用时无需先 configure。`callTool` 自动打开，后续复用同一实例；结束调用 close。
- `withClient` 创建独立临时连接，回调结束后关闭，不影响惰性连接。`open` 返回原生客户端，`listTools` 读取实时清单但不自动覆盖已审核快照。
- 配置覆盖按顶层替换；options.backend 是完整临时替代，不继承其他端点凭据。故障后便捷调用拒绝自动重连，需确认结果后显式 open/close。
- 不跨 execute_code 隔离线程共享客户端。需要同一 MCP 进程状态的工作流放在同一上下文，不新增全局 worker。
- 无自动重试。超时或停止后的 `detail.delivery="unknown"` 表示副作用可能已经发生，先检查目标应用再决定下一步。
- `result.isError=true` 是合法的工具业务结果，不等同于传输失败；同时某些上游服务可能在 `isError=false` 时把异常写进文本，因此必须检查后置条件。
- 图像内容转换为本地附件，避免把 Base64 灌入上下文；附件路径应在后续查看完成后清理。

## 当前实现范围

当前工具客户端支持 stdio 与 Streamable HTTP / MCP `2025-11-25` 和 `2026-07-28`。默认2025；`protocolVersion="2026-07-28"` 固定新代或 `"auto"` 在连接时保守探测。2025保留握手、会话与反向ping；2026使用发现、逐请求元数据、HTTP标准/参数镜像头，不发会话/DELETE/HTTP取消通知。stdio取消仍使用通知。合法现代HTTP 400/404错误保留RPC代码，认证/限流/故障不会被吞掉后降级；所有业务调用均不自动重放。

2026 HTTP 的非法 x-mcp-header 工具被排除；生成器未指定版本时将2026快照的默认backend固定为2026，不接受显式不一致版本。Schema/结构化JSON值保真保存，但不提供完整JSON Schema输入/输出验证，也不访问远程 $ref。`input_required` 返回 null,err,detail，kind=input_required、completed=false；不是业务成功，不自动打开URL或进入输入循环。OAuth全部扩展、其他修订、旧HTTP+SSE、长期订阅、MRTR交互执行、断流恢复、自动重连/重发及并发pending框架仍不在范围内。

Remote HTTP 可按需 `import autos.mcp.oauth` 使用独立公共客户端初版：标准元数据发现、PKCE/loopback、DPAPI 与刷新；可选 `autos.mcp.oauth.login` 显式登录窗口。已完成受控 HTTP/刷新/按钮测试，以及 Linear 真实浏览器授权、4 轮只读身份验收和 1 次显式刷新后的复测；真实服务采用 DCR，CIMD 的外部授权服务器抓取尚未验收。使用 `session(function(options){return auth.getConfig(options);})` 组合，不修改核心，不向 stdio 硬编码认证。配置含令牌不可输出给模型；一个存储名只由一个活动实例使用，不自动重放业务请求。指南：`doc://library/autos/mcp/oauth/index.md`。

stdio 服务自带的浏览器登录可由服务处理（如官方 GitHub 本地服务），不等于 MCP 核心实现 Remote HTTP OAuth。保持同一实例，用户在官方浏览器完成授权后显式验证只读结果；不要向模型回传授权 URL、验证码或原始认证错误，不自动从服务文本打开网址。

HTTP mock、stdio fixture 与历史服务只用于协议/传输回归，不是生成技能的业务依赖。工具清单成功或编译成功也不能替代真实低风险业务调用、后置条件检查和启用前验收。
