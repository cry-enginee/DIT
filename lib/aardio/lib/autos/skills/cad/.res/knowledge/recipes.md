# CAD 绘图与验收片段

按需阅读，复用 COM/Visual LISP 常识，不另造 CAD 对象模型。以下片段要求当前线程已固定增强 cad 和目标 doc，除最后只读查询外会新增实体；仅在明确绘图任务下执行，不自动新建/保存/激活图纸。所有长度均是图纸单位。

## 少量对象：直接 COM

```aardio
var model=doc.ModelSpace;
var before=model.Count;
var circle=model.AddCircle([0,0,0],10);
var line=model.AddLine([-15,0,0],[15,0,0]);
assert(model.Count==before+2);
assert(math.abs(circle.Radius-10)<0.000001);
assert(math.abs(line.Length-30)<0.000001);
var handles=[circle.Handle,line.Handle];
return {document=doc.Name;fullName=doc.FullName;handles=handles};
```

使用现有增强cad → 原生Document → ModelSpace，不另连原生Application。COM 数组/属性由 aardio 自动转换；例如 `entity.Center` 得到的数组从 1 开始。大量实体时缓存 ModelSpace，统一 Regen，不在每个循环里切活动文档/刷新。

## 批量：原始 LISP 源码 + args

以下只定义 code 与 args。交给 `cad.RunLisp(code,args,doc,options)`，它先保存 journal 再提交一次；也可继续用底层 com.cad.task 自行管理日志。result.taskPath 用于恢复。结果中的 handles 由本例 reverse 保持创建顺序，不代表其他查询的枚举顺序。

```aardio
var code=/**
((lambda (/ model i entity handles)
  (setq model (vla-get-ModelSpace (vla-get-ActiveDocument (vlax-get-acad-object))))
  (setq i 0)
  (repeat (car args)
    (setq entity (vla-AddCircle model (vlax-3d-point (list (* i 12.0) 20.0 0.0)) (cadr args)))
    (setq handles (cons (vla-get-Handle entity) handles) i (1+ i)))
  (list (cons "count" i) (cons "handles" (reverse handles)) (cons "label" (caddr args)))))
**/;
var args=[3,2.5,"中文😀"];
```

本例已实测 3 个圆、半径 2.5、X=0/12/24、Y=20、Unicode 往返。不要直接把用户任意数量/负半径塞入示例；业务层先校验数量、尺寸和空间范围。不承诺任意吞吐量；小修改不必走完整任务。

成功回执后，如临时被 CAD 拒绝查询，只有限等待空闲（见 recovery.md），**不重跑创建代码**。几何检查不仅比较回执：

```aardio
// result 是已确认 result.ok 的回执；doc 始终是原目标。
for i,handle in result.data.handles {
    var entity=doc.HandleToObject(handle);
    var center=entity.Center;
    assert(entity.ObjectName=="AcDbCircle");
    assert(math.abs(entity.Radius-2.5)<0.000001);
    assert(math.abs(center[1]-(i-1)*12)<0.000001);
    assert(math.abs(center[2]-20)<0.000001);
}
```

这里的容差只适用于这个量级的测试，实际按图纸单位/精度要求选择。具有 Handle 的 VLA 对象可自动转为 `{handle}`；应用对象等无 Handle 的对象仍须提取属性。实体跨调用通过文档+Handle 恢复。

## 只读参数/回执探针

新产品或编码环境先运行 skill.md 的 `text/answer` 任务，结果应为 `{text="中文";answer=12}`；不改策略来强行通过。已有 com.cad 增强对象可使用 `cad.RunLisp`，但返回值是 `result,err,task`，不能只检查 result 非空。不要另连原生 Application 绕过增强实例。

## C# 短脚本与插件（按需）

AutoCAD一次性C#任务优先 `cad.RunCSharp(source,args,doc,options)`。宿主自动准备、按次内存编译；完整五参数入口、事务与恢复见 `~/docs/library/com/cad/csharp-scripts.md`。不为每段脚本重复生成 NETLOAD 插件，不假定 CAD 内的 ALC 已全部回收。长期事件/界面插件沿下面的 CompileCSharp 路线。

统一使用现有增强实例的 `cad.CompileCSharp(source,options)`，保留实际ProgId，不另连原生app。中望/浩辰使用各自API源码编译DLL，不使用AutoCAD短脚本宿主。返回 `dll,err,info`；库内部识别宿主框架、选择编译器并生成唯一 DLL，编译不等于加载。编译后直接cad.NetLoad(dll,doc)，不要求安全选项或手动修改目录；CAD有原生提示时由用户处理。最小示例见 `~/docs/library/com/cad/csharp.md`，不自行复制旧 `NetCompiler` 范例或猜目标框架。

默认先用一个无副作用的 `[LispFunction]` 验证 **编译 → NETLOAD → 实际返回值**；`[CommandMethod]`、绘图和保存验收按任务需要添加。`ResultBuffer` 可直接返回简单列表（如指南中的 `[42]`），无需手写 JSON。已有调用回执就保留它，后续查询失败只诊断查询，不重新加载或绘图。

仅需构建普通 .NET 项目时，读取 `process.dotnet` 库参考：实例命名为小写 `dotnet`，设置一次 `dotnet.workDir`，优先使用 `dotnet("build Hello.csproj -c Release")`，与普通命令行保持一致。数组/多字符串是需要自动转义时的备选；STARTUPINFO 仅放在调用的第 2 个用户参数，不从末尾猜测。CAD 插件优先走上面的统一编译入口，不要求调用者自行管理 SDK 工作目录。

Trust Toolchain Abstractions: CompileCSharp and process.dotnet natively encapsulate .NET SDK auto-discovery and bootstrapping. NEVER manually probe registry/disk for SDK paths.

## 保存与视觉验收

- 先量化验收，再取 PNG 查看标签、遮挡、视野。预览默认保持当前缩放；显式 `zoom="handles"` 投影当前空间实体包围盒并留边距，`zoom="extents"` 缩放全图。导出后使用 UCS→WCS 中心与原高度恢复，检查 viewRestored/cleanupWarning；不在透视或锁定布局视口里自动缩放。
- 写文件前确认完整路径；SaveAs/Save 不代表覆盖授权。用户要求保存时优先新路径，只有已授权才覆盖。不要为“验收”擅自关闭用户工作。
- 要求落盘完整性时，经授权 SaveAs → 关闭该文档 → 重开 → 核对数量/句柄/尺寸。关闭重开后重新绑定 doc，不能提交旧 prepared 任务。
- 当前绘图技能不包含建筑/机械行业规范数据库，不替代专业设计审核；载荷、公差或规范值不能凭空猜测。
