# Blender 运行时定点查询

这些片段是在 `c.exec(code,args)` 内执行的 Python；`bpy` 已可用，以 `result` 返回 JSON。优先复用原生知识，只查当前缺口。运行时 RNA、`__doc__` 是接口说明，不是完整建模教程；`bpy.app.translations` 是界面国际化，不是文档检索。

## 1. 一个属性或操作符

```python
prop = bpy.types.BevelModifier.bl_rna.properties['width']
result = {'identifier': prop.identifier, 'type': prop.type,
          'description': prop.description, 'min': prop.hard_min, 'max': prop.hard_max}
```

```python
op = bpy.ops.mesh.primitive_cube_add
result = {'doc': op.__doc__[:1200], 'poll': op.poll(),
          'parameters': [p.identifier for p in op.get_rna_type().properties
                         if p.identifier != 'rna_type']}
```

- `poll()` 只回答**当前上下文**能否运行，不代替业务条件判断；不要为了探索就执行破坏性 Operator。
- `description` 来自某个 RNA 属性，不是所有 `bpy.types` 对象都有同名顶层字段。
- `enum_items` 可查询枚举，但动态枚举可能依赖上下文。在实测版本中，`render.engine` 的静态枚举读取不完整，而 Workbench 实际可用；不要据一个列表就断言某功能不存在。
- 返回所需的几项描述，必要时用 `dir()` 筛选相关名称；不要无目标地输出整个 bpy 或 `help(bpy)`。

## 2. 当前版本的节点插槽

已存在节点优先直接读取，不创建副本：

```python
material = bpy.data.materials[args['material']]
node = material.node_tree.nodes[args['node']]
result = {'nodeType': node.bl_idname,
          'inputs': [{'name': s.name, 'identifier': s.identifier,
                      'type': s.bl_idname, 'enabled': s.enabled} for s in node.inputs],
          'outputs': [{'name': s.name, 'identifier': s.identifier,
                       'type': s.bl_idname, 'enabled': s.enabled} for s in node.outputs]}
```

尚无节点时，用临时节点树做最小查询，并清理：

```python
tree = bpy.data.node_groups.new('__AA_API_PROBE', 'GeometryNodeTree')
try:
    node = tree.nodes.new(args['nodeType'])  # 例如 GeometryNodeMeshLine
    result = [{'name': s.name, 'identifier': s.identifier,
               'type': s.bl_idname, 'enabled': s.enabled} for s in node.inputs]
finally:
    bpy.data.node_groups.remove(tree)
```

不同节点模式可启用不同插槽；先设置该模式，再读取实际插槽，不死记数组位置。ShaderNode 使用 ShaderNodeTree 等匹配的树类型。临时树查询只是接口探测，不验证完整节点图的业务效果。

## 3. 数据、上下文与反馈

- 优先直接读写 `bpy.data`；确实需要 `bpy.ops` 时，确认 mode、active、selection 和 Operator 的 poll 条件。
- 界面操作的 window、screen、area 必须属于同一个有效窗口；不要长期缓存已关闭区域，不假设用户始终停留在某个编辑器。
- Python traceback 可用于定位版本或上下文错误，但已有副作用不会自动撤销。先定点回读再修复，不重复生成对象。
- 概念、算法、复杂版本迁移：定点搜索官方手册/API/发行说明。不要把一次接口问题升级成本地文档/RAG建设。

本文件前三类查询链路已在本机 Blender 5.2.1 LTS 实测；以后以当前运行实例为准，不把该版本号当成固定要求。
