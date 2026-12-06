"""Native viewport capture. References: Blender gpu examples and screen/render operators.
No socket, persistent draw handler, OS screen grab, or implicit fallback.
"""

def capture(options):
    import bpy
    import os
    import struct
    import time
    import zlib

    method = options.get('method', 'offscreen')
    if method not in {'offscreen', 'screen', 'opengl'}:
        raise ValueError('method must be offscreen, screen or opengl')
    size = int(options.get('size', 800))
    if not 64 <= size <= 4096:
        raise ValueError('size must be 64..4096')
    if bpy.app.background:
        raise RuntimeError('Viewport capture needs a UI window; use renderBackground for background mode')
    if bpy.context.window_manager.is_interface_locked:
        raise RuntimeError('Blender interface is locked by a job; wait before capture')

    windows = list(bpy.context.window_manager.windows)
    if 'windowIndex' in options:
        index = int(options['windowIndex'])
        if not 1 <= index <= len(windows):
            raise ValueError('windowIndex is 1-based and out of range')
        window = windows[index - 1]
    else:
        candidates = [w for w in windows if any(a.type == 'VIEW_3D' for a in w.screen.areas)]
        if not candidates:
            raise RuntimeError('No VIEW_3D; open a 3D Viewport and dismiss the startup splash')
        window = bpy.context.window if bpy.context.window in candidates else candidates[0]
    areas = [a for a in window.screen.areas if a.type == 'VIEW_3D']
    if not areas:
        raise RuntimeError('Selected window has no VIEW_3D')
    if 'areaIndex' in options:
        index = int(options['areaIndex'])
        if not 1 <= index <= len(areas):
            raise ValueError('areaIndex is 1-based among VIEW_3D areas')
        area = areas[index - 1]
    else:
        area = max(areas, key=lambda a: a.width * a.height)
    regions = [r for r in area.regions if r.type == 'WINDOW' and r.width > 0 and r.height > 0]
    index = int(options.get('regionIndex', 1))
    if not 1 <= index <= len(regions):
        raise RuntimeError('No drawable WINDOW region at regionIndex')
    region = regions[index - 1]
    space = area.spaces.active
    ratio = min(1.0, size / max(region.width, region.height))
    width, height = max(1, round(region.width * ratio)), max(1, round(region.height * ratio))
    path = os.path.join(options['outputDir'], 'viewport.png')
    os.makedirs(options['outputDir'], exist_ok=True)
    restored = []
    warnings = []
    started = time.monotonic()

    def change(obj, key, value):
        restored.append((obj, key, getattr(obj, key)))
        setattr(obj, key, value)

    def write_png(rgba, w, h):
        # GPU and Blender image rows start at the bottom; PNG rows start at the top.
        def chunk(tag, data):
            return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)
        stride = w * 4
        raw = b''.join(b'\x00' + rgba[y * stride:(y + 1) * stride] for y in range(h - 1, -1, -1))
        with open(path, 'wb') as stream:
            stream.write(b'\x89PNG\r\n\x1a\n')
            stream.write(chunk(b'IHDR', struct.pack('>2I5B', w, h, 8, 6, 0, 0, 0)))
            stream.write(chunk(b'IDAT', zlib.compress(raw, 6)))
            stream.write(chunk(b'IEND', b''))

    try:
        with bpy.context.temp_override(window=window, area=area, region=region):
            if options.get('clean', True):
                change(space.overlay, 'show_overlays', False)
                change(space, 'show_gizmo', False)
            if method == 'offscreen':
                import gpu
                r3d = bpy.context.region_data or space.region_3d
                if r3d is None:
                    raise RuntimeError('VIEW_3D has no RegionView3D')
                view = r3d.view_matrix.copy()
                projection = r3d.window_matrix.copy()
                offscreen = gpu.types.GPUOffScreen(width, height, format='RGBA8')
                try:
                    offscreen.draw_view3d(window.scene, window.view_layer, space, region,
                                          view, projection, do_color_management=True)
                    with offscreen.bind():
                        buffer = gpu.state.active_framebuffer_get().read_color(0, 0, width, height, 4, 0, 'UBYTE')
                        buffer.dimensions = width * height * 4
                        rgba = bytes(buffer)
                finally:
                    offscreen.free()
                if len(rgba) != width * height * 4:
                    raise RuntimeError('Unexpected GPU readback byte count')
                # A black/empty view can be intentional. Report, do not disable a backend.
                if not any(rgba[3::4]):
                    warnings.append('All alpha bytes are zero; visually inspect before using this capture')
                if not any(rgba[0::4]) and not any(rgba[1::4]) and not any(rgba[2::4]):
                    warnings.append('All RGB bytes are zero; visually inspect before using this capture')
                write_png(rgba, width, height)
            elif method == 'screen':
                # Captures Blender's own area framebuffer, NOT Win32 PrintWindow.
                # Includes area UI; aardio will resize the result without altering framing.
                if not bpy.ops.screen.screenshot_area.poll():
                    raise RuntimeError('screen.screenshot_area context is not ready')
                status = bpy.ops.screen.screenshot_area('EXEC_DEFAULT', filepath=path)
                if 'FINISHED' not in status:
                    raise RuntimeError('screen.screenshot_area did not finish: ' + str(status))
                warnings.append('Area screenshot includes UI panels/headers; dismiss splash and popups before capture')
            else:
                render = window.scene.render
                for key, value in {'resolution_x': width, 'resolution_y': height,
                                   'resolution_percentage': 100, 'pixel_aspect_x': 1.0,
                                   'pixel_aspect_y': 1.0, 'use_border': False, 'use_multiview': False,
                                   'filepath': path, 'use_file_extension': True}.items():
                    change(render, key, value)
                change(render.image_settings, 'file_format', 'PNG')
                change(render.image_settings, 'color_mode', 'RGBA')
                change(render.image_settings, 'color_depth', '8')
                if not bpy.ops.render.opengl.poll():
                    raise RuntimeError('render.opengl context is not ready')
                status = bpy.ops.render.opengl('EXEC_DEFAULT', write_still=True, view_context=True)
                if 'FINISHED' not in status:
                    raise RuntimeError('render.opengl did not finish: ' + str(status))
                warnings.append('Viewport render replaces Blender Render Result')
        with open(path, 'rb') as stream:
            header = stream.read(24)
        if len(header) != 24 or header[:8] != b'\x89PNG\r\n\x1a\n':
            raise RuntimeError('Capture did not produce a PNG')
        width, height = struct.unpack('>II', header[16:24])
        return {'path': path, 'directory': options['outputDir'], 'method': method,
                'width': width, 'height': height, 'clean': options.get('clean', True),
                'source': {'scene': window.scene.name, 'viewLayer': window.view_layer.name,
                           'windowIndex': windows.index(window) + 1, 'areaIndex': areas.index(area) + 1,
                           'regionIndex': index, 'shading': space.shading.type},
                'seconds': round(time.monotonic() - started, 3), 'warnings': warnings,
                'visualVerified': False}
    finally:
        for obj, key, value in reversed(restored):
            setattr(obj, key, value)
        area.tag_redraw()

result = capture(args.get('options') or {})
