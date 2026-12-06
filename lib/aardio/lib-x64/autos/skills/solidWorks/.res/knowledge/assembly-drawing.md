# 装配体与工程图的最小闭环

## 可执行入口

`../examples/assembly-drawing.aardio` 使用已保存的原生实体零件创建两个引用组件、原生装配体、三视图工程图与 PDF，返回纯数据、文件路径与模型图像。当前示例要求源零件只有一个配置、无未保存修改、未在编辑草图；不静默替用户保存源零件。

```aardio
var config=...;
assert(type(config)=="table","请提供源零件与模板。");
return loadcodex("~/lib/autos/skills/solidWorks/.res/examples/assembly-drawing.aardio",config);
```

配置字段：
- `partPath`：实际 `.SLDPRT` 完整路径；若未打开会通过 `sw.OpenDoc` 打开并保留状态码。
- `assemblyTemplate`、`drawingTemplate`：实际 `.asmdot` / `.drwdot`；缺省使用经过校验的系统默认模板。
- `outputRoot`：其下新建唯一子目录，原生文件基名也唯一。
- `version`：缺省 2025，仅连接已运行实例。

示例成功后保留自己的已保存文档。返回报告的 `assemblyPath/drawingPath/pdfPath` 可用于继续操作；保存或切换配置后应重新 `observe`，而非沿用旧未保存标题凭据。

## 实测重点

1. `AddComponent5` 插入两次同一零件；第二次给定 0.20 m 位置参数。源零件先打开，单配置避免隐含引用配置选择。
2. `GetComponentCount(false)==2`；选中一个组件后 `observe(...,{mass=true})` 仍给整个装配体体积，而非选择子集；选择数仍为 1。
3. `IsEditingSelf()` 判断是否仍在编辑装配体本身。实测此时 `GetEditTargetComponent()` 仍可返回根组件，其模型就是装配体，所以“非空组件”不等于“正在原位编辑零件”。需要具体对象再读 `GetEditTarget()` / `GetEditTargetComponent()`；`observe` 的轻量摘要不替代此上下文检查。
4. `Create3rdAngleViews2(partPath)` 创建三视图。`GetFirstView()` 首项是图纸本身；从下一项开始读取模型视图，核对 `GetReferencedModelName()`、`GetOutline()`。
5. 原生 `SLDASM/SLDDRW` 保存和 PDF 导出分别检查布尔值、错误码和警告码，不能合并丢弃状态。
6. 工程图没有模型质量属性，`massState="not-applicable"`；图纸草图可能让 `hasActiveSketch=true`，但没有 `editingSketch` 字段。
7. 验证视图引用与非空范围比凭截图猜“矩形里有没有模型”更可靠。简单长方体三视图本来就是矩形轮廓。

## 明确不代表什么

- 两个组件**不等于完成配合约束**；示例不保证装配定位/自由度/干涉满足工程要求。
- 三视图 + PDF **不等于生产图**；没有自动完成尺寸、公差、基准、材料、BOM 或标题栏审核。
- 未把轻化、大型设计审阅、压缩组件、多配置、虚拟组件、跨文件引用重定位/打包、装配体嵌套遍历归入已验证范围。遇到这些任务先实测具体 API，不“全部解析/全部取消压缩”清场。
- 输出装配体与工程图引用源零件的实际路径；迁移文件要保持依赖或使用合适的打包方案，不能只交付 SLDASM/SLDDRW 两个文件。

更广泛 API 查对应版本官方 Help。优先从本机 `com.sldWorks` 库参考与 `~/docs/library/com/sldWorks/documents.md` 开始，不重新发明 Open/Save 管理。
