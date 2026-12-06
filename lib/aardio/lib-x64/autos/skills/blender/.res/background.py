"""Runs only in the separate background Blender. Input variables: config, result_path.
Errors are recorded before propagation to --python-exit-code. No foreground mutations.
"""
def render_snapshot(config):
    import bpy
    import os
    import time
    source = config['snapshot']
    options = config['options']
    scene = bpy.data.scenes.get(source['scene'])
    if scene is None:
        raise RuntimeError('Snapshot scene is missing')
    if not scene.camera:
        raise ValueError('Snapshot scene has no camera')
    # Select the snapshot scene even if the startup scene was also loaded.
    if bpy.context.window:
        bpy.context.window.scene = scene
    layer = scene.view_layers.get(source['viewLayer']) or scene.view_layers[0]
    engine = options.get('engine', scene.render.engine)
    if engine == 'EEVEE':
        engine = 'BLENDER_EEVEE'
    try:
        scene.render.engine = engine
    except TypeError:
        if engine not in {'BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'}:
            raise
        engine = 'BLENDER_EEVEE_NEXT' if engine == 'BLENDER_EEVEE' else 'BLENDER_EEVEE'
        scene.render.engine = engine
    if 'frame' in options:
        scene.frame_set(int(options['frame']))
    if 'size' in options:
        size = int(options['size'])
        if not 64 <= size <= 8192:
            raise ValueError('size must be 64..8192')
        ratio = size / max(scene.render.resolution_x, scene.render.resolution_y)
        scene.render.resolution_x = max(1, round(scene.render.resolution_x * ratio))
        scene.render.resolution_y = max(1, round(scene.render.resolution_y * ratio))
        scene.render.resolution_percentage = 100
    if 'samples' in options:
        samples = int(options['samples'])
        if not 1 <= samples <= 65536:
            raise ValueError('samples must be 1..65536')
        if engine == 'CYCLES':
            scene.cycles.samples = samples
    if engine == 'CYCLES':
        if 'device' in options:
            if options['device'] not in {'CPU', 'GPU'}:
                raise ValueError('device must be CPU or GPU')
            scene.cycles.device = options['device']
        if scene.cycles.device == 'GPU':
            addon = bpy.context.preferences.addons.get('cycles')
            if not addon:
                raise RuntimeError('Cycles add-on is unavailable')
            prefs = addon.preferences
            copied = source.get('cyclesPreferences') or {}
            backend = options.get('computeDeviceType', copied.get('computeDeviceType', prefs.compute_device_type))
            if backend == 'NONE':
                raise ValueError('GPU requested without a Cycles backend; configure preferences or pass computeDeviceType')
            prefs.compute_device_type = backend
            # Blender's Cycles add-on API, not private _cycles.*.
            devices = prefs.get_devices_for_type(backend)
            explicit = 'computeDeviceType' in options
            use_map = {d['id']: d['use'] for d in copied.get('devices', [])}
            for dev in devices:
                dev.use = (dev.type == backend) if explicit else use_map.get(dev.id, dev.use)
            if not any(d.use and d.type == backend for d in devices):
                raise RuntimeError('No enabled GPU for ' + backend + '; no silent CPU fallback')
    # Prevent Compositor File Output nodes writing to unrelated project paths.
    # Composite output itself is preserved unless explicitly disabled.
    if 'compositing' in options:
        scene.render.use_compositing = bool(options['compositing'])
    visited = set()
    def mute_file_outputs(tree):
        if not tree or tree.as_pointer() in visited:
            return
        visited.add(tree.as_pointer())
        for node in tree.nodes:
            if node.type == 'OUTPUT_FILE':
                node.mute = True
            if node.type == 'GROUP':
                mute_file_outputs(node.node_tree)
    mute_file_outputs(getattr(scene, 'node_tree', None))
    mute_file_outputs(getattr(scene, 'compositing_node_group', None))
    render = scene.render
    render.filepath = os.path.join(options['outputDir'], 'render.png')
    render.use_file_extension = True
    render.use_multiview = False
    render.image_settings.file_format = 'PNG'
    render.image_settings.color_mode = 'RGBA'
    render.image_settings.color_depth = '8'
    started = time.monotonic()
    with bpy.context.temp_override(scene=scene, view_layer=layer):
        status = bpy.ops.render.render('EXEC_DEFAULT', write_still=True, scene=scene.name)
    if 'FINISHED' not in status or not os.path.isfile(render.filepath):
        raise RuntimeError('Render did not finish with an output image')
    return {'path': render.filepath, 'directory': options['outputDir'], 'engine': engine,
            'device': scene.cycles.device if engine == 'CYCLES' else None,
            'source': {'scene': scene.name, 'frame': scene.frame_current},
            'seconds': round(time.monotonic() - started, 3), 'visualVerified': False,
            'warnings': ['Snapshot does not bake simulations or pack external assets; File Output nodes were muted in the background copy']}

import json
import traceback
try:
    result = render_snapshot(config)
    with open(result_path, 'w', encoding='utf-8') as stream:
        json.dump({'ok': True, 'result': result}, stream, ensure_ascii=False)
except Exception as exc:
    with open(result_path, 'w', encoding='utf-8') as stream:
        json.dump({'ok': False, 'error': str(exc), 'traceback': traceback.format_exc()}, stream, ensure_ascii=False)
    raise
