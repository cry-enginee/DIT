# 截图、硬件与来源说明

## 选择与边界

- offscreen：GPUOffScreen.draw_view3d，以视口的view_matrix/window_matrix重新绘制。一次调用、同一UI上下文内创建/读回/释放。显式RGBA8+framebuffer.read_color(...,'UBYTE')避免读取类型猜测。直接用Python标准库写PNG，GPU底部原点转为PNG顶部原点，不创建临时bpy Image，不加numpy/pip依赖。
- screen：screen.screenshot_area；Blender内部区域截图，不是PrintWindow。保留区域UI与原始PNG，aardio GDI+只负责必要的等比缩小。需要正常的窗口绘制状态；手动关闭splash/弹窗。这里没有假装实现无UI的精确裁剪。
- opengl：render.opengl(view_context=True)，指定window/area/WINDOW region，保存/恢复分辨率、像素比例、图像格式、边界和输出路径，临时隐藏overlay/gizmo。会替换Render Result。
- 常规render：实际相机与引擎，可在后台独立进程执行。CPU/GPU选择只对Cycles适用；Workbench/Eevee不是通过scene.cycles.device改CPU的。

所有方式都保留。某设备失败只记录该请求，不创建永久黑名单，也不静默回退到Windows屏幕截图。不保证任何方法适合所有上下文/硬件，尤其UI截图不等价于无头渲染。

Blender上下文重写使用context.temp_override(window=...,area=...,region=...)；不要使用旧式operator第一个dict参数。窗口不只一个时明确索引。欢迎页关闭是操作前提，不以sleep猜测初始化完成。没有默认鼠标/焦点自动化。

## 硬件信息

- gpu.platform.vendor_get/renderer_get/version_get/backend_type_get/device_type_get查询显示GPU；通过hasattr式检测兼容缺失的函数。
- bpy.context.preferences.addons['cycles'].preferences读取compute_device_type/devices；scene.cycles.device决定该场景CPU/GPU选择。
- refresh_devices为Cycles插件的接口，不是“列表直接作为返回值”的get_devices旧接口。源码说明启动不默认刷新，以免不稳定驱动崩溃。因此diagnostics默认只读已有列表，可能为空或陈旧；refreshDevices=true才主动枚举。
- 背景任务的get_devices_for_type只查询选中的计算后端；不自动扫描每一个厂商。GPU不存在/没启用就明确返回错误，不静默改成CPU。
- 没有Cycles计算GPU不能单独推出显示GPU不支持；旧Intel集显也不能代表所有Intel设备。硬件要求以目标Blender版本官方要求为准，不在技能中硬编码一张易过期的显卡名单。

## 可追溯依据

下列官方页面在2026-09-11通过搜索索引读取；部分页面直接HTTP访问有防机器人限制。不是本机GPU实测结论。

- Blender Python API：GPU module，Offscreen Rendering / Copy Off-screen Rendering result back to RAM / Rendering the 3D View into a Texture。
  https://docs.blender.org/api/current/gpu.html
- GPU types / GPU platform：
  https://docs.blender.org/api/current/gpu.types.html
  https://docs.blender.org/api/current/gpu.platform.html
- Render Operators / Screen Operators：
  https://docs.blender.org/api/current/bpy.ops.render.html
  https://docs.blender.org/api/current/bpy.ops.screen.html
- Cycles GPU Rendering（区分显示与计算、设备选择及交互限制）：
  https://docs.blender.org/manual/en/latest/render/cycles/gpu_rendering.html
- Blender system requirements：
  https://www.blender.org/download/requirements/
- 定点参考的上游：用户提供的github-blender-mcp-python-src/addon.py，get_viewport_screenshot，原约1274–1365行。仅参考GPUOffScreen+当前视口矩阵路线，不引MCP和跨系统传输代码；这里是独立实现，不原样复制其失败回退逻辑。
- 已安装Blender 5.2原版源码：scripts/addons_core/cycles/properties.py的refresh_devices/get_devices_for_type；scripts/startup/bl_ui/properties_render.py中EEVEE枚举。实测（文件读取，不启动Blender）后同时兼容BLENDER_EEVEE与BLENDER_EEVEE_NEXT，允许用户写EEVEE。

## 验证分层

代码/桩测试能证明：分派、输入、恢复、失败资源释放、PNG编码方向、日志、错误传播和不静默降级。
不能证明：真实GPU上下文、驱动、画面正确性、渲染速度、用户界面响应。必须在支持Blender的目标PC上用QuickTest分项验收，性能不是旧开发机对产品的否决条件。
