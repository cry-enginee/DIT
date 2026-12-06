"""Bounded, read-only model observations; NOT a .blend backup or a transaction.

Schema 1 intentionally covers original object state and a documented subset of RNA.
No operators, evaluated-mesh conversion, listeners, selection/mode changes, or ID writes.
"""
import hashlib
import json
import math
import os
import uuid
from array import array
from itertools import islice

SCHEMA = 'autos.blender.snapshot/1'
EXCLUDED = [
    'objects outside the requested scope; collection-instance contents',
    'UI/selection/viewport, scene/render/world settings, animation/drivers/simulation',
    'evaluated geometry; UV/color/custom attributes, weights, shape keys, custom normals',
    'object custom properties; external image/file contents; non-ID nested RNA',
    'mesh hashes cover base coordinates/topology/face material and smoothing only',
    'node hashes cover scalar RNA, ID references, socket defaults, links and nested groups; not every node payload',
]


def _dump(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=True, allow_nan=False)


def _integer(options, name, default, low, high):
    value = options.get(name, default)
    if type(value) is not int or not low <= value <= high:
        raise ValueError('%s must be an integer in %s..%s' % (name, low, high))
    return value


def take_snapshot(options):
    import bpy
    options = options or {}
    allowed = {'names', 'collection', 'includeChildren', 'limit', 'meshHash', 'nodeHash',
               'maxMeshElements', 'maxNodes', 'maxBytes', 'timeoutMs'}
    if not isinstance(options, dict) or set(options) - allowed:
        raise ValueError('Unknown snapshot option or options is not an object')
    names, collection_name = options.get('names'), options.get('collection')
    if (names is None) == (collection_name is None):
        raise ValueError('Specify exactly one of names or collection; no implicit whole-scene snapshot')
    if names is not None and (not isinstance(names, list) or not 1 <= len(names) <= 1000
                              or any(not isinstance(n, str) or not 1 <= len(n) <= 256 for n in names)):
        raise ValueError('names must contain 1..1000 non-empty exact names (up to 256 characters)')
    if collection_name is not None and (not isinstance(collection_name, str) or not 1 <= len(collection_name) <= 256):
        raise ValueError('collection must be a non-empty exact name')
    for key in ('includeChildren', 'meshHash', 'nodeHash'):
        if key in options and type(options[key]) is not bool:
            raise ValueError(key + ' must be boolean')
    limit = _integer(options, 'limit', 200, 1, 1000)
    max_bytes = _integer(options, 'maxBytes', 2097152, 65536, 4194304)
    mesh_budget = _integer(options, 'maxMeshElements', 1000000, 1, 10000000)
    node_budget = _integer(options, 'maxNodes', 1000, 1, 10000)
    if bpy.context.mode != 'OBJECT':
        raise ValueError('snapshot requires Object mode; it never switches mode or flushes edit meshes')
    scene, layer = bpy.context.scene, bpy.context.view_layer
    # Runtime-only namespace marker. Not a custom ID property and never stored in .blend.
    if not hasattr(bpy, '_autos_snapshot_runtime_v1'):
        bpy._autos_snapshot_runtime_v1 = uuid.uuid4().hex
    session_id = bpy._autos_snapshot_runtime_v1
    issues, issue_count = [], 0
    mesh_cache, tree_cache = {}, {}
    mesh_used, nodes_used = 0, 0

    def issue(path, reason):
        nonlocal issue_count
        issue_count += 1
        if len(issues) < 50:
            issues.append({'path': path[:512], 'reason': str(reason)[:240]})

    def ref(value, portable=False):
        if value is None:
            return None
        result = {'refType': value.bl_rna.identifier, 'name': value.name,
                  'library': bpy.path.abspath(value.library.filepath) if value.library else ''}
        if not portable:
            uid = getattr(value, 'session_uid', None)
            if uid is None:
                issue(value.name, 'ID.session_uid unavailable; identity matching is not safe')
            result['sessionUid'] = str(uid) if uid is not None else ''
        return result

    def value(v, path, portable=False, depth=0):
        if depth > 8:
            issue(path, 'nested value depth limit')
            return None
        if v is None or type(v) in (bool, int):
            return v
        if isinstance(v, float):
            if not math.isfinite(v):
                issue(path, 'non-finite number')
                return None
            return v
        if isinstance(v, str):
            if len(v) > 4096:
                issue(path, 'string length limit')
                return v[:4096]
            return v
        if isinstance(v, bpy.types.ID):
            return ref(v, portable)
        if hasattr(v, 'keys'):
            keys = sorted(v.keys())
            if len(keys) > 256:
                issue(path, 'dictionary item limit')
            return {str(k): value(v[k], path + '.' + str(k), portable, depth + 1) for k in keys[:256]}
        if isinstance(v, set):
            v = sorted(v)
        if hasattr(v, '__len__'):
            if len(v) > 256:
                issue(path, 'array item limit')
            return [value(x, path + '[]', portable, depth + 1) for x in islice(v, 256)]
        issue(path, 'unsupported value ' + type(v).__name__)
        return None

    def rna(item, path, skip=(), portable=False, nested=0):
        result = {}
        if len(item.bl_rna.properties) > 256:
            issue(path, 'RNA property count limit (256)')
        for p in islice(item.bl_rna.properties, 256):
            key = p.identifier
            if key == 'rna_type' or key in skip:
                continue
            if p.type == 'COLLECTION':
                # Collections are not part of simple RNA; flag nonempty payloads rather than hide them.
                if len(getattr(item, key)):
                    issue(path + '.' + key, 'nonempty nested RNA collection not captured')
                continue
            if p.type == 'POINTER':
                v = getattr(item, key)
                if isinstance(v, bpy.types.ID) or v is None:
                    result[key] = ref(v, portable)
                elif nested and hasattr(v, 'bl_rna'):
                    result[key] = rna(v, path + '.' + key, (), portable, nested - 1)
                elif key == 'custom_profile' and getattr(item, 'profile_type', '') != 'CUSTOM':
                    pass
                else:
                    issue(path + '.' + key, 'nested RNA pointer not captured')
                continue
            if p.is_readonly:
                continue
            try:
                result[key] = value(getattr(item, key), path + '.' + key, portable)
            except Exception as exc:
                issue(path + '.' + key, type(exc).__name__ + ': ' + str(exc))
        return result

    def sequence(seq, path, fn):
        if len(seq) > 256:
            issue(path, 'collection item limit (256)')
        return [fn(x, path + '[' + str(i) + ']') for i, x in enumerate(islice(seq, 256))]

    def tree_hash(tree, path, stack=()):
        nonlocal nodes_used
        if tree is None:
            return None
        key = tree.as_pointer()
        if key in tree_cache:
            digest, complete = tree_cache[key]
            if not complete:
                issue(path, 'shared node tree has incomplete coverage')
            return digest
        if key in stack or len(stack) >= 8:
            issue(path, 'recursive node group or group depth limit')
            return None
        if nodes_used + len(tree.nodes) > node_budget or len(tree.links) > 20000:
            issue(path, 'node/link budget exceeded')
            return None
        start = issue_count
        nodes_used += len(tree.nodes)
        digest = hashlib.sha256()
        digest.update(b'autos.node-tree/1')
        skip = {'name', 'location', 'location_absolute', 'dimensions', 'width', 'height', 'parent',
                'select', 'show_options', 'show_preview', 'hide', 'label', 'color', 'use_custom_color',
                'inputs', 'outputs', 'internal_links', 'panel_states', 'node_tree'}
        def socket(s, p):
            return {'identifier': s.identifier, 'type': s.bl_idname,
                    'default': value(getattr(s, 'default_value', None), p, True)}
        for node in sorted(tree.nodes, key=lambda n: n.name):
            p = path + '.' + node.name
            node_state = {'name': node.name, 'type': node.bl_idname,
                          'properties': rna(node, p, skip, True),
                          'inputs': sequence(node.inputs, p + '.inputs', socket),
                          'outputs': sequence(node.outputs, p + '.outputs', socket),
                          'group': tree_hash(node.node_tree, p + '.group', stack + (key,)) if hasattr(node, 'node_tree') else None}
            digest.update(_dump(node_state).encode('ascii'))
        links = sorted((l.from_node.name, l.from_socket.identifier, l.to_node.name, l.to_socket.identifier,
                        bool(l.is_muted), getattr(l, 'multi_input_sort_id', 0)) for l in tree.links)
        digest.update(_dump(links).encode('ascii'))
        result = digest.hexdigest()
        tree_cache[key] = (result, start == issue_count)
        return result

    def mesh_state(mesh, path):
        nonlocal mesh_used
        result = {'vertices': len(mesh.vertices), 'edges': len(mesh.edges),
                  'loops': len(mesh.loops), 'polygons': len(mesh.polygons)}
        if not options.get('meshHash', False):
            return result
        key = mesh.as_pointer()
        if key in mesh_cache:
            result.update(mesh_cache[key])
            return result
        count = sum(result.values())
        if mesh_used + count > mesh_budget:
            issue(path, 'base mesh element budget exceeded; hash not computed')
            return result
        mesh_used += count
        chunks = [('coordinates', mesh.vertices, 'co', 'f', 3),
                  ('edgeVertices', mesh.edges, 'vertices', 'i', 2),
                  ('loopVertices', mesh.loops, 'vertex_index', 'i', 1),
                  ('loopEdges', mesh.loops, 'edge_index', 'i', 1),
                  ('faceStart', mesh.polygons, 'loop_start', 'i', 1),
                  ('faceSize', mesh.polygons, 'loop_total', 'i', 1),
                  ('materialIndex', mesh.polygons, 'material_index', 'i', 1),
                  ('smoothFaces', mesh.polygons, 'use_smooth', 'b', 1),
                  ('sharpEdges', mesh.edges, 'use_edge_sharp', 'b', 1)]
        hashes = {}
        for label, seq, field, code, width in chunks:
            buf = array(code, [0]) * (len(seq) * width)
            seq.foreach_get(field, buf)
            if __import__('sys').byteorder != 'little' and buf.itemsize > 1:
                buf.byteswap()
            hashes[label] = hashlib.sha256(buf.tobytes()).hexdigest()
        result['hashes'] = hashes
        mesh_cache[key] = {'hashes': hashes}
        return result

    def modifier(m, path):
        props = rna(m, path, {'show_expanded', 'is_active', 'properties'})
        custom = {}
        if m.type == 'NODES':
            # Blender 5.2 uses a typed RNA interface; older versions use modifier IDProperties.
            if hasattr(m, 'properties'):
                custom = rna(m.properties, path + '.inputs', nested=2)
            else:
                custom = value(m, path + '.inputs')
        result = {'name': m.name, 'type': m.type, 'properties': props, 'customInputs': custom}
        if options.get('nodeHash', False) and getattr(m, 'node_group', None):
            result['nodeHash'] = tree_hash(m.node_group, path + '.nodeTree')
        return result

    def material(slot, path):
        mat = slot.material
        result = {'link': slot.link, 'ref': ref(mat)}
        if mat:
            result['values'] = {k: value(getattr(mat, k), path + '.' + k)
                                for k in ('diffuse_color', 'metallic', 'roughness', 'use_nodes') if hasattr(mat, k)}
            if options.get('nodeHash', False) and mat.use_nodes:
                result['nodeHash'] = tree_hash(mat.node_tree, path + '.nodeTree')
        return result

    include_children = options.get('includeChildren', True)
    missing = []
    selector = {'names': sorted(set(names))} if names is not None else {'collection': collection_name}
    collection = None
    if names is not None:
        targets = set()
        for name in selector['names']:
            obj = scene.objects.get(name)
            if obj is None:
                missing.append(name)
            else:
                targets.add(obj)
    else:
        collection = bpy.data.collections.get(collection_name)
        scene_collections = {scene.collection, *scene.collection.children_recursive}
        if collection is None or collection not in scene_collections:
            missing.append(collection_name)
            targets = set()
        else:
            targets = set(collection.all_objects)
    if include_children:
        for obj in tuple(targets):
            targets.update(c for c in obj.children_recursive if c.name in scene.objects)
    targets = sorted(targets, key=lambda o: (o.name, o.library.filepath if o.library else ''))
    layer.update()  # Refresh transform dependencies only; no operators or original-data writes.
    objects, bytes_used = [], 32768
    truncated = len(targets) > limit
    for obj in targets[:limit]:
        start = issue_count
        path = obj.name
        try:
            state = {'name': obj.name, 'library': ref(obj)['library'], 'type': obj.type,
                     'parent': ref(obj.parent), 'parentType': obj.parent_type, 'parentBone': obj.parent_bone,
                     'matrixWorld': value(obj.matrix_world, path + '.matrixWorld'),
                     'matrixBasis': value(obj.matrix_basis, path + '.matrixBasis'),
                     'matrixParentInverse': value(obj.matrix_parent_inverse, path + '.matrixParentInverse'),
                     'rotationMode': obj.rotation_mode,
                     'transform': {k: value(getattr(obj, k), path + '.transform.' + k) for k in
                                   ('location', 'scale', 'rotation_euler', 'rotation_quaternion', 'rotation_axis_angle',
                                    'delta_location', 'delta_scale', 'delta_rotation_euler', 'delta_rotation_quaternion')},
                     'collections': sorted((ref(c) for c in obj.users_collection), key=lambda r: (r['name'], r['library'])),
                     'visibility': {'hideViewport': obj.hide_viewport, 'hideRender': obj.hide_render,
                                    'hideSelect': obj.hide_select, 'displayType': obj.display_type,
                                    'color': list(obj.color)},
                     'data': ref(obj.data), 'instanceType': obj.instance_type, 'instanceCollection': ref(obj.instance_collection),
                     'modifiers': sequence(obj.modifiers, path + '.modifiers', modifier),
                     'constraints': sequence(obj.constraints, path + '.constraints',
                                             lambda c, p: {'name': c.name, 'type': c.type, 'properties': rna(c, p, {'show_expanded', 'is_override_data'})}),
                     'materials': sequence(obj.material_slots, path + '.materials', material)}
            if obj.name in layer.objects:
                state['visibility']['hideLayer'] = obj.hide_get(view_layer=layer)
            if obj.type == 'MESH':
                state['mesh'] = mesh_state(obj.data, path + '.mesh')
            elif obj.type in {'LIGHT', 'CAMERA'}:
                keys = ('type', 'energy', 'color', 'shape', 'size', 'size_y', 'angle', 'shadow_soft_size') if obj.type == 'LIGHT' else ('type', 'lens', 'ortho_scale', 'shift_x', 'shift_y', 'clip_start', 'clip_end', 'sensor_width', 'sensor_height', 'sensor_fit')
                state['dataValues'] = {k: value(getattr(obj.data, k), path + '.data.' + k) for k in keys if hasattr(obj.data, k)}
            elif obj.type != 'EMPTY':
                issue(path, 'non-mesh geometry payload not supported: ' + obj.type)
            record = {'identity': str(getattr(obj, 'session_uid', '')), 'state': state, 'complete': start == issue_count}
        except Exception as exc:
            issue(path, type(exc).__name__ + ': ' + str(exc))
            record = {'identity': str(getattr(obj, 'session_uid', '')), 'state': {'name': obj.name, 'library': ref(obj)['library'], 'type': obj.type}, 'complete': False}
        size = len(_dump(record))
        if bytes_used + size > max_bytes:
            truncated = True
            issue(path, 'snapshot output byte limit; remaining objects not captured')
            break
        objects.append(record)
        bytes_used += size
    # Missing requested targets are explicit, never interpreted as a successful empty observation.
    if missing:
        issue('scope', 'requested targets missing from current scene')
    snapshot = {'schema': SCHEMA,
            'source': {'sessionId': session_id, 'pid': os.getpid(), 'scene': ref(scene),
                       'viewLayer': layer.name, 'frame': scene.frame_current, 'subframe': scene.frame_subframe,
                       'version': bpy.app.version_string, 'filepath': bpy.data.filepath},
            'scope': {'selector': selector, 'includeChildren': include_children, 'collection': ref(collection)},
            'features': {'meshHash': options.get('meshHash', False), 'nodeHash': options.get('nodeHash', False)},
            'coverage': {'targetCount': len(targets), 'returned': len(objects), 'truncated': truncated,
                         'missing': missing, 'complete': not truncated and issue_count == 0,
                         'issues': issues, 'issueCount': issue_count, 'issuesTruncated': issue_count > len(issues),
                         'excluded': EXCLUDED + ([] if options.get('meshHash') else ['base mesh content hashes not requested'])
                                              + ([] if options.get('nodeHash') else ['node content hashes not requested']),
                         'limits': {'objects': limit, 'bytes': max_bytes, 'meshElements': mesh_budget, 'nodes': node_budget},
                         'used': {'meshElements': mesh_used, 'nodes': nodes_used}},
            'objects': objects}
    if len(_dump(snapshot)) > max_bytes:
        raise ValueError('Snapshot scope/coverage metadata exceeds maxBytes; narrow the scope or raise maxBytes')
    return snapshot


if 'args' in globals():
    result = take_snapshot(args.get('options'))
