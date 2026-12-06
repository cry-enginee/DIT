# SOLIDWORKS 自动化：诊断与恢复路由

## 0. 会话无响应 / 文档堆积（实测事故，优先级最高）

**判据**（全部不经 COM）：`sk.preflight()` 返回 `ok=false`，`processes[i].responsive=false`、`hungThreads` 非空或 `mainWindow.hung=true`；用户屏幕可能出现 SOLIDWORKS 自己的“正忙于运行某命令 / 等待命令完成 / 关闭 SOLIDWORKS”对话框（`dialogs` 会列出可见的 `#32770` 窗口标题与文本）。任务管理器中 SLDWORKS.exe 一个核心满载。

**根因（2026-09-20 实测）**：测试脚本每次运行都把新文档另存为**固定文件名**（block/plate/asm）、结束时“保留供查看”从不关闭，多次运行后同名不同路径的文档累积近 30 个；SOLIDWORKS UI 禁止这种状态但 `SaveAs3` API 放行，最终一次运行耗时 2 小时 58 分，随后按标题关闭的清理脚本使主线程彻底停摆。**与显卡/机器性能无关。**

**处置**：
1. 立即停止发送 COM 调用（包括“重新连接”）；在异步线程里等待，不要阻塞对话线程。
2. 把 `preflight` 的 `dialogs`、`mainWindow.title`、进程 CPU 情况原样告诉用户；由用户决定“等待命令完成”还是结束进程。不在代码里强杀进程、不模拟点击对话框。
3. 恢复后：`com.sldWorks.isResponsive()` 为 true 再连接；用 `GetDocumentList()` 核对残留文档，逐个 `CloseDoc(path,discard)`。

**预防（库已内建，脚本必须配合）**：`SaveAs`/`OpenDoc` 拒绝同名不同路径冲突；文件名带运行标记；开始 `GetDocumentList()` 快照，结束 `CloseNewDocs(snapshot,true)`；`AddComponent`/工程图引用件用隐藏加载；长任务每步前 `IsResponsive()`；实机测试一律 `execute_code(threadMode="async")` + `wait_async_result(timeout)`。

## 最短排障路径

| 现象 | 先做什么 | 不要做什么 |
| --- | --- | --- |
| 连接失败 | 检查进程权限；`com.sldWorks(false)` 第 2 个返回值的失败信息；必要时询问是否启动或`com.sldWorks.eachRunning`| 默认新开实例 |
| 会话有多个文档 | `observe(sw)` 确认目标路径/配置/PID，再 `resolveTarget` | 用新 ActiveDoc 继续旧任务 |
| 新建模板失效 | 读 `GetDefaultTemplate(type)` 的说明；查实际模板，显式传 `NewDoc` | 修改全局首选项、随机选模板、弹选择框后等死 |
| 选择/特征创建失败 | 查返回值、精确对象、当前选择集、草图/组件编辑上下文 | 忽略 false，继续向下执行 |
| 重建失败 | 保存错误说明，读有限 `GetFeatures` 的非零代码和截断标志 | 只凭成功截图宣称模型正常 |
| 质量读取失败 | 检查实体、曲面、压缩/未解析组件和配置；工程图 N/A | 把失败值解释成零体积/零质量 |
| PNG 黑屏/空白 | 对照几何量、渲染窗口是否可用；必要时显式显示/拟合目标 | 仅因文件存在就验收，或把图像像素当模型米制坐标 |
| 保存/导出失败 | 保留所有错误码/警告码，查目标目录、格式和文件占用 | 覆盖原件试错，或未保存成功就 CloseDoc |
| COM 调用异常/超时 | 视为动作结果未知；检查进程/UI，重新观察具体目标确认是否已生效 | 自动重试建特征、发 ESC/Enter 猜对话框、强杀进程 |
| 工具调用长时间无返回、无错误 | 大概率是 COM 在等待挂起的主线程：在新线程 `preflight()`，按第 0 节处置 | 再发一次同样的调用、连接“看看是否恢复” |
| `SaveAs`/`OpenDoc` 返回“同名文档” | 关闭或改名后重试；这是保护而不是误报 | 改名绕过检查、直接调用原生 `SaveAs3` |
| `Create3rdAngleViews2` 返回 false | 先 `OpenDoc(modelPath,,,,false)` 隐藏加载模型 | 认为模板或工程图坏了 |

## 原生返回值不是同一种协议

