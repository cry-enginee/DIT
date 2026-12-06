# CAD 任务恢复与隔离

## 先读原任务，而不是重发

任务路径在提交前就应写入项目日志/独立 journal。下面只需要 taskPath，不需要连接 CAD：

```aardio
import com.cad.task;
var result,err=com.cad.task.resume(taskPath,5000);
return {receipt=result;error=err;taskPath=taskPath};
```

- `prepared/submitted/running` 非终态。`completed/error/rejected/expired/cancelled` 终态。
- `timeout` 是 wait 的等待快照；observedState 是当时状态。回执丢失或进程崩溃没有“自动安全重画”结论。
- `task.cancel()` 只创建执行前取消请求；成功返回不证明停止。已 running 可以继续完成。
- 不删除 submitted/started 标记，不复制 command.txt 后换 ID，不认为提交 COM 异常证明没执行。
- `method="send"` 的 COM 调用可能阻塞，wait 超时无法打断它；默认 Post 也不是硬实时保障。
- 错误可能已经修改部分图纸：读实体，给出残余变化和恢复选择，不自动 Undo 全部用户工作。

## 命令文字停在输入区

先检查实际发送内容是否包含终止 CR（字节 0D），以及调用的是增强 `cad.SendCommand` 还是原生 `doc.SendCommand`。原生方法不补回车，具体写法见 skill.md。缺少终止符、等待命令参数、LISP 续输、任务已排队是不同状态；不要直接换通道重发或盲敲 Enter。续输恢复见下面的显式 UI 恢复小节。

## submitted 长时间未开始：显式刷新，不重发

默认 wait/resume 不发送同步命令。`submitted` 且没有 `started` 只表示尚未观察到本任务开始的标记，不证明先前 NETLOAD 失败。先排除交互输入、模态窗口、许可证或其他系统阻塞；不能仅凭此状态判定 PostCommand 或业务代码有错。

确有队列未处理且原文档活动、CAD 空闲时，可用 `com.cad.task.open(taskPath,doc)` 取得原任务，再显式调用 `task.nudge()`；它只发送 `(princ)` 空操作，不发送原源码。成功标记 nudged，之后继续读同一路径。它可能驱动队列中其他已排队命令，**同步 SendCommand 会阻塞，wait 超时无法中断**。

创建任务时可显式选 `nudge=true`，wait 在 submitted 停留超过 nudgeDelay（默认800毫秒）后最多尝试一次；默认false，nudgeDelay=0有效。无doc不能刷新；`resume(path,timeout,doc)` 只遵守原任务选项，绝不覆盖false。原文档改名、失去活动状态、CAD忙碌时拒绝刷新，不抢焦点。timeout=0只查询，不刷新。

## 回执后的短暂忙碌：只重试查询

先保存或输出已取得的回执和 taskPath，再做后续 COM 查询；后续查询异常不能覆盖已有结果。这段有限轮询仅检查能否继续 COM 查询，不证明任务成功。导入 win 让 thread.delay 泵送 STA/窗口消息；不要改成长时间纯 sleep。

```aardio
import win;
var waitIdle=function(cad,timeout=3000){
    // 轮询预算，不保证在 timeout 内返回；不能打断下面的同步 COM 查询。
    var start=time.tick();
    while(time.tick()-start<timeout){
        var ok,idle=call(function(){return cad.IsQuiescent();});
        if(ok && idle) return true;
        thread.delay(50);
    }
    return false;
};
```

`com.cad.callRetry(fn,timeout,...)` 只识别明确的 0x80010001/0x8001010A；普通“null方法”不是已拒绝接收的证据，不重试。fn 只包住无副作用查询或单个可重试 COM 调用，不包多步绘图。任务派发只在同一次提交认领内对已识别拒绝作有限重试，其他异常保留原状态，不重放。

**timeout 是从首次尝试起计的重试预算（毫秒），不是硬超时。** 例如 `com.cad.callRetry(fn,2000)` 不保证 2 秒内返回：某次 COM 调用若阻塞，必须等它返回后才能决定是否继续重试。`timeout=0` 仍会调用一次，也不表示立即返回。上面的 `waitIdle` 同样不能打断它内部的同步 COM 查询。

跨线程/进程不传 COM 对象；在执行线程重新连接并核对身份，journal 与普通数据表用于交接。省略doc的 resume 与默认 read/wait 只读文件，不必重新连接。

## 显式 UI 恢复是另外一回事

使用空闲时缓存的 **cad.HWND**，不是 doc.HWND，不猜 Afx/WPF 类名。只有明确授权中止当前操作时才调用 `com.cad.cancelCommand(hwnd,true)`；它尝试前置并发送两次 Esc，只表示按键已发送，不表示任务取消/成功/回滚。随后读回执并检查图纸。

遇到 `((((_>` 之类续输提示，先考虑表达式没读完，不直接定性死锁；不要继续敲回车或用 Ctrl+A。库已保留 CR 和分块，不能为了减少回显重新压为一个超长行。自动化指南记录了本机恢复证据，但不保证所有 CAD 模态状态均适用。

恢复失败交给用户或事先约定的专用测试策略。不能把开发环境“可任意关闭 CAD”的权限带到普通会话。

## 原生崩溃风险：独立进程

原生崩溃的机率非常低，
而且 Autos 最后一次成功调用工具会自动备份检查点，重启 Autos 可自动恢复。
因此不必滥用跨进程执行代码功能。

风险实测、新兼容产品探针或旧高级接口诊断可以考虑使用独立 aardio 工作进程；不在 Autos 主进程里反复撞同一接口。call/try/独立线程不是原生访问冲突的隔离边界。

调用框架的提供的 execute_code 工具，且参数 threadMode 指定为 `process` 可创建子进程。在 execute_code 中保持 HostPath/GuestVAP 明确。

启动子进程的 worker 脚本：通过 JSON 文件记录 started、阶段、task.path、结果，父进程只读文件；超时保持“未知”，不要自动重启后重发。未定位的历史原生崩溃暂不能归因 GetLispFunctions；本主线不调用它即可，不继续无关追查。

不要把工具会话内能传递的 win.form 代理误推广到普通 CAD COM 对象。

## 探查 AutoCAD 进程

```aardio 
import com.cad
for app,interfaceName in com.cad.eachRunning() {
	print(app.ProgId,interfaceName)
}
```

app 为 com.cad 实例，interfaceName 为 "IAcadApplication","IGcadApplication","IZcadApplication","IBricscadApp","IIJCadApplication","IAresCommanderApplication" 之一。

## 源码入口

任务完整选项、状态与数据限额见 `~/docs/library/com/cad/tasks.md`；原生图像、取消和原生崩溃的区别见 `~/docs/library/com/cad/automation.md`。这些指南已经包含官方来源，无须为了常规任务重复全量调研。
