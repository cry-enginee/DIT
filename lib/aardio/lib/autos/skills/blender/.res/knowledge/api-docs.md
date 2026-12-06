# Blender API 检索：apiSearch / apiDescribe / apiIndex

## 何时查

- 写陌生或版本敏感的 bpy 代码前先查：节点插槽名、枚举值、算子参数、5.x 改名/弃用。熟悉且稳定的 API 不必逐个查。
- 遇到 `AttributeError`/`KeyError`/`TypeError`：先 `apiDescribe` 出错的路径，看 `detail.candidates` 再改，不凭记忆猜新名。
- 只读当前场景的真实状态（节点实际插槽、动态枚举、修改器类型化输入、插件注册的类型）用 `client=c`。

## 索引

- 全部来自本机 Blender 自身反射：`_rna_info`（RNA 类型/属性/函数）、`bpy.ops`、官方文档生成器同一套 Python 模块（bmesh、mathutils、gpu、bpy_extras、bpy.app…）的 docstring、节点逐类实例化、`_rna_manual_reference` 手册映射。不下载文档，无向量/RAG；sqlite FTS5 只做关键词检索。
- 按 blender.exe（路径+大小+修改时间）缓存于 `%LOCALAPPDATA%\aardio\autos\blender\api\<版本>-<hash>\api.db`。首次查询或 Blender 变化时自动用后台工厂进程构建（5.2.1 实测约 12 秒，不碰 GUI 会话），之后离线查询、不启动 Blender。`client=c` 时按该会话的 `bpy.app.binary_path` 选索引。
- 5.2.1 实测：1865 RNA 类型、10359 属性、3013 RNA 函数、2499 算子、555 节点类（另 15 个抽象基类/遗留类无法实例化，写入 coverage）、2568 插槽、约 9000 枚举项、98 个上下文成员，共 3.2 万条。

```aardio
import autos.skills.blender;
var b = autos.skills.blender;
var hits = b.apiSearch("principled base color");             // {results=[{path,kind,sig,summary}]}
var r,err,detail = b.apiDescribe("ShaderNodeMix.inputs['A_Color']");
if(!r) return {err=err;candidates=detail.candidates;same=detail.sameNameElsewhere};
return {sig=r.sig;enabledWhen=r.data.enabledWhen;url=r.url};
```

- `apiSearch(query,{kind;prefix;limit})`：kind 为 type/node/module/op/func/prop/socket/enum（可数组）；prefix 如 `bpy.types.Object`。单个标识符优先完全匹配，`bpy.data.objects.new` 这类路径直接解析到规范条目。
- `apiDescribe(path,{members=false;tree;client})`：类型/节点默认列出自身成员（sig+摘要）与按基类分组的继承成员名。
- `apiIndex({rebuild;build=false})`：返回目录、计数和 `coverage`（含 `limits` 已知局限）。

## 路径写法

| 写法 | 示例 |
|---|---|
| RNA 类型/成员（短写可省 `bpy.types.`，继承成员自动查基类并标 `inheritedFrom`） | `Object.location`、`bpy.types.Object.name`→`ID.name` |
| 属性路径（沿 pointer/collection 类型解析） | `bpy.data.objects.new`→`BlendDataObjects.new`，`C.object.modifiers.new`，`scene.node_tree`（小写根按类型名解释） |
| 算子及参数 | `bpy.ops.mesh.primitive_cube_add`、`mesh.primitive_cube_add.size`、带括号调用也可 |
| 模块成员 | `bmesh.ops.bevel`、`mathutils.Vector.cross`、`bpy.app.version`、`bpy.types.bpy_prop_collection.foreach_get` |
| 上下文成员 | `bpy.context.selected_objects`（官方 5.2 文档生成器的 context_type_map；可用性取决于编辑器） |
| 节点、插槽、枚举项 | `ShaderNodeBsdfPrincipled` 或标签 `Principled BSDF`；`X.inputs['Base Color']`/`X.outputs.Result`/`X.inputs[2]`；`RenderSettings.engine['CYCLES']` |

## 结果要点

- 通用：`path`、`kind`、`sig`、`summary`、`url`（版本化 API 参考）、`manual`（用户手册），`data` 为全文。
- 属性：`type`、`hint`、`default`、`min/max/softMin/softMax`、`subtype/unit`、`array`、`enumItems`、`flags`（readonly/animatable…）、`deprecated{note,since,removal}`；动态枚举另有 `liveItems`/`liveFrom` 或 `itemsByTree`（类级 `enum_items` 往往不全，如 engine 只列 BLENDER_EEVEE）。
- 函数/算子：`args`/`returns` 为完整属性记录；Python 实现的算子有 `source{file,path,line}` 可直接读源码，C 实现为 `native`。
- 节点 `data.node`：`label`、`trees`/`primaryTree`、默认 `inputs/outputs`（identifier、name、type、enabled、default、实测 min/max、shape、structure、description）、`variants`（每个枚举/布尔属性单独切换后的插槽布局分组）、`enumLive`、`initial`、`otherTrees`（其他树类型下不同则给出差异，`describe(...,{tree="GeometryNodeTree"})` 取 treeView）、`dynamicItems`、`groupNode`。节点成员列表省略每个节点类都重复的 `is_registered_node_type/input_template/output_template`（仍可直接 describe）。
- 节点属性的类级 RNA `default` 可能不是 `nodes.new()` 后的实际值（节点 init 会覆盖）：此时 sig 末尾带 `(nodes.new: "3D")`，`data.initial` 为实际初值。5.2.1 共 81 处，如 Noise `noise_dimensions` '1D'→'3D'、`noise_type`→'FBM'，Compare `operation` 'EQUAL'→'GREATER_THAN'。依赖某个模式时显式赋值。
- 插槽：`enabledWhen{属性:[值]}`、`typeWhen`、`labelWhen`（如 Math 第二输入在 POWER 下标签为 Exponent）、`variantOnly`（只在某些模式出现）。
- 查不到：返回 `null,err,detail`；`detail.candidates`（同类成员/插槽/枚举/参数的近似名）、`typeMembers`（类型连同基类不超过 40 个成员时列出全部成员名，如 CollectionObject 只有 `light_linking`）、`sameNameElsewhere`（同名成员在别的类型上，如 `node_tree` 在 Material/World…）、`globalCandidates`、集合误用时的 `hint/elementCandidates`。候选都不像时先看 typeMembers。
- 插槽多半没有 tooltip（如 Principled 的 `Thin Wall`），语义看条目的 `manual` 链接或发行说明。