- `OpenDoc` → `doc或false,errors,warnings[,说明]`。有文档也可能存在缺失引用等问题。
- `SaveAs/SaveDoc` → `bool,errors,warnings[,说明]`。前置检查失败可为 `false,-1,0,说明`。
- `ActivateDoc` → `doc或null,状态码[,说明]`；有效 doc 也可能伴随需要重建的警告。
- `GetFeatures` → `数组,truncated`；失败时第 2 值是错误说明，勿当布尔值吞掉。
- `SetSystemValue3` → 整数状态码，**0 成功**；这与 aardio 的 0 falsy 不同。库 `SetDimension` 已解码为 `statusName`，失败返回 `null,说明,状态码`。
- `Extrude` → `特征,错误码,isWarning`；特征为 null 才是失败，错误码非零要读 `GetFeatures` 诊断。
- `NewSketch` → `草图特征,文档`；回调出错/返回 false 时返回 `null,说明`，且已退出草图。
- `SetMaterial` → 成功返回材料信息；名称未被应用返回 `null,说明,当前材料`（SOLIDWORKS 本身不报错）。
- `ShowConfiguration2` → 目标已激活或不存在都返回 false；以 `GetDocInfo().configuration` 回读为准。
- `GetErrorCode2` 若直接调用，输出参数是 BOOL：`com.Variant(false,11,true)`，不是 int。通常复用库扫描即可。

`com.nothing()` 对应 VBA 的空 COM 对象。普通 null 或 `com.Variant(null,9)` 不能替代它；新代码不要复制旧 nothing 实现。

## 中断后先观察，不把切换命令当幂等

`InsertSketch(true)` 进入/退出切换，重试会反向操作。不要对工程图的 `hasActiveSketch` 使用零件式退出逻辑。`resolveTarget` 只匹配元数据，不保证没有正在执行的特征命令或原位编辑；无法确认时先停止写入并检查 UI。

`NewSketch` 在文档已处于草图编辑状态时拒绝执行；中断后先读 `GetDocInfo().editingSketch`，确认后再手工 `doc.SketchManager.InsertSketch(true)` 退出一次。如果 `AddDimension2` 弹出了“修改”对话框（swInputDimValOnCreate 为 true），COM 调用会阻塞：用 `sw.HWND()` 与 `winex` 定位该对话框并由人确认关闭，然后把选项 10 关掉再重试。

aardio 语法坑：`for i,x in comObject.Method(){}` 会报 attempt to call（迭代器工厂陷阱），先赋值变量再遍历；`options.merge===false ? false : true` 这类伪三元在 b 为 false 时落到 c，用 if 语句代替。

外部 COM 无通用的可靠强制取消。本技能不实现全局撤销事务。长批次要拆分检查点；重要已有文件按用户意图创建副本或备份，不假定“撤销一次”能恢复所有文件/配置状态。

## GUI 反馈边界

`CaptureView` 通过模型视图导出新图像，不读缓存预览，不包含独立模态对话框。排查 UI 时可用 `sw.HWND()` 获取主窗句柄，再用 `capture_screenshot`；必要时用 `winex` 只读枚举本进程窗口，定位实际对话框。主窗口截图不一定包含单独的拥有者/模态窗口。

普通 API 建模不反复抢焦点。不盲目信任 OCR/视觉模型：几何、文件、特征返回码优先；仅在渲染方向/遮挡/版面等问题上用视觉补充。临时图像由创建者在不再使用时删除，最终交付图像保留。

## 线程、实例与路径

- 每次 `execute_code` 新线程都重新 `import`、连接、按路径获取对象；COM 对象不跨线程直接传递。跨步只保存纯数据 identity/报告/绝对路径。
- 同版本多实例不能凭 `com.sldWorks(false)` 绑定特定 PID。`resolveTarget` 只拒绝不匹配，不能主动切到指定进程；多实例专门处理，不假装已选对。
- 空标题/默认目标不是通配请求。未保存文档只能用准确标题短期定位，同名替换无法由本凭据检测；重要任务先按意图保存唯一原生文件。
- standalone 测试统一 `execute_code.appBaseDirectory="/"`；生成给其他工具读取的文件优先使用返回的完整路径。AppBase-sensitive 运行须明确 GuestVAP→HostPath，避免双重前缀。
- 不对用户会话 CloseAllDocuments/ExitApp；`CloseDoc` 会丢弃未保存改动，只关闭已经确认安全且属于本任务的文档。

遍历多实例的方法：

```aardio 
import com.sldWorks
for sldWorks in com.sldWorks.eachRunning() {
    //sldWorks 为运行时对象表（ROT）中找到的 SldWorks.Application 对象，已转换为 com.sldWorks 实例。
	print(sldWorks.ProcessId,sldWorks.MajorVersion(),sldWorks.Path);
}
```

## API 深入研究

以当前库文档为入口。原生 API 官方模板：
`https://help.solidworks.com/2025/english/api/sldworksapi/SolidWorks.Interop.sldworks~SolidWorks.Interop.sldworks.I接口~方法.html`

官方 Help 如只返回页面外壳，正文可位于 `__NEXT_DATA__.props.pageProps.helpContentData.helpText`；获取具体成员页面再提取，不把整站 HTML/CSS 送入上下文。

长期面/边定位可研究 `IModelDocExtension.GetPersistReference3/GetObjectByPersistReference3`，但引用属于特定模型，不能跨任意文件重用；本包没有对拓扑变更后的实体恢复做保证，也没有额外封装它。复杂模型需结合实际模型单独验证，不能把稳定名称、稳定数组索引和持久实体引用混为一谈。
