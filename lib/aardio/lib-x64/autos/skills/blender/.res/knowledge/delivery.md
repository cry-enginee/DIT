# Blender 产品材质、灯光、保存与 GLB 交付

## 最短可靠路径

定向观察 → 必要保护与编辑 → 小图审查 → 保存母版并正式出图 → 按需导出与独立验收。

已通过的几何不为材质任务重做灰模；不每个项目重跑安装、GPU诊断、三种截图和桥接测试。工具实现变更才做对应回归，作品仍保留与其交付有关的尺寸、资源、保存、导出与视觉检查。合格画面不必强行制造修改；只复审新图/改变部分。

## 产品与棚拍分离

- 用明确的产品集合（例如Product）容纳部件和必要父级；地面、测试标记、相机、灯光另放Studio/Reference集合。导出按集合或精确对象清单，不依赖用户当前选择。
- 明确单位、轴向和实测世界尺寸。glTF使用米；单位显示、父级缩放、求值后的包围范围要一并检查，不能只改界面单位或盲目乘100。没有获准尺寸时不因美观自行缩放产品。
- 保留可编辑网格和修改器；允许的材质/UV/集合变化预先列清。实例、骨骼、动画、形态键、模拟、负缩放等复杂情况另按目标格式核对，不以静态网格范例覆盖所有资产。
- 本机资源路径不能写成跨机可用保证。母版检查贴图/字体/链接库/视频/缓存等依赖，按许可与体积打包或随项目复制；GLB也须实际检查images/buffers及外部URI，不因扩展名为.glb就认定自包含。

## 材质与灯光：固定比较条件

- `material.diffuse_color`只够视口显示，不能代替Eevee/Cycles的节点材质。设置真实Principled BSDF的Base Color；新建简单校准材质可同时设置diffuse_color，避免灰模有颜色而正式渲染变灰。
- 需要GLB时优先标准PBR链：UV → Image Texture → Principled BSDF → Material Output。图片Base Color使用合适的颜色空间（常见PNG/JPEG为sRGB）；粗糙度/金属度/法线等数据图用Non-Color，法线图经Normal Map节点。不要假定任意程序节点/混合着色器会自动转换或烘焙。
- glTF的金属度/粗糙度共图约定是B/G通道；只在确实使用此共图时按该连接，不将所有贴图盲目套用同一规则。图片、UV、节点连接和导出值要分别核对。
- metallic描述可见表面：木材和覆盖完整的喷粉涂层可用0，裸露金属另按表现设置；别因底材是金属就给漆面机械地设1。数值是资产方案，不是通用材质预设。
- 材质前后图应固定真实相机、灯光、曝光、色彩管理及输出尺寸；固定framing仅保护几何预览，不锁这些渲染条件。用少量主/补/轮廓光建立层次，检查接地、边缘分离、纹理方向和高光，不将具体灯距/功率做成公共API。
- 小图足够判断时不升采样反复渲染；几何/材质/灯光确定后再从已保存母版生成正式图。不同查看器的环境光、色调映射等会影响结果，导出材质正确不保证与Blender逐像素一致。

## 灯具/发光产品与曝光诊断（TERRA/02 实测）

- 点灯效果放在 Studio 的灯光里（如灯泡位置的点光，半径取灯泡大小），产品材质保持关灯时的物理参数，GLB 才与母版一致。
- **灯罩“怎么加功率都不亮”**：灯泡玻璃壳挡住内部点光的阴影射线，灯罩只能收到穿过玻璃的间接光，被 Cycles `sample_clamp_indirect`（默认 10）截断，320→700 W 画面完全不变。给灯设 `light_linking.blocker_collection`（EXCLUDE 玻璃），之后 6 W 即足；罩内支架在灯罩上的细投影同样可排除。主光对灯罩用 `receiver_collection` 排除，相当于摄影棚旗板。以上都只改 Studio 灯光，产品不动。
- **画面发灰、对比低**：先量化再调——全图亮度 1%/50%/99% 分位数，加 `bpy_extras.object_utils.world_to_camera_view` 投影关键点后在 PNG 上采样。曾整体过曝约 1.5 档（分位数 154–221），全画面落在 AgX 肩部，此时换背景反照率、加功率几乎无效；先降曝光（再按需 `AgX - Medium High Contrast`）。
- 薄布灯罩/乳白灯泡：Principled `Thin Wall` + `Subsurface Weight`（布 0.6–0.8，乳白玻璃 1.0），可加少量 `Subsurface Anisotropy`；GLB 中退化为不透光布面。
- 相机外放一块对相机不可见的黑卡（`visible_camera=False`），给釉面和金属提供暗部反射，立体感明显变好。
- 视觉审查能发现真问题（上面两项都是它先指出的），但“不够亮/发灰”这类结论要用数值验证根因，别凭描述反复加灯。

## 有限snapshot之外补什么

