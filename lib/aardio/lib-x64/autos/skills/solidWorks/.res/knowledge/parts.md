# 零件：用库助手完成草图→特征→验证，再做小步变更

## 推荐路线：com.sldWorks 建模助手

`com.sldWorks` 已封装并实测了高频建模动作，优先使用它们而不是手写 23/27 个位置参数：

| 动作 | 调用 | 实测要点 |
| --- | --- | --- |
| 新建草图 | `sw.NewSketch(doc,平面特征或{x,y,z},function(sm,doc,sketch){...},"AA_Profile")` | 自动进入/退出，回调报错也退出；用 `IsSame` 找回草图特征，不猜“最后一个草图” |
| 拉伸/切除 | `sw.Extrude(doc,"AA_Profile",{depth=0.02;name="AA_Block"})` / `{cut=true;endCondition="throughAll"}` | 返回 `特征,错误码`；还支持 `midPlane`、`reverse`、`draft`；非活动文档也可执行 |
| 找面 | `sw.GetFaces(doc)` → 按 `normal`/`area`/`box` 挑选，`face.point` 作为 `NewSketch` 目标 | 面索号不是持久引用，每次重新枚举 |
| 草图状态 | `sw.GetSketchInfo(doc,"AA_Profile").fullyDefined` | 3=完全定义；`GetFeatures` 的草图项也带 `constrainedStatusName` |
| 尺寸 | `sw.GetDimensions(doc,"AA_Block")` / `sw.SetDimension(doc,"D1@AA_Block",0.03)` | 值为米/弧度；状态 0 才成功，默认重建并回读 |
| 材料 | `sw.GetMaterials()` → `sw.SetMaterial(doc,name,"solidworks materials.sldmat")` | 材料名本地化（中文库为 `1060 合金`），应用后用质量=体积×密度验证 |
| 属性 | `sw.SetCustomProperty(doc,"Description","...")` / `GetCustomProperties` | GB 模板自带 `SW-Mass@...` 表达式，`resolvedValue` 才是结果 |
| 图像 | `sw.CaptureView(path,doc,960,720,"isometric")` | `view` 参数先切视图再缩放；省略则保持当前视角 |

完整链路实测示例（完全定义矩形 → 20 mm 拉伸 → 顶面通孔 → 材料 → 属性 → 尺寸表 → 厚度改 30 mm → 等轴测 PNG → 保存）：

```aardio
var config=...; // 调用者提供实际模板与输出目录
assert(type(config)=="table");
return loadcodex("~/lib/autos/skills/solidWorks/.res/examples/plate-with-hole.aardio",config);
```

配置：`{version=2025;template=实际prtdot路径;outputRoot=输出根目录;material=可选材料名}`。返回纯数据：`modelPath`、`volumes`、`material`、`dimensions`、`change`、`image`、`properties` 以及完整 `observe` 快照。旧的 20→40 mm 闭环仍在 `examples/closed-loop.aardio`。

草图内加尺寸的关键：`AddDimension2` 在系统选项 **swInputDimValOnCreate（编号 10）** 为 true 时会弹“修改”对话框阻塞自动化；示例先 `sw.SetUserPreferenceToggle(10,false)`，添加后恢复。草图线段/点用 `Select4(false,com.nothing())` 选择，原点用 `sw.SelectByPoint(doc,"EXTSKETCHPOINT",0,0,0,true)`，关系用 `doc.SketchAddConstraints("sgCOINCIDENT")`。

**示例是自动化链路，不是完整机械设计。** 孔的草图没有加尺寸（`underDefined`），生产模型需按设计意图补尺寸、约束、公差与工程验证。

## 配置定向改尺寸（仅用于已生成的 20→40 mm 示例零件）

以下代码已在 2025 实测。参数 `config.identity` 必须来自该示例模型的 `observe` 结果；只操作自己命名的 `AA_Block`，拒绝不同旧尺寸、只读模型或草图编辑状态。不会保存，返回修改后的反馈供下一步决定。

```aardio
import autos.skills.solidWorks;
var config=...;
assert(type(config)=="table" && type(config.identity)=="table","需要上一步的 identity。");
var sk=autos.skills.solidWorks;
var sw,err=com.sldWorks(false);
assert(sw,err);
var doc,message=sk.resolveTarget(sw,config.identity);
assert(doc,message);
var info=sw.GetDocInfo(doc);
assert(info.documentType==1 && !info.readOnly && !info.editingSketch,"当前状态不适合改零件尺寸。");
var key=info.path;
if(!#key) key=info.title;
var before=assert(sk.observe(sw,key,{mass=true;dimensions="AA_Block"}));
assert(before.readOk && math.abs(before.mass.volume-0.00024)<1e-10,"不是预期的示例几何。");
var depth;
for i,item in before.dimensions { if(item.feature=="AA_Block" && item.name=="D1") depth=item; }
assert(depth && !depth.readOnly && !depth.driven,"示例深度不存在或不可驱动。");
assert(math.abs(depth.value-0.04)<1e-10,"预期旧深度应为 40 mm。");
var change,changeError,status=sw.SetDimension(doc,"D1@AA_Block",0.03);
assert(change,changeError);
var after=assert(sk.observe(sw,key,{features=true;mass=true}));
assert(after.readOk && !after.featureScan.truncated && #after.featureScan.issues==0,"变更后诊断未通过。");
assert(after.document.solidBodyCount==1 && math.abs(after.mass.volume-0.00018)<1e-10,"变更后几何不符合预期。");
assert(math.abs(change.after-0.03)<1e-10,"尺寸回读不符。");
return {before=before;after=after;setStatus=change.status;change=change};
```

更一般的修改：先用 `GetDimensions` 看清有哪些尺寸、哪些是从动（`driven`）或只读，再检查方程式、设计表与目标配置，而不是到处套用 `D1@AA_Block`。`SetDimension` 省略配置只改当前配置，`"*"` 改所有配置，也可传配置名数组；实测新增配置（`AddConfiguration2`）会立即变为活动配置，而 `ShowConfiguration2` 在目标已激活时返回 false。不要把单配置示例推广为“所有配置都正确”。

## 几何与选择

- 新空白模板可按 `GetTypeName2()=="RefPlane"` 找基准面；已有模型应明确设计基准，不以枚举顺序代替设计意图。
- 面/边/顶点优先用坐标选择（`SelectByPoint`），不依赖本地化名称；坐标选择与进入草图都不要求文档活动。
- `ClearSelection2(true)` → 精确选择 → 检查返回值 → 一项动作。选择函数失败就停。
- 保存新建特征的 COM 引用仅限本调用；重开/重建/跨线程时按已核对名称（`FindFeature`）重新获取。
- 体积验证只验证特定不变量，不证明孔位、公差或材料正确。按任务加入独立测量，浮点比较使用合适的容差。
- 面上新建草图时，草图坐标系由 SOLIDWORKS 决定；实测顶面（+Z）的草图 x/y 与模型 x/y 一致。其他面方向不确定时先画一个小特征用体积/包围盒核对。

完整参数与更多解释见 `~/docs/library/com/sldWorks/modeling.md`；材料/属性见同目录 `properties.md`；宏方式见 `macros.md`。
