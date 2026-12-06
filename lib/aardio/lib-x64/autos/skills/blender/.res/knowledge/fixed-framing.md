# 固定构图与前后对照（0.8.0）

## 现成入口

```aardio
import autos.skills.blender;
import JSON;
var b=autos.skills.blender;
var c,err,detail=b.connect();
if(!c) return {error=err;detail=detail};
var first,err,detail=b.preview(c,{
    collection="Chair";views=["front","right","iso"];size=640;margin=0.2;
});
c.close();
if(!first) return {error=err;detail=detail};
// 选定一个新的基准路径；不要覆盖还需要用于对照的旧基准。
JSON.save("/chair-framing.json",first.framing,true);
return first;
```

完成有前置检查的局部修改后，另一次调用中：

```aardio
import autos.skills.blender;
import JSON;
var b=autos.skills.blender;
var framing,err=JSON.load("/chair-framing.json");
if(!framing) return {error=err};
var c,err,detail=b.connect();
if(!c) return {error=err;detail=detail};
var second,err,detail=b.preview(c,{
    collection="Chair";framing=framing;
});
c.close();
return {preview=second;error=err;detail=detail};
```

不传framing（或传null）仍为自动取景，每次返回新的参考；传入合法token则是固定模式。可跨工具、跨会话及独立打开.blend复用，只要场景使用相同世界坐标。无需重连时直接用 `framing=first.framing`。

## 锁定什么

`framing.schema="autos.blender.preview.framing/1"`，是有界JSON数据，不包含会话、口令或执行代码：

- `referenceBoundsWorld`：第一次求值几何的世界参考包围盒，不是本次模型包围盒。
- `originWorld`、`normalization`：世界坐标变为临时预览坐标的固定平移与均匀缩放，`pPreview=(pWorld-originWorld)*normalization`。仅作用于临时副本。
- `views`：1–6个有序视角，每个包含view、matrixWorld（预览坐标中的相机矩阵）、orthoScale、clipStart、clipEnd、sensorFit和shift。
- `projection="ORTHO"`；v1固定AUTO sensor fit与零shift。
- `resolution=[size,size]`、`pixelAspect=[1,1]`，输出百分比为100。每视角可有不同正交尺度；固定的含义是“同一视角前后相同”，不是三视图间同一尺度。
- `margin`：原来用于自动取景的边距参数，固定后不重新计算边距。

请按原样保存/复用，不手改字段、不将显示用的6位小数frame/boundsWorld反推成token。保存相机实际参数时不使用显示舍入；跨语言JSON和Blender内部浮点数仍有正常精度误差，不承诺逐位浮点或PNG字节一致。

固定模式省略views/size/margin则继承；显式传入必须与token完全一致（views顺序也相同），否则报错。无静默覆盖、视角子集选择或重新取景。需要新的尺寸/视角/留白时，明确不传旧token取得一份新基准，不覆盖旧对照证据。

## 越界如何解释

返回 `framingMode="auto"/"fixed"`；`framing`始终可保存。`boundsWorld`仍描述当前观察几何，固定模式不会将它误写回参考。

- `framingCheck.outOfFrame`、`outOfFrameViews`：任一视图的求值几何包围盒是否超出固定画幅或近远裁剪区。
- 每张图的 `frame=[left,bottom,right,top]`：Blender相机投影NDC，正常画幅范围0..1。
- `images[i].framingCheck.overflow`：left/bottom/right/top是超出的NDC比例；near/far是预览归一化坐标中的深度距离，不是像素也不是原始世界长度。
- 容差为1e-6；原始overflow数值仍返回，小于容差的浮点噪声不标记越界。
- 越界是警告，不取消渲染，不自动缩小、平移相机或扩大裁剪范围。

判据是各求值网格局部包围盒经完整世界仿射变换后的角点，因此是**保守范围检查**；旋转/不规则形状可能包含空白角落。outOfFrame=true不等于真实表面必然被切掉；false也不证明没有遮挡、遗漏或不可转换的几何。仍需查看skippedCount/skipped及实际图片。

## 不锁定什么

不绑定模型身份、对象范围、帧号、修改器求值、材质/引擎/灯光。允许collection成员变化或改用names，但是否为允许改动由独立snapshot/diff与前置条件检查决定。它不是.blend备份、事务或材质颜色一致性的证明。

构图固定后，真实几何变化仍可能改变阴影/反射/抗锯齿；不要把少量明暗变化当成相机位移。前后保持相同引擎与预览设置，比较稳定轮廓及几何不变量。每图auto-fit有用，但不能拿它证明绝对尺寸没有变化。

## 实测与来源

使用原生bpy临时场景/正交Camera与 `bpy_extras.object_utils.world_to_camera_view`，不引入环境或新任务框架。实际安装版本的函数docstring和Camera RNA说明已核对：xy为从左下(0,0)到右上(1,1)的相机投影，z为视轴深度，负z在相机后方。网页索引不代替实际版本查询。

0.8.0使用真实bpy无渲染投影测试覆盖六方向、放大/平移/近远裁剪、剪切/负缩放、参数错误和清理；另以真实Workbench前后图、snapshot/diff、像素位移及真实视觉模型分开验收。首张图自动取景，后图只抬高靠背上缘、保持其余对象和世界参考。侧图顶部留白约6像素但没有被裁；越界测试单独报告，不与最终模型混用。
