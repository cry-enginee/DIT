"""Small native bpy workflows. No installation, persistent hooks, or modelling DSL."""


def _aa_preview_framing(options):
    """Validate/copy the bounded JSON token before allocating any preview datablocks."""
    import math
    framing = options.get('framing')
    if framing is None:
        return None

    def number(value, label, positive=False):
        if (isinstance(value, bool) or not isinstance(value, (int, float))
                or not math.isfinite(value) or (positive and value <= 0)):
            raise ValueError('Invalid framing ' + label)
        return float(value)

    def array(value, length, label):
        if not isinstance(value, list) or len(value) != length:
            raise ValueError('Invalid framing ' + label)
        return [number(x, label) for x in value]

    if not isinstance(framing, dict) or framing.get('schema') != 'autos.blender.preview.framing/1':
        raise ValueError('Unsupported preview framing schema')
    if framing.get('projection') != 'ORTHO':
        raise ValueError('framing requires ORTHO projection')
    resolution = array(framing.get('resolution'), 2, 'resolution')
    if resolution[0] != resolution[1] or resolution[0] != int(resolution[0]) or not 128 <= resolution[0] <= 1536:
        raise ValueError('framing resolution must be square, 128..1536 pixels')
    resolution = [int(x) for x in resolution]
    aspect = array(framing.get('pixelAspect'), 2, 'pixelAspect')
    if aspect != [1.0, 1.0]:
        raise ValueError('framing v1 requires square pixels')
    reference = framing.get('referenceBoundsWorld')
    if not isinstance(reference, dict):
        raise ValueError('framing requires referenceBoundsWorld')
    low = array(reference.get('min'), 3, 'referenceBoundsWorld.min')
    high = array(reference.get('max'), 3, 'referenceBoundsWorld.max')
    if any(a > b for a, b in zip(low, high)):
        raise ValueError('Inverted framing reference bounds')
    origin = array(framing.get('originWorld'), 3, 'originWorld')
    normalization = number(framing.get('normalization'), 'normalization', True)
    margin = number(framing.get('margin'), 'margin')
    if not 0.02 <= margin <= 1.0:
        raise ValueError('Invalid framing margin')
    views = framing.get('views')
    if not isinstance(views, list) or not 1 <= len(views) <= 6:
        raise ValueError('framing requires 1..6 cameras')
    copied, names = [], []
    for entry in views:
        if not isinstance(entry, dict) or entry.get('view') not in ('iso', 'front', 'right', 'top', 'back', 'left'):
            raise ValueError('Invalid framing view')
        name = entry['view']
        if name in names:
            raise ValueError('Duplicate framing view')
        matrix = entry.get('matrixWorld')
        if not isinstance(matrix, list) or len(matrix) != 4:
            raise ValueError('Invalid framing camera matrix')
        matrix = [array(row, 4, 'camera matrix') for row in matrix]
        if matrix[3] != [0.0, 0.0, 0.0, 1.0]:
            raise ValueError('framing camera matrix must be affine')
        # Camera poses must be rigid/right-handed, not scaled, sheared, or singular.
        for i in range(3):
            for j in range(3):
                dot = sum(matrix[k][i] * matrix[k][j] for k in range(3))
                if abs(dot - (1.0 if i == j else 0.0)) > 1e-5:
                    raise ValueError('framing camera matrix must be rigid')
        a, b, c = (row[:3] for row in matrix[:3])
        determinant = a[0]*(b[1]*c[2]-b[2]*c[1])-a[1]*(b[0]*c[2]-b[2]*c[0])+a[2]*(b[0]*c[1]-b[1]*c[0])
        if abs(determinant - 1.0) > 1e-5:
            raise ValueError('framing camera matrix must be right-handed')
        scale = number(entry.get('orthoScale'), 'orthoScale', True)
        near = number(entry.get('clipStart'), 'clipStart', True)
        far = number(entry.get('clipEnd'), 'clipEnd', True)
        if near >= far:
            raise ValueError('Invalid framing clipping interval')
        if entry.get('sensorFit') != 'AUTO' or entry.get('shift') != [0, 0]:
            raise ValueError('framing v1 requires AUTO sensor fit and zero shift')
        names.append(name)
        copied.append({'view': name, 'matrixWorld': matrix, 'orthoScale': scale,
                       'clipStart': near, 'clipEnd': far, 'sensorFit': 'AUTO', 'shift': [0.0, 0.0]})
    if 'views' in options and options['views'] != names:
        raise ValueError('views conflicts with framing; omit it or reuse the identical ordered views')
    if 'size' in options and (isinstance(options['size'], bool) or options['size'] != resolution[0]):
        raise ValueError('size conflicts with framing')
    if 'margin' in options and (isinstance(options['margin'], bool) or options['margin'] != margin):
        raise ValueError('margin conflicts with framing')
    return {'schema': 'autos.blender.preview.framing/1', 'projection': 'ORTHO',
            'referenceBoundsWorld': {'min': low, 'max': high}, 'originWorld': origin,
            'normalization': normalization, 'resolution': resolution, 'pixelAspect': aspect,
            'margin': margin, 'views': copied}