只保护本次修改目标及需保护的周边，meshHash/nodeHash按风险开启。snapshot不是全场景审计：UV、外部图像字节、图片节点texture_mapping/color_mapping/image_user等可能不在完整覆盖中；coverage.complete=false时不能靠changed为空判断没误改。

针对产品任务补少量见证：
- 几何未获准改动：对象/网格身份、局部/世界矩阵、关键修改器，必要时基础网格指纹；记录允许新增父级或UV变化。
- 图片材质：图像资源/打包状态、实际PNG或嵌入内容hash、目标UV、纹理节点到BSDF的连接、PBR参数及颜色空间。
- GLB回读：按名称对应的求值世界几何、实际尺寸、部件/三角形数、材质槽与贴图。导出三角化/拆顶点/重建数据块是正常可能变化，不强求基础顶点数、session_uid或内存身份与母版相同。

写入前重新检查，关键断言与修改在同一次c.exec中；发现用户插入编辑就停止。没有事务/锁/自动Undo。视觉上的“似乎断连”要用求值几何确认，包围盒重叠也不等于实际接触；承托连续或网格闭合不是承重/制造认证。

## 保存母版、独立回读并出图

```aardio
import autos.skills.blender;
var b=autos.skills.blender;
var c,err,detail=b.connect();
if(!c) return {error=err;detail=detail};
var path=io.fullpath("/deliverables/model-v2.blend");
io.createDir(io.splitpath(path).dir);
var code=/*
import bpy
from pathlib import Path
path=Path(args['path'])
assert not path.exists(), '另选版本名，不自动覆盖已有母版'
status=bpy.ops.wm.save_as_mainfile(filepath=str(path))
assert 'FINISHED' in status
result={'path':bpy.data.filepath,'objects':len(bpy.context.scene.objects)}
*/;
var saved,err,detail=c.exec(code,{path=path});
c.close();
return {saved=saved;error=err;detail=detail};
```

路径通过args传入，不拼进Python字面量。保存出错/超时先观察是否已写入，不自动重放；即时is_dirty也不能单独证明写盘失败。c.close只断开，c.quit不保存。

- 正式交付：`process.blender.exec(code,{blendFile=path;args=...})`（或 execfile，0.2.1 起支持 args，脚本用全局变量 `args`）独立加载已保存母版，检查关键对象、求值尺寸、资源，再在该进程执行实际相机渲染，一次读盘完成两项验收。不需要再对同一文件重复渲染。后台进程默认工厂配置，GPU 需在脚本里设 `preferences.addons['cycles'].preferences.compute_device_type` 并启用设备（只影响本进程）。
- 产品脚本存成文件（如 `scripts/01_geometry.py`），会话里 `c.exec(string.load(path),args)`，后台 `execfile(path,{args})`：可复现，也避开 aardio 字符串转义。
- 交互草稿：技能renderBackground先libraries.write场景快照（绝对资源路径），再独立渲染；它不保存前台当前文件，不自动打包/烘焙。源engine/device默认继承，不强制CPU；显式Cycles GPU后端只影响本次后台，不保存偏好。
- 同一次工具调用立即finishRender(job)排空管道，长任务可整个放async。原生process.popen.readAll的返回值1已合并stdout/stderr，别重复拼接；空值用string.concat或默认空串。检查退出码并保留logPath，错误后不自动重渲染。
- 渲染副本的Compositor File Output静音以避免额外路径写入，Composite保留；直接编写后台渲染脚本也应检查潜在额外输出。
- 前台截图/preview会占用主线程；独立后台也可能争用GPU，不承诺完全不卡界面。

## GLB导出核心片段（按需复用，不新增公共API）

下列kwargs源于已实际导出并独立回读的静态产品案例。这个片段是导出步骤，不是完整验收；0.8.1维护仅补做编译及前置检查桩测试，没有重跑渲染或GLB导出。

推荐在加载已保存母版的独立后台执行，避免用户在导出期间改动前台。也可经c.exec使用；args包含绝对path、collection及预期names（包括必要父级Empty）。在后台脚本中用JSON安全注入同样的args。这里只接受已核对的静态Mesh/普通Empty；源修改器是否适合导出应用须事先决定。

```python
import bpy
from pathlib import Path
path = Path(args['path'])
assert path.is_absolute() and path.suffix.lower() == '.glb'
assert not path.exists(), '已有文件不自动覆盖'
assert bpy.context.mode == 'OBJECT'
collection = bpy.data.collections.get(args['collection'])
assert collection is not None, '目标集合不存在'
objects = list(collection.all_objects)
assert any(o.type == 'MESH' for o in objects), '产品无网格'
assert all(o.type in {'MESH', 'EMPTY'} and o.instance_type == 'NONE' for o in objects)
assert all(o.name in bpy.context.scene.objects for o in objects)
assert {o.name for o in objects} == set(args['names']), '导出范围已变化'
kwargs = dict(
    filepath=str(path), check_existing=False, export_format='GLB',
    collection=args['collection'], use_active_scene=True, use_selection=False,
    export_apply=True, export_yup=True, export_materials='EXPORT',
    export_texcoords=True, export_normals=True, export_animations=False,
    export_cameras=False, export_lights=False, export_extras=False,
    export_draco_mesh_compression_enable=False,
    export_meshopt_compression_enable=False, will_save_settings=False)
props = bpy.ops.export_scene.gltf.get_rna_type().properties
assert all(k in props for k in kwargs), '当前导出器参数有差异，请核对RNA，不静默丢选项'
path.parent.mkdir(parents=True, exist_ok=True)
status = bpy.ops.export_scene.gltf(**kwargs)
assert 'FINISHED' in status
result = {'path':str(path), 'bytes':path.stat().st_size}
```

