# Poly Haven 资产与 Blender 集成

按需用于 Blender 任务中的公开资产获取；本知识不属于 `autos.skills.blender` 的网络实现。

## 推荐流程

1. `import web.rest.polyHaven;` 创建客户端，正式产品使用可识别软件名称的 User-Agent。
2. 先搜索并人工/任务规则选定明确资产 ID，不默认使用搜索第一项。
3. 按任务指定分辨率、格式和 `maxBytes` 下载；默认 HDRI 为 `hdri/1k/exr`，模型/材质优先 `blend/1k/blend`。
4. 下载成功后使用返回的 `mainFile`。下载库只返回纯表和路径，不连接或清空 Blender 场景。
5. 通过 Blender 技能的 `c.exec(code,args)` 或 `process.blender.exec` 处理文件；绝对路径放在 `args`，不要拼入 Python 字符串。
6. 模型优先按集合追加，材质只追加需要的 Material，HDRI 作为 Image 加载后再由场景脚本决定 World、强度和旋转。

## 最小示例

```aardio
import web.rest.polyHaven;
var ph=web.rest.polyHaven("My3DTool/1.0");
var hits,err=ph.search("ceramic vase",{t="models";limit=5});
if(!hits){ ph.close(); return null,err; }
var asset,err,detail=ph.downloadAsset(
    "ceramic_vase_03",
    io.fullpath("/assets/ceramic_vase_03/1k"),
    {resolution="1k";maxBytes=16*1024*1024}
);
ph.close();
if(!asset) return null,err,detail;

import autos.skills.blender;
var c,err,detail=autos.skills.blender.connect();
if(!c) return null,err,detail;
var code=/*
import bpy
with bpy.data.libraries.load(args['path'], link=False) as (src,dst):
    dst.collections=list(src.collections)
imported=[col for col in dst.collections if col]
children={child for col in imported for child in col.children}
roots=[col for col in imported if col not in children]
for col in roots:
    bpy.context.scene.collection.children.link(col)
result={'collections':[col.name for col in roots], 'source':'Poly Haven'}
*/;
var result,err,detail=c.exec(code,{path=asset.mainFile});
c.close();
return result,err,detail;
```

重复执行会再次追加；不要默认清空用户场景。复杂文件先读取 `src.collections`，再按名称选择需要的集合。

## 材质、HDRI 与独立进程

- 材质文件可通过 `bpy.data.libraries.load(..., link=False)` 只追加 `src.materials`，再由调用方赋给明确对象。
- HDRI 可用 `bpy.data.images.load(path, check_existing=True)` 加载；World Environment Texture、Strength、旋转和灯光方案由场景脚本决定。
- 不应影响用户当前 Blender 的检查优先使用 `process.blender.exec/execfile` 独立后台进程；它不打开 GUI、不保存或覆盖用户场景。
- API 的 `include` 不是整个示范场景的所有外部资源保证；直接打开某些 `.blend` 可能带入未列出的绝对路径。优先追加所需集合/材质，实际检查贴图路径、解码和比例。

## 服务与交付边界

- 网络方法同步执行；GUI 中放到工作线程，在线程内创建并关闭客户端，不跨线程共享实例。
- 不镜像整个站点，不提供自动重试、断点续传或并发下载；失败后由调用方决定是否再试。
- 下载缓存应检查文件大小和 MD5，不只判断文件存在；默认不覆盖不匹配的文件，更新时显式指定 `overwrite=true`。
- 向用户展示资产时标注来源 Poly Haven；素材许可与 live API 服务条款是不同问题，发布前按当前官方条款核对。
- 下载成功不等于比例、材质效果、Blender 版本兼容性或最终视觉验收通过。