def _aa_preview_frame_check(ndc, near, far):
    """Conservative bounds test: xy in NDC, z/clip distances in normalized scene units."""
    frame = [min(p.x for p in ndc), min(p.y for p in ndc),
             max(p.x for p in ndc), max(p.y for p in ndc)]
    depth = [min(p.z for p in ndc), max(p.z for p in ndc)]
    overflow = {'left': max(0.0, -frame[0]), 'bottom': max(0.0, -frame[1]),
                'right': max(0.0, frame[2]-1.0), 'top': max(0.0, frame[3]-1.0),
                'near': max(0.0, near-depth[0]), 'far': max(0.0, depth[1]-far)}
    return frame, depth, {'outOfFrame': any(v > 1e-6 for v in overflow.values()),
                          'overflow': overflow}

def _aa_blender_workflow(action, options):
    import bpy
    import math
    import os
    import time
    import uuid
    from mathutils import Vector, Matrix
    from bpy_extras.object_utils import world_to_camera_view

    source = bpy.context.scene
    layer = bpy.context.view_layer
    layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    mesh_types = {'MESH', 'CURVE', 'SURFACE', 'FONT', 'META'}

    def vec(value):
        return [round(float(x), 6) for x in value]

    def bounds(points):
        return {'min': vec(min(p[i] for p in points) for i in range(3)),
                'max': vec(max(p[i] for p in points) for i in range(3))}

    names = options.get('names')
    collection_name = options.get('collection')
    if names is not None and collection_name is not None:
        raise ValueError('Use names OR collection, not both')
    if names is not None:
        if not isinstance(names, list) or not names or not all(isinstance(n, str) for n in names):
            raise ValueError('names must be a non-empty array of exact object names')
        missing = [n for n in names if n not in source.objects]
        if missing:
            raise ValueError('Objects not in current scene: ' + ', '.join(missing))
        targets = {source.objects[n] for n in names}
    elif collection_name is not None:
        collection = bpy.data.collections.get(collection_name)
        if collection is None:
            raise ValueError('Collection not found: ' + str(collection_name))
        targets = set(collection.all_objects)
    else:
        targets = set(source.objects)
    if options.get('includeChildren', True):
        targets |= {child for obj in tuple(targets) for child in obj.children_recursive}
    targets = sorted(targets, key=lambda obj: obj.name)
    source_info = {'scene': source.name, 'viewLayer': layer.name,
                   'frame': source.frame_current, 'version': bpy.app.version_string}

    if action == 'inspect':
        limit = int(options.get('limit', 50))
        if not 1 <= limit <= 200:
            raise ValueError('limit must be between 1 and 200')
        items = []
        for obj in targets[:limit]:
            evaluated = obj.evaluated_get(depsgraph)
            item = {'name': obj.name, 'type': obj.type,
                    'parent': obj.parent.name if obj.parent else None,
                    'collections': [c.name for c in obj.users_collection],
                    'locationLocal': vec(obj.location), 'scaleLocal': vec(obj.scale),
                    'dimensions': vec(evaluated.dimensions),
                    'visible': bool(obj.visible_get(view_layer=layer)),
                    'hideRender': obj.hide_render,
                    'library': obj.library.filepath if obj.library else None,
                    'instanceType': obj.instance_type,
                    'modifierCount': len(obj.modifiers),
                    'modifiers': [{'name': m.name, 'type': m.type,
                                   'viewport': m.show_viewport, 'render': m.show_render}
                                  for m in list(obj.modifiers)[:16]],
                    'materialCount': len(obj.material_slots),
                    'materials': [s.material.name if s.material else None
                                  for s in list(obj.material_slots)[:16]]}
            if obj.type in mesh_types:
                item['boundsWorld'] = bounds([evaluated.matrix_world @ Vector(p)
                                               for p in evaluated.bound_box])
            if obj.type == 'MESH':
                item['baseMesh'] = {'vertices': len(obj.data.vertices),
                                    'edges': len(obj.data.edges), 'faces': len(obj.data.polygons)}
            items.append(item)
        return {'source': source_info, 'filepath': bpy.data.filepath,
                'mode': bpy.context.mode, 'engine': source.render.engine,
                'active': layer.objects.active.name if layer.objects.active else None,
                'camera': source.camera.name if source.camera else None,
                'sceneObjectCount': len(source.objects), 'targetCount': len(targets),
                'returned': len(items), 'truncated': len(targets) > limit, 'objects': items}

    if action != 'preview':
        raise ValueError('Unknown workflow: ' + str(action))
    if bpy.context.mode != 'OBJECT':
        raise ValueError('Finish Edit/Sculpt/Pose mode before preview; mode is not changed automatically')
    directions = {'iso': (1, -1, 0.8), 'front': (0, -1, 0), 'right': (1, 0, 0),
                  'top': (0, 0, 1), 'back': (0, 1, 0), 'left': (-1, 0, 0)}
    fixed = _aa_preview_framing(options)
    views = [v['view'] for v in fixed['views']] if fixed else options.get('views', ['iso', 'front', 'right'])
    if not isinstance(views, list) or not views or len(views) > 6:
        raise ValueError('views must contain 1 to 6 named views')
    if any(v not in directions for v in views) or len(set(views)) != len(views):
        raise ValueError('Use unique views: iso, front, right, top, back, left')
    size = fixed['resolution'][0] if fixed else int(options.get('size', 640))
    margin = fixed['margin'] if fixed else float(options.get('margin', 0.12))
    max_objects = int(options.get('maxObjects', 200))
    if not 128 <= size <= 1536 or not 0.02 <= margin <= 1.0 or not 1 <= max_objects <= 5000:
        raise ValueError('Require size 128..1536, margin 0.02..1, maxObjects 1..5000')
    output_dir = os.path.abspath(options['outputDir'])
    target_ids = {o.as_pointer() for o in targets}
    skipped = []

    engine = options.get('engine', 'BLENDER_WORKBENCH')
    if engine not in {'BLENDER_WORKBENCH', 'EEVEE', 'BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT', 'CYCLES'}:
        raise ValueError('engine must be BLENDER_WORKBENCH, EEVEE or CYCLES')
    if engine == 'EEVEE':
        engine = 'BLENDER_EEVEE'
    device = options.get('device', source.cycles.device if hasattr(source, 'cycles') else 'CPU')
    if device not in {'CPU', 'GPU'}:
        raise ValueError('device must be CPU or GPU')
    samples = int(options.get('samples', 16))
    if not 1 <= samples <= 4096:
        raise ValueError('samples must be 1..4096')
    # Only owned datablocks are removed. Original objects/materials/settings are never edited.
    scene = camera_data = preview_material = preview_world = None
    owned_objects, owned_meshes, owned_lights = [], [], []
    cache, points = {}, []
    geometry_count = 0
    started = time.monotonic()
    try:
        scene = bpy.data.scenes.new('__AA_PREVIEW_' + uuid.uuid4().hex[:10])
        root = bpy.data.objects.new('__AA_PREVIEW_ORIGIN', None)
        owned_objects.append(root)
        scene.collection.objects.link(root)
        try:
            scene.render.engine = engine
        except TypeError:
            if engine not in {'BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'}:
                raise
            engine = 'BLENDER_EEVEE_NEXT' if engine == 'BLENDER_EEVEE' else 'BLENDER_EEVEE'
            scene.render.engine = engine
        if engine == 'CYCLES':
            scene.cycles.device = device
            scene.cycles.samples = samples
            scene.cycles.use_denoising = True
            if device == 'GPU':
                prefs = bpy.context.preferences.addons['cycles'].preferences
                backend = prefs.compute_device_type
                devices = prefs.get_devices_for_type(backend)
                if backend == 'NONE' or not any(d.use and d.type == backend for d in devices):
                    raise RuntimeError('Cycles GPU requested but no GPU enabled; configure Cycles preferences')
        if engine == 'BLENDER_WORKBENCH':
            shading = scene.display.shading
            shading.light = 'STUDIO'
            shading.color_type = 'SINGLE'
            shading.single_color = (0.62, 0.66, 0.72)
            shading.background_type = 'VIEWPORT'
            shading.background_color = (0.06, 0.07, 0.09)
            shading.show_cavity = True
            shading.show_shadows = True
        scene.render.resolution_x = scene.render.resolution_y = size
        scene.render.resolution_percentage = 100
        scene.render.pixel_aspect_x = scene.render.pixel_aspect_y = 1.0
        scene.render.image_settings.file_format = 'PNG'
        scene.render.image_settings.color_mode = 'RGB'
        scene.render.film_transparent = False
        preview_material = bpy.data.materials.new('__AA_PREVIEW_GRAY')
        preview_material.use_nodes = True
        bsdf = preview_material.node_tree.nodes.get('Principled BSDF')
        bsdf.inputs['Base Color'].default_value = (0.55, 0.58, 0.63, 1)
        bsdf.inputs['Roughness'].default_value = 0.7
        scene.view_layers[0].material_override = preview_material
        preview_world = bpy.data.worlds.new('__AA_PREVIEW_WORLD')
        preview_world.use_nodes = True
        background = preview_world.node_tree.nodes.get('Background')
        background.inputs['Color'].default_value = (0.12, 0.15, 0.20, 1)
        background.inputs['Strength'].default_value = 0.5
        scene.world = preview_world
        for name, position, energy in [('Key', (-2, -3, 4), 500),
                                       ('Fill', (3, -1, 2), 240), ('Rim', (0, 3, 3), 320)]:
            data = bpy.data.lights.new('__AA_PREVIEW_' + name, 'AREA')
            owned_lights.append(data)
            data.energy = energy
            data.size = 3.0
            light = bpy.data.objects.new('__AA_PREVIEW_' + name, data)
            owned_objects.append(light)
            scene.collection.objects.link(light)
            light.location = position
            light.rotation_euler = (-light.location).to_track_quat('-Z', 'Y').to_euler()
        for inst in depsgraph.object_instances:
            evaluated = inst.object
            original = evaluated.original
            parent = inst.parent.original if inst.parent else None
            if original.as_pointer() not in target_ids and not (inst.is_instance and parent and parent.as_pointer() in target_ids):
                continue
            if not inst.show_self or original.hide_render or (parent and parent.hide_render):
                continue
            if evaluated.type not in mesh_types:
                if evaluated.type not in {'LIGHT', 'CAMERA', 'EMPTY'}:
                    skipped.append({'name': original.name, 'type': evaluated.type})
                continue
            # Instance RNA wrappers are REUSED by the iterator, even inst.object!
            # Capture mesh data, name and matrix now; never keep that object for a later pass.
            original_name = original.name
            matrix = inst.matrix_world.copy()
            key = (evaluated.type, evaluated.data.as_pointer())
            if key not in cache:
                mesh = bpy.data.meshes.new_from_object(evaluated, depsgraph=depsgraph)
                owned_meshes.append(mesh)
                if not mesh.vertices:
                    cache[key] = (mesh, [])
                else:
                    low = Vector(tuple(min(v.co[i] for v in mesh.vertices) for i in range(3)))
                    high = Vector(tuple(max(v.co[i] for v in mesh.vertices) for i in range(3)))
                    corners = [Vector((x, y, z)) for x in (low.x, high.x)
                               for y in (low.y, high.y) for z in (low.z, high.z)]
                    cache[key] = (mesh, corners)
            mesh, corners = cache[key]
            # Geometry preview must not inherit arbitrary original material shaders.
            mesh.materials.clear()
            mesh.materials.append(preview_material)
            if not corners:
                skipped.append({'name': original_name, 'reason': 'empty evaluated mesh'})
                continue
            if geometry_count >= max_objects:
                raise ValueError('Preview exceeds maxObjects; narrow names/collection or explicitly raise the limit')
            snapshot = bpy.data.objects.new('__AA_SNAPSHOT_' + original_name, mesh)
            owned_objects.append(snapshot)
            scene.collection.objects.link(snapshot)
            # Parent inverse stores the full affine matrix, including shear from scaled parents.
            # Assigning matrix_world to an unparented object would decompose it and lose shear.
            snapshot.parent = root
            snapshot.matrix_parent_inverse = matrix
            geometry_count += 1
            points.extend(matrix @ p for p in corners)
        if not points:
            raise ValueError('No visible mesh-convertible geometry in the current view layer for these targets')
        if not all(math.isfinite(v) for p in points for v in p):
            raise ValueError('Non-finite evaluated geometry bounds')
        low = Vector(tuple(min(p[i] for p in points) for i in range(3)))
        high = Vector(tuple(max(p[i] for p in points) for i in range(3)))
        # Lock BOTH the world reference and cameras; re-normalizing each new bounds would hide changes.
        origin = Vector(fixed['originWorld']) if fixed else (low + high) * 0.5
        normalization = fixed['normalization'] if fixed else 1.0 / max((high - low).length, 0.0001)
        root.scale = (normalization,) * 3
        if not math.isclose(root.scale.x, normalization, rel_tol=1e-6, abs_tol=0.0):
            raise ValueError('framing normalization is outside Blender floating-point range')
        root.location = -origin * normalization
        local_points = [(p - origin) * normalization for p in points]
        if not all(math.isfinite(v) for p in local_points for v in p):
            raise ValueError('Non-finite normalized geometry bounds')
        diagonal = max((high - low).length * normalization, 0.0001)
        camera_data = bpy.data.cameras.new('__AA_PREVIEW_CAMERA')
        camera = bpy.data.objects.new('__AA_PREVIEW_CAMERA', camera_data)
        owned_objects.append(camera)
        scene.collection.objects.link(camera)
        scene.camera = camera
        camera_data.type = 'ORTHO'
        camera_data.sensor_fit = 'AUTO'
        camera_data.shift_x = camera_data.shift_y = 0.0
        if not fixed:
            camera_data.clip_start = max(diagonal * 0.00001, 0.000001)
            camera_data.clip_end = diagonal * 6.0 + 1.0
        # Full float precision, not vec()'s display rounding. JSON tokens survive save/reload.
        framing = fixed if fixed else {
            'schema': 'autos.blender.preview.framing/1', 'projection': 'ORTHO',
            'referenceBoundsWorld': {'min': list(low), 'max': list(high)},
            'originWorld': list(origin), 'normalization': normalization,
            'resolution': [size, size], 'pixelAspect': [1.0, 1.0], 'margin': margin, 'views': []}
        run_dir = os.path.join(output_dir, 'preview-' + uuid.uuid4().hex[:12])
        os.makedirs(run_dir, exist_ok=False)
        images = []
        for index, view in enumerate(views):
            if fixed:
                pose = fixed['views'][index]
                camera.matrix_world = Matrix(pose['matrixWorld'])
                camera_data.ortho_scale = pose['orthoScale']
                camera_data.clip_start = pose['clipStart']
                camera_data.clip_end = pose['clipEnd']
                for attr, key in [('ortho_scale', 'orthoScale'), ('clip_start', 'clipStart'), ('clip_end', 'clipEnd')]:
                    if not math.isclose(getattr(camera_data, attr), pose[key], rel_tol=1e-6, abs_tol=0.0):
                        raise ValueError('framing ' + key + ' is outside Blender camera range; refusing silent clamping')
            else:
                direction = Vector(directions[view]).normalized()
                rotation = (-direction).to_track_quat('-Z', 'Y')
                projected = [rotation.inverted() @ p for p in local_points]
                pmin = Vector(tuple(min(p[i] for p in projected) for i in range(3)))
                pmax = Vector(tuple(max(p[i] for p in projected) for i in range(3)))
                center = rotation @ ((pmin + pmax) * 0.5)
                scale = max(pmax.x - pmin.x, pmax.y - pmin.y, 0.0001) * (1.0 + 2.0 * margin)
                camera_matrix = rotation.to_matrix().to_4x4()
                camera_matrix.translation = center + direction * (diagonal * 2.0 + 0.01)
                camera.matrix_world = camera_matrix
                camera_data.ortho_scale = scale
            scene.render.filepath = os.path.join(run_dir, view + '.png')
            scene.view_layers[0].update()
            if not fixed:
                framing['views'].append({'view': view,
                    'matrixWorld': [list(row) for row in camera.matrix_world],
                    'orthoScale': float(camera_data.ortho_scale),
                    'clipStart': float(camera_data.clip_start), 'clipEnd': float(camera_data.clip_end),
                    'sensorFit': camera_data.sensor_fit, 'shift': [float(camera_data.shift_x), float(camera_data.shift_y)]})
            with bpy.context.temp_override(scene=scene, view_layer=scene.view_layers[0]):
                status = bpy.ops.render.render('EXEC_DEFAULT', write_still=True, scene=scene.name)
            if 'FINISHED' not in status or not os.path.isfile(scene.render.filepath):
                raise RuntimeError('Geometry preview render did not finish')
            # Independently project through Blender's actual camera, not just the fit formula.
            ndc = [world_to_camera_view(scene, camera, p) for p in local_points]
            frame, depth, check = _aa_preview_frame_check(ndc, camera_data.clip_start, camera_data.clip_end)
            images.append({'view': view, 'path': scene.render.filepath,
                           'width': size, 'height': size, 'frame': vec(frame),
                           'depthRange': vec(depth), 'framingCheck': check})
        outside = [item['view'] for item in images if item['framingCheck']['outOfFrame']]
        warnings = ['Replaces Render Result; visual review is required']
        if outside:
            warnings.append('Evaluated geometry bounds exceed camera frame/clips: ' + ', '.join(outside)
                            + '; no automatic reframing was performed')
        return {'source': source_info, 'purpose': 'solid_geometry', 'renderer': engine,
                'device': device if engine == 'CYCLES' else None, 'visualVerified': False,
                'warnings': warnings, 'framing': framing, 'framingMode': 'fixed' if fixed else 'auto',
                'framingCheck': {'method': 'evaluated_mesh_bounds', 'conservative': True,
                                 'tolerance': 1e-6, 'outOfFrame': bool(outside), 'outOfFrameViews': outside},
                'evaluation': 'current_view_layer_viewport',
                'boundsWorld': {'min': vec(low), 'max': vec(high)},
                'instanceCount': geometry_count, 'meshCount': len(owned_meshes),
                'images': images, 'directory': run_dir, 'skipped': skipped[:50],
                'skippedCount': len(skipped), 'seconds': round(time.monotonic() - started, 3)}
    finally:
        if scene is not None:
            bpy.data.scenes.remove(scene)
        for obj in reversed(owned_objects):
            bpy.data.objects.remove(obj, do_unlink=True)
        for mesh in owned_meshes:
            bpy.data.meshes.remove(mesh)
        if camera_data is not None:
            bpy.data.cameras.remove(camera_data)
        for light in owned_lights:
            bpy.data.lights.remove(light)
        if preview_material is not None:
            bpy.data.materials.remove(preview_material)
        if preview_world is not None:
            bpy.data.worlds.remove(preview_world)

try:
    result = _aa_blender_workflow(args['action'], args.get('options') or {})
finally:
    del _aa_blender_workflow