export_apply应用到导出求值结果，不要对可编辑母版调用modifier_apply；仍须按任务核对导出前后源数据。这里关闭相机、灯光、动画及压缩，意在减少静态产品的依赖，不代表所有任务应禁用它们。精确参数依目标Blender的RNA核对，不复制过时签名或静默跳过不支持的选项。

TERRA/02 补充（5.2.1 实测）：
- 有法线贴图时加 `export_tangents=True`，否则 Validator 警告 `MESH_PRIMITIVE_GENERATED_TANGENT_SPACE`。
- export_apply 会求值 Screw 与几何节点（含节点里的 Set Material）。几何节点 Store Named Attribute 写的点颜色（FLOAT_COLOR/POINT），材质里经 Color Attribute 接 Base Color，导出为 `COLOR_0`；同一网格中不用它的材质，其图元由导出器写全白 `COLOR_0`，不会被染色。
- 只导出部分对象（如排除棚拍用的长电线）：后台进程中 `select_set` 后 `use_selection=True`。
- 同一进程导出后用 `read_factory_settings(use_empty=True)` 清场再导入回读时，之前的 RNA 引用全部失效，名字等需先存下。

## 分层验收：每层只回答自己的问题

| 层次 | 检查 | 不能替代 |
|---|---|---|
| 文件/规范 | Khronos glTF Validator；记录版本、退出码、errors/warnings/infos | 尺寸、产品范围或外观正确性 |
| 导出内容 | 产品节点、材质/PBR、嵌入图像/buffer、外部URI、必要扩展 | 源场景是否误改 |
| 独立导入 | 空场景导入GLB，按名称检查世界几何/尺寸/材质/UV/贴图 | 持久对象身份或所有目标引擎兼容性 |
| 视觉对照 | 导入后只追加Studio/World，不追加原产品；相同相机/灯光/曝光出图 | 数值精度、规范符合性 |
| 目标查看器 | 有明确Web/游戏/AR目标时实测加载、尺度和相关功能 | 不能由Blender回读自动推定通过 |

- 已有官方Validator可复用本机CLI，无需为它安装Node/Dart或MCP；没有就按任务选择官方发布包/浏览器工具，不加入技能强依赖。默认资源检查须保留。退出码0不代表0警告，要读报告；Infos说明用途，不应为了清零随意删UV或改模型。
- GLB可包含外部引用，交付单文件资产须检查确实自包含。图片在导出时可能重编码，字节hash只在明确无需转换时要求相同；否则比较解码内容和必要属性。实例等资产按目标语义统计部件，不将“8件/1504三角形”等案例数字写成通用指标。
- 实际看图后另记视觉审查结论并绑定文件版本/hash；不要把checkImage.sampleOnly或visualVerified=false改写成通过。OCR回退不算视觉审查。
- 日常交付保留母版、导出件、关键图片和一份简短摘要；复杂可恢复任务再用HANDOFF。无需另造任务平台、全能烘焙器或全JSON审计库。

## 已验证经验与依据

2026-09-13的OAK/01案例验证了产品/Studio分离、两种PBR材质、图片木纹、求值修改器导出、GLB内嵌PNG、官方Validator零错误/零警告、空场景独立导入及同棚拍视觉复核；当时使用Blender 5.2.1。案例报告留在项目内，不作为安装依赖，不把案例尺寸/灯光/木纹算法固化到库。目标Web/AR查看器没有因此自动验收。

2026-10-06 的 TERRA/02 陶瓷台灯案例另外验证了：车削轮廓+几何节点凹槽、点颜色釉色→COLOR_0、生成布纹贴图+切线、Poly Haven HDRI 打光、灯内光与灯光/阴影链接、Validator 0/0/0/0、独立导入三角面与包围盒完全一致。

- 官方Blender Manual：glTF 2.0，Materials / Metallic and Roughness / Textures / Export。参考地址：https://docs.blender.org/manual/en/latest/addons/import_export/scene_gltf2.html （在线版本随发布变更，参数以目标运行时RNA为准）。
- Khronos glTF 2.0 Specification：材质、单位、图像及GLB容器。https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html
- Khronos glTF-Validator README：校验范围与CLI报告。https://github.com/KhronosGroup/glTF-Validator
- 案例实际导出kwargs与资源见证来自产品项目的export_product.py/asset_manifest.py；不引入第三方下载/上传工作流。