## 实时会话 client=c（只读）

- `bpy.data`/`bpy.context`/`C`/`D` 路径：返回 `live`（RNA 类型、各属性当前值、集合前 N 项、实例上的动态枚举项；节点给实际插槽启用/连接/值；节点树给节点列表与接口项；值属性给 `items`）。同时附静态条目。
- 只做 getattr/下标，不调用函数（遇到方法返回 `kind="callable"`）；动态枚举用一个被拒绝的非法值读取，转换阶段即失败，不写入、不触发更新；`bpy.context` 在找到 VIEW_3D 时用 `temp_override` 读取屏幕上下文。已实测前后 `is_dirty`、数据块计数、选择、引擎不变。
- 静态索引没有的会话注册类型/算子（插件）用 `bpy.types.X`、`bpy.ops.mod.op` 直接 live 查询（`origin="live"`）。键不存在时给 `available`/`similar`。
- 几何节点修改器输入（5.x 类型化）：`mod.properties.inputs.<接口 identifier>`，其中 `.value`、`.type`（VALUE/ATTRIBUTE）、`.attribute_name`。live 查询 `...modifiers['X'].properties.inputs` 时每个 `Socket_N` 带 `interfaceName`、`socketType` 和实际 `value`（ATTRIBUTE 输入另有 `inputType/attributeName`）；单个 `Socket_N` 返回 `interfaceSocket`。脚本里按名称取：`{it.name: it.identifier for it in md.node_group.interface.items_tree if it.item_type == 'SOCKET' and it.in_out == 'INPUT'}`。

## 5.2.1 已实测的易错点

- 插槽字符串键按**名称**查找：同名插槽返回当前启用的那个（Mix 在 RGBA 下 `inputs['A']`→`A_Color`）；identifier 不能当键（`inputs['A_Color']` KeyError），旧名一般也不行（Principled `Specular`/`Emission` KeyError），个别兼容名保留（Noise `outputs['Fac']`）。按 identifier 取用 `next(s for s in node.inputs if s.identifier == 'A_Color')`。
- `Material.use_nodes` 5.0 起弃用（读恒为 True，计划 6.0 移除）；`scene.node_tree` 已无，合成节点树为 `scene.compositing_node_group`。
- `NodeTreeInterface.new_socket(socket_type=...)` 的合法值随树类型变化，见 `argItems`。
- `links.new` 的 RNA 参数名为 input/output，惯用 `links.new(上游输出插槽, 下游输入插槽)` 已实测可用。
- `bpy.data.materials.new()` 已自带 Principled BSDF + Material Output，直接取节点即可。
- Principled 5.2 新增 `Thin Wall`：开启后 `Subsurface Weight` 变为漫透射（布灯罩、乳白玻璃），`Transmission Weight` 变为薄玻璃；glTF 无对应扩展。
- Math 节点三个输入都叫 `Value`，按下标 `inputs[0..2]` 取；`ARCTAN2` 为 atan2(inputs[0], inputs[1])，即 (Y, X)。
- `Light.energy` 只在子类（PointLight/AreaLight/SpotLight/SunLight）上；色温用 `use_temperature` + `temperature`。
- 灯光/阴影链接：`light_obj.light_linking.receiver_collection` / `blocker_collection`；集合内各项用 `coll.collection_objects[i].light_linking.link_state = 'EXCLUDE'` 设置，CollectionObject 没有 `.object`，顺序与 `coll.objects` 相同。
- Screw 修改器 `merge_threshold` 默认 0.01（10 mm），离轴比它近的轮廓点都会被合并，小零件设成约 1e-5。

## 索引答不了时

- 多个属性组合下的插槽可用性（索引只做单属性切换）、具体业务效果：在独立后台进程或专用测试会话的临时节点树里实测，不在用户会话里建临时数据（会留下数据并可能改变未保存状态）：

```python
tree = bpy.data.node_groups.new('__AA_API_PROBE', 'GeometryNodeTree')
try:
    node = tree.nodes.new(args['nodeType'])
    for k, v in args.get('settings', {}).items():
        setattr(node, k, v)
    result = [[s.identifier, s.name, s.bl_idname, s.enabled] for s in node.inputs]
finally:
    bpy.data.node_groups.remove(tree)
```

- `poll()` 只回答当前上下文能否运行，不代替业务判断；不为探索执行破坏性算子。优先直接读写 `bpy.data`；必须用 `bpy.ops` 时确认 mode、active、selection，界面相关的 window/screen/area 必须属于同一有效窗口，用 `temp_override`。
- traceback 定位后先定点回读再修复，已有副作用不会自动撤销，不重复生成对象。
- 概念、算法、迁移说明等索引之外的内容才搜官方手册/发行说明；条目自带的 `url`/`manual` 是给人看的链接（docs.blender.org 对脚本请求常返回 Cloudflare 质询）。
