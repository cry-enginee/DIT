# 有限状态快照与差异（0.7.0）

## 目的与边界

回答“这次改了哪些观察对象、哪些已覆盖字段”“需要保护的对象是否也变了”。这是显式观察，不是整个 Blender 文件的等价证明，也不是事务、自动回滚或锁。固定构图尚未加入，本版 preview 仍然自动取景。

**范围应包含目标部件和需要保护的周边对象**。仅观察目标不能证明范围外未误改。使用 names 或 collection 必选其一；集合及对象必须位于当前场景。不默认扫描全场景，也不自动进入/退出编辑模式。

## 接口

```aardio
import autos.skills.blender;
import JSON;
var b=autos.skills.blender;
var c,err,detail=b.connect();
if(!c) return {error=err;detail=detail};
var before,err,detail=b.snapshot(c,{
    collection="Chair";
    meshHash=true;
    nodeHash=true;
});
c.close();
if(!before) return {error=err;detail=detail};
// 使用自己的新文件名，避免覆盖需要保留的基线。
JSON.save("/chair-before.json",before,true);
return before.coverage;
```

修改后使用同一范围和相同 hash 选项再次捕获；调用 `b.diff(before,after)`。diff 是纯 aardio 本地运算，不启动 Python 或 Blender，不修改输入。跨工具/线程保存为 JSON 文本或文件，然后 JSON.parse/load；不要用 table.tostring 或直接跨线程的表代替原始 JSON，它们可能丢失 null 数组长度等元信息。

### snapshot 选项

|选项|默认/范围|
|---|---|
|names / collection|非空精确名称数组 / 精确集合名，二选一；names 最多1000个|
|includeChildren|true，额外包含当前场景中的对象后代；集合始终包含子集合成员|
|limit|200，1–1000，超过截断；不创建完整对象状态再截断|
|meshHash / nodeHash|均 false；按需启用，哈希在数据源端计算，不传完整几何|
|maxMeshElements|1000000，1–10000000；本次捕获累计基础顶点+边+面角+面数，共享网格只计算一次|
|maxNodes|1000，1–10000；本次捕获含嵌套组，重复节点树只计算一次；组深度最多8、单树连接最多20000|
|maxBytes|2097152，65536–4194304；保守按ASCII转义后的JSON字节计。对象记录停止后标明截断；连范围/覆盖元数据也装不下则明确失败|
|timeoutMs|省略沿用客户端期限；临时覆盖后恢复。超时不是取消，不自动重试|

RNA字段/数组/槽等通常最多256项，字符串最多4096字符，超过写入 coverage.issues；这些固定限制不是完整 RNA 序列化承诺。

### 覆盖内容

- 名称/类型、父对象与父类型/骨骼名、原始局部变换、matrixWorld/matrixBasis/matrixParentInverse、所属集合、常用显示/隐藏状态、数据块与集合实例引用。
- 修改器/约束的简单可写 RNA 值、ID引用、顺序；几何节点修改器输入同时支持新 typed RNA 接口和旧 IDProperties 路径。
- 材质槽/引用、diffuse_color、metallic、roughness、use_nodes；轻量模式**不会**以这些值代表实际 BSDF 节点颜色。
- `meshHash=true`：原始基础坐标、边端点、面角索引、面区间、面材质索引、平滑面/锐边，分别给出SHA256。**不涵盖UV/色彩/自定义属性、权重、形态键、自定义法线或求值后的结果**。
- `nodeHash=true`：材质树/几何节点组的简单 RNA 参数、ID引用、输入输出默认值、连接、嵌套组。忽略布局/标签等UI；color ramp、复杂嵌套非ID RNA等未覆盖内容明确产生 issues。节点哈希只定位到树/材料/修改器，不返回具体哪个节点值变化。
- Light/Camera仅少量常用参数。其他非网格几何类型标记未完整覆盖。
- 不扫描范围外对象、集合实例内部、场景/世界/渲染设置、动画/驱动器/模拟、外部贴图文件内容或全部自定义属性。完整边界看 `coverage.excluded`。

## 差异语义

`b.diff(before,after,{match="identity";tolerance=0.000001;maxChanges=200})`

- 默认按同一 Blender 运行期的 `ID.session_uid` 匹配。重命名归入 changed；同名替换不当成原对象。运行期标识仅驻留Python模块，不向模型写UUID，不安装监听器。
- 不同进程默认返回不可确认，不偷偷按名匹配。磁盘回读用显式 `match="name"`：按库路径+对象名，忽略内存身份；这不证明对象身份持久化，也不能自动识别重命名。
- tolerance 是0–0.01的绝对数值容差，默认1e-6，可设0；不先四舍五入。所有哈希精确比较，不使用该容差。
- added/removed 是**加入/离开观察范围**，不保证数据块被创建/销毁。双方范围、场景、版本、视图层、特征必须可比，且成员未截断/缺失，才给出确定的成员变化；否则放入 unmatchedBefore/After。
- changed 包含 beforeName/afterName、fieldCount、fields；fields.path 使用对象 state 内的 JSON Pointer（数组从0开始）。kind=value 表示值变化，kind=arrayLength 表示该数组长度变化。
- unchanged 只表示该对象已覆盖字段未见差异；不完整且未发现差异的对象归入 unverified。
- `status="different"`：已观察到差异，即使另有未知部分。`status="inconclusive"`：未观察到差异但证据不完整/不可比。`status="equal"`：仅在已声明覆盖和容差内相等。
- **判断已覆盖状态一致请检查 equalWithinCoverage，而不是只看 changed 为空。** 同时确认 features/excluded 满足当前任务。
- maxChanges=200（最高2000）仅限制字段明细，仍统计并保留对象级变化。审核允许字段清单时还须检查 fieldsTruncated，不能把缺失明细当成允许。

## 写入前检查

执行前再次 snapshot/diff，若 `equalWithinCoverage` 不为 true，应停止并重新观察，不覆盖用户插入的编辑。两次 RPC 之间仍有时间窗口：关键写入应在**同一次 c.exec 内**先断言对象身份、当前值等前置条件，再做写入。这个做法不提供自动回滚；后半段异常仍可能已经部分执行。

例如将需要保护的当前值作为 args 传入，而不是直接拼接 Python：

```aardio
var code=/*
import bpy
obj=bpy.data.objects[args['name']]
assert str(obj.session_uid)==args['identity'], 'Target was replaced'
assert abs(obj.location.z-args['oldZ'])<1e-7, 'Target changed'
obj.location.z=args['newZ']
result=True
*/;
```

破坏性操作先另存 .blend 检查点。snapshot JSON 无法恢复几何，diff 不自动调用全局 Undo。错误/超时后不重放，先重连观察后置状态。

## 验收范围

本阶段完成真实后台状态采集、纯本地差异、专用会话模拟插入编辑后的拒绝写入、保留对象身份的局部修改、跨连接与独立保存回读测试。没有新增GPU/视觉/固定构图验收声明。
