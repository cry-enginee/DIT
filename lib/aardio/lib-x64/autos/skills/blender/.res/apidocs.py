# autos.skills.blender API index builder and live inspector (schema 1).
# Build mode: run in a disposable background Blender with globals `config` and `result_path`.
# Live mode: run through the skill runner with `args` (read-only reflection, never creates data).
import bpy, sys, os, re, json, time, math, types, inspect, traceback

SCHEMA = 1

try:
    import _rna_info as rna_info_mod
except ImportError:
    import rna_info as rna_info_mod

KIND_RANK = {'type': 1, 'node': 1, 'module': 1, 'op': 2, 'func': 3, 'prop': 4, 'socket': 5, 'enum': 6}

# Official Blender 5.2 doc generator (doc/python_api/sphinx_doc_gen.py): importable modules and
# screen context members. Context members are not introspectable without an editor context.
IMPORTABLE_MODULES = [
    'bpy.path', 'bpy.utils', 'bpy.utils.units', 'bpy.utils.previews', 'bpy_extras', 'gpu_extras',
    'aud', 'blf', 'blf.types', 'imbuf', 'imbuf.types', 'gpu', 'gpu.types', 'gpu.matrix', 'gpu.select',
    'gpu.shader', 'gpu.state', 'gpu.texture', 'gpu.platform', 'gpu.capabilities', 'gpu.compute',
    'bmesh', 'bmesh.ops', 'bmesh.types', 'bmesh.utils', 'bmesh.geometry',
    'bpy.app', 'bpy.app.handlers', 'bpy.app.translations', 'bpy.app.icons', 'bpy.app.timers',
    'bpy.props', 'bpy.msgbus', 'idprop', 'idprop.types', 'mathutils', 'mathutils.geometry',
    'mathutils.bvhtree', 'mathutils.kdtree', 'mathutils.interpolate', 'mathutils.noise', 'bl_math',
    'freestyle', 'freestyle.types', 'freestyle.predicates', 'freestyle.functions',
    'freestyle.chainingiterators', 'freestyle.shaders', 'freestyle.utils',
]
CONTEXT_MAP_SOURCE = 'sphinx_doc_gen.py context_type_map (Blender 5.2)'
CONTEXT_TYPE_MAP = {
    'active_action': [('Action', False)], 'active_annotation_layer': [('AnnotationLayer', False)],
    'active_bone': [('EditBone', False), ('Bone', False)], 'active_file': [('FileSelectEntry', False)],
    'active_node': [('Node', False)], 'active_object': [('Object', False)], 'active_operator': [('Operator', False)],
    'active_pose_bone': [('PoseBone', False)], 'active_strip': [('Strip', False)],
    'active_editable_fcurve': [('FCurve', False)], 'active_nla_strip': [('NlaStrip', False)],
    'active_nla_track': [('NlaTrack', False)], 'annotation_data': [('GreasePencil', False)],
    'annotation_data_owner': [('ID', False)], 'armature': [('Armature', False)],
    'asset': [('AssetRepresentation', False)], 'asset_library_reference': [('AssetLibraryReference', False)],
    'bone': [('Bone', False)], 'brush': [('Brush', False)], 'camera': [('Camera', False)],
    'cloth': [('ClothModifier', False)], 'collection': [('LayerCollection', False)],
    'collision': [('CollisionModifier', False)], 'curve': [('Curve', False)],
    'dynamic_paint': [('DynamicPaintModifier', False)], 'edit_bone': [('EditBone', False)],
    'edit_image': [('Image', False)], 'edit_mask': [('Mask', False)], 'edit_movieclip': [('MovieClip', False)],
    'edit_object': [('Object', False)], 'edit_text': [('Text', False)], 'editable_bones': [('EditBone', True)],
    'editable_objects': [('Object', True)], 'editable_fcurves': [('FCurve', True)], 'fluid': [('FluidModifier', False)],
    'gpencil': [('GreasePencil', False)], 'grease_pencil': [('GreasePencil', False)], 'curves': [('Curves', False)],
    'id': [('ID', False)], 'image_paint_object': [('Object', False)], 'lattice': [('Lattice', False)],
    'light': [('Light', False)], 'lightprobe': [('LightProbe', False)], 'line_style': [('FreestyleLineStyle', False)],
    'material': [('Material', False)], 'material_slot': [('MaterialSlot', False)], 'mesh': [('Mesh', False)],
    'meta_ball': [('MetaBall', False)], 'object': [('Object', False)], 'objects_in_mode': [('Object', True)],
    'objects_in_mode_unique_data': [('Object', True)], 'particle_edit_object': [('Object', False)],
    'particle_settings': [('ParticleSettings', False)], 'particle_system': [('ParticleSystem', False)],
    'particle_system_editable': [('ParticleSystem', False)], 'pointcloud': [('PointCloud', False)],
    'pose_bone': [('PoseBone', False)], 'pose_object': [('Object', False)],
    'property': [('AnyType', False), ('str', False), ('int', False)], 'scene': [('Scene', False)],
    'sculpt_object': [('Object', False)], 'selectable_objects': [('Object', True)],
    'selected_assets': [('AssetRepresentation', True)], 'selected_bones': [('EditBone', True)],
    'selected_editable_actions': [('Action', True)], 'selected_editable_bones': [('EditBone', True)],
    'selected_editable_fcurves': [('FCurve', True)], 'selected_editable_keyframes': [('Keyframe', True)],
    'selected_editable_objects': [('Object', True)], 'selected_editable_strips': [('Strip', True)],
    'selected_files': [('FileSelectEntry', True)], 'selected_ids': [('ID', True)],
    'selected_nla_strips': [('NlaStrip', True)], 'selected_movieclip_tracks': [('MovieTrackingTrack', True)],
    'selected_nodes': [('Node', True)], 'selected_objects': [('Object', True)],
    'selected_pose_bones': [('PoseBone', True)], 'selected_pose_bones_from_active_object': [('PoseBone', True)],
    'selected_strips': [('Strip', True)], 'selected_visible_actions': [('Action', True)],
    'selected_visible_fcurves': [('FCurve', True)], 'sequencer_scene': [('Scene', False)],
    'strips': [('Strip', True)], 'strip': [('Strip', False)], 'strip_modifier': [('StripModifier', False)],
    'soft_body': [('SoftBodyModifier', False)], 'speaker': [('Speaker', False)], 'texture': [('Texture', False)],
    'texture_node': [('Node', False)], 'texture_slot': [('TextureSlot', False)], 'texture_user': [('ID', False)],
    'texture_user_property': [('Property', False)], 'tool_settings': [('ToolSettings', False)],
    'ui_list': [('UIList', False)], 'vertex_paint_object': [('Object', False)], 'view_layer': [('ViewLayer', False)],
    'visible_bones': [('EditBone', True)], 'visible_objects': [('Object', True)], 'visible_pose_bones': [('PoseBone', True)],
    'visible_fcurves': [('FCurve', True)], 'weight_paint_object': [('Object', False)], 'volume': [('Volume', False)],
    'world': [('World', False)],
}
CORE_CAPI_TYPES = ['bpy_struct', 'bpy_prop', 'bpy_prop_array', 'bpy_prop_collection', 'bpy_prop_collection_idprop', 'bpy_func']
TREE_ORDER = ['ShaderNodeTree', 'GeometryNodeTree', 'CompositorNodeTree', 'TextureNodeTree']
INTERFACE_SOCKET_TYPES = {}
NODE_PREFIX_TREE = [('ShaderNode', 'ShaderNodeTree'), ('GeometryNode', 'GeometryNodeTree'), ('FunctionNode', 'GeometryNodeTree'),
                    ('CompositorNode', 'CompositorNodeTree'), ('TextureNode', 'TextureNodeTree')]

# ---------------------------------------------------------------- value and text helpers

def jv(v, depth=0):
    """JSON-safe value. Floats keep 7 significant digits; non-finite floats become strings."""
    if v is None or isinstance(v, (bool, str)):
        return v
    if isinstance(v, int):
        return v
    if isinstance(v, float):
        if math.isfinite(v):
            return float('%.7g' % v)
        return 'inf' if v > 0 else ('-inf' if v < 0 else 'nan')
    if isinstance(v, (bytes, bytearray)):
        return bytes(v).decode('utf-8', 'replace')
    if isinstance(v, (set, frozenset)):
        return sorted(str(x) for x in v)
    if isinstance(v, dict):
        if depth > 4:
            return repr(v)[:200]
        return {str(k): jv(x, depth + 1) for k, x in v.items()}
    if isinstance(v, bpy.types.bpy_struct):
        return struct_ref(v)
    if isinstance(v, bpy.types.bpy_prop_collection):
        return collection_ref(v)
    if depth <= 4:
        try:
            if hasattr(v, '__len__') and hasattr(v, '__getitem__') and not isinstance(v, (str, bytes)):
                n = len(v)
                if n <= 64:
                    return [jv(x, depth + 1) for x in v]
                return {'len': n, 'head': [jv(v[i], depth + 1) for i in range(16)]}
        except Exception:
            pass
    return repr(v)[:300]


def struct_ref(v):
    try:
        ident = v.bl_rna.identifier
    except Exception:
        return repr(v)[:200]
    name = None
    try:
        if 'name' in v.bl_rna.properties:
            name = v.name
    except Exception:
        pass
    return '<%s%s>' % (ident, (' ' + repr(name)) if name is not None else '')


def collection_ref(c, limit=20):
    try:
        n = len(c)
    except Exception:
        return repr(c)[:200]
    names = []
    try:
        for i, item in enumerate(c):
            if i >= limit:
                break
            names.append(struct_ref(item) if isinstance(item, bpy.types.bpy_struct) else jv(item, 5))
    except Exception:
        pass
    d = {'len': n, 'items': names}
    if n > limit:
        d['truncated'] = True
    return d


_re_w1 = re.compile(r'([A-Z]+)([A-Z][a-z])')
_re_w2 = re.compile(r'([a-z0-9])([A-Z])')
_re_w3 = re.compile(r'[^0-9A-Za-z]+')


def words(*parts):
    """Split identifiers into lowercase words: ShaderNodeBsdfPrincipled -> shader node bsdf principled."""
    out = []
    for s in parts:
        if not s:
            continue
        s = _re_w1.sub(r'\1 \2', str(s))
        s = _re_w2.sub(r'\1 \2', s)
        s = _re_w3.sub(' ', s).strip().lower()
        if s:
            out.append(s)
    return ' '.join(out)


def first_sentence(text, limit=200):
    if not text:
        return ''
    t = ' '.join(str(text).strip().split())
    m = re.search(r'(?<=[.!?])\s', t)
    if m and m.start() < limit:
        t = t[:m.start()]
    if len(t) > limit:
        t = t[:limit - 1] + '\u2026'
    return t


def short_err(e):
    s = str(e).strip().splitlines()
    return (type(e).__name__ + ': ' + (s[0] if s else ''))[:240]


def quote_key(k):
    return "'" + str(k).replace('\\', '\\\\').replace("'", "\\'") + "'"


def enum_live_items(obj, prop_id):
    """Actual (possibly dynamic) enum identifiers for this instance. The invalid value is rejected
    during Python conversion, before RNA set/update, so nothing is modified."""
    try:
        setattr(obj, prop_id, '__AA_INVALID_ENUM__')
    except TypeError as e:
        msg = str(e)
        i = msg.rfind(' not found in (')
        if i < 0:
            return None
        return re.findall(r"'([^']*)'", msg[i:])
    except Exception:
        return None
    return None


def doc_signature(name, doc):
    """Signature from a C docstring: '.. function:: name(args)' or a first line 'name(args)'."""
    if not doc:
        return None
    m = re.search(r'^\s*\.\.\s+(?:function|method|classmethod|staticmethod|class)::\s*(\S.*)$', doc, re.M)
    if m:
        return m.group(1).strip()
    lines = doc.strip().splitlines()
    line = lines[0].strip()
    m = re.search(r'(?:^|[\s.])(%s\(.*)$' % re.escape(name), line)
    if m and (m.group(1).rstrip().endswith((')', ']')) or '->' in m.group(1)):
        sig = m.group(1)
        if len(lines) > 1 and lines[1].strip().startswith('->'):
            sig += ' ' + lines[1].strip()
        return sig
    return None


def bmesh_slot_enums(func, sig):
    """Enum slot items of a bmesh operator: an invalid value is rejected while parsing keywords,
    before the operator runs (on an empty temporary BMesh)."""
    import bmesh
    out = {}
    m = re.search(r'\((.*)\)', sig or '')
    if not m:
        return out
    bm = bmesh.new()
    try:
        for slot, default in re.findall(r"(\w+)='([A-Za-z0-9_]+)'", m.group(1)):
            try:
                func(bm, **{slot: '__AA_INVALID_ENUM__'})
            except Exception as e:
                msg = str(e)
                i = msg.find(' not found in (')
                if i >= 0:
                    out[slot] = re.findall(r"'([^']*)'", msg[i:])
    finally:
        bm.free()
    return out


# ---------------------------------------------------------------- index container

class Index:
    def __init__(self):
        self.rows = []
        self.paths = set()
        self.dups = []
        self.kinds = {}

    def add(self, path, kind, parent, leaf, name, sig, summary, data, wtext='', descr='', extra='', prior=1.0):
        if path in self.paths:
            self.dups.append(path)
            return False
        self.paths.add(path)
        self.kinds[kind] = self.kinds.get(kind, 0) + 1
        self.rows.append((path, kind, parent or '', leaf or '', name or '', sig or '', summary or '', path,
                          wtext or '', (descr or '')[:6000], (extra or '')[:6000], KIND_RANK.get(kind, 9), round(prior, 3),
                          json.dumps(data, ensure_ascii=False, separators=(',', ':'))))
        return True


# ---------------------------------------------------------------- RNA records

def enum_sig(items, default, flag):
    ids = [i[0] for i in items]
    shown = ids if len(ids) <= 14 else ids[:12] + ['... +%d' % (len(ids) - 12)]
    s = ('enum set in {%s}' if flag else 'enum in [%s]') % ', '.join("'%s'" % x if not x.startswith('...') else x for x in shown)
    if flag:
        if default:
            s += ', default {%s}' % ', '.join("'%s'" % x for x in sorted(default))
    elif default not in (None, ''):
        s += ", default '%s'" % default
    return s


def prop_record(p):
    bp = p.bl_prop
    d = {'identifier': p.identifier, 'name': p.name, 'description': p.description, 'type': p.type}
    if p.fixed_type is not None:
        d['fixedType'] = p.fixed_type.identifier
    if p.type == 'collection' and p.srna is not None:
        d['collectionType'] = p.srna.identifier
    if p.subtype and p.subtype != 'NONE':
        d['subtype'] = p.subtype
    unit = getattr(bp, 'unit', 'NONE')
    if unit and unit != 'NONE':
        d['unit'] = unit
    if p.is_array:
        d['array'] = list(p.array_dimensions) if p.array_dimensions else ([p.array_length] if p.array_length else ['dynamic'])
    if p.type in ('int', 'float'):
        d['min'] = jv(p.min)
        d['max'] = jv(p.max)
        for attr, key in (('soft_min', 'softMin'), ('soft_max', 'softMax'), ('step', 'step'), ('precision', 'precision')):
            v = getattr(bp, attr, None)
            if v is not None:
                d[key] = jv(v)
    if p.type == 'enum':
        d['enumItems'] = [[i[0], i[1], i[2]] for i in p.enum_items]
        if p.is_enum_flag:
            d['enumFlag'] = True
        try:
            static = [i.identifier for i in bp.enum_items_static]
            if static != [i[0] for i in d['enumItems']]:
                d['enumStatic'] = static
        except Exception:
            pass
    if p.type not in ('pointer', 'collection'):
        d['default'] = jv(p.default)
    flags = []
    for attr, flag in (('is_readonly', 'readonly'), ('is_required', 'required'), ('is_never_none', 'never_none'),
                       ('is_animatable', 'animatable'), ('is_hidden', 'hidden'), ('is_skip_save', 'skip_save'),
                       ('is_output', 'output'), ('is_argument_optional', 'optional')):
        try:
            if getattr(bp, attr, False):
                flags.append(flag)
        except Exception:
            pass
    if flags:
        d['flags'] = flags
    if getattr(p, 'deprecated', None):
        dep = p.deprecated
        d['deprecated'] = {'note': dep[0], 'since': list(dep[1]), 'removal': list(dep[2])}
    if p.type == 'enum':
        sig = enum_sig(d['enumItems'], p.default, p.is_enum_flag)
        hint = 'enum'
    else:
        hint, info = '', []
        try:
            r = p.get_type_description(class_fmt='{:s}', mathutils_fmt='{:s}', collection_id='bpy_prop_collection')
        except TypeError:
            r = p.get_type_description(class_fmt='{:s}')
        if isinstance(r, tuple):
            hint, info = r[0], list(r[1])
        else:
            hint = str(r)
        sig = hint + (', ' + ', '.join(info) if info else '')
    d['hint'] = hint
    d['sig'] = sig
    d['defaultStr'] = p.default_str
    return d


def func_record(f):
    args = [prop_record(a) for a in f.args]
    rets = [prop_record(r) for r in f.return_values]
    sig = '%s(%s)' % (f.identifier, ', '.join(a.get_arg_default(force=False) for a in f.args))
    if len(rets) == 1:
        sig += ' -> ' + (rets[0]['hint'] or rets[0]['type'])
    elif rets:
        sig += ' -> (' + ', '.join(r['identifier'] for r in rets) + ')'
    d = {'identifier': f.identifier, 'description': f.description, 'args': args, 'returns': rets, 'sig': sig}
    if f.is_classmethod:
        d['classmethod'] = True
    return d


def py_source(obj):
    try:
        fn = getattr(obj, '__func__', obj)
        f = inspect.getsourcefile(fn)
        line = inspect.getsourcelines(fn)[1]
        return {'path': f, 'line': line}
    except Exception:
        return None


def py_member_record(owner_name, name, attr):
    """Record for a Python-level member (function, method descriptor, property, getset/member descriptor)."""
    kind = None
    func = None
    tag = None
    if isinstance(attr, (staticmethod, classmethod)):
        func = attr.__func__
        tag = type(attr).__name__
        kind = 'func'
    elif isinstance(attr, (types.FunctionType, types.BuiltinFunctionType, types.BuiltinMethodType,
                           types.MethodDescriptorType, types.ClassMethodDescriptorType, types.MethodType)):
        func = attr
        kind = 'func'
        if isinstance(attr, types.ClassMethodDescriptorType):
            tag = 'classmethod'
    elif isinstance(attr, property):
        kind = 'prop'
    elif isinstance(attr, (types.GetSetDescriptorType, types.MemberDescriptorType)):
        kind = 'prop'
    else:
        return None
    doc = inspect.getdoc(attr) or ''
    d = {'identifier': name, 'doc': doc, 'source': 'py'}
    if kind == 'func':
        sig = None
        if isinstance(func, types.FunctionType):
            try:
                s = inspect.signature(func)
                params = [str(v) for k, v in s.parameters.items()]
                if params and params[0] in ('self', 'cls'):
                    params = params[1:]
                sig = '%s(%s)' % (name, ', '.join(params))
                if s.return_annotation is not inspect.Signature.empty:
                    sig += ' -> ' + inspect.formatannotation(s.return_annotation)
            except Exception:
                pass
            src = py_source(func)
            if src:
                d['location'] = src
        if sig is None:
            sig = doc_signature(name, doc)
        if sig is None:
            try:
                sig = name + str(inspect.signature(func))
            except Exception:
                sig = name + '(...)'
        d['sig'] = sig
        if tag:
            d['decorator'] = tag
    else:
        if isinstance(attr, property):
            d['readonly'] = attr.fset is None
            src = py_source(attr.fget) if attr.fget else None
            if src:
                d['location'] = src
        m = re.search(r':type:\s*(.+)', doc)
        d['sig'] = ('property: ' + m.group(1).strip()) if m else 'property'
    d['kind'] = kind
    return d


# ---------------------------------------------------------------- dynamic enums on factory-scene instances

def definer_of(rna, prop_id):
    s = rna
    while s.base is not None and prop_id in s.base.properties:
        s = s.base
    return s.identifier


def probe_dynamic_enums(cov):
    dyn = {}
    roots = [('bpy.context.scene', bpy.context.scene), ('bpy.context.view_layer', bpy.context.view_layer),
             ('bpy.context.preferences', bpy.context.preferences), ('bpy.context.window_manager', bpy.context.window_manager),
             ('bpy.context.tool_settings', bpy.context.tool_settings)]
    for attr in dir(bpy.data):
        try:
            coll = getattr(bpy.data, attr)
        except Exception:
            continue
        if isinstance(coll, bpy.types.bpy_prop_collection) and len(coll):
            roots.append(('bpy.data.%s[%s]' % (attr, quote_key(coll[0].name)), coll[0]))
    seen = set()
    queue = [(p, o, 0) for p, o in roots]
    instances = 0
    while queue:
        path, obj, depth = queue.pop(0)
        try:
            rna = obj.bl_rna
        except Exception:
            continue
        key = rna.identifier
        if key in seen:
            continue
        seen.add(key)
        instances += 1
        for prop in rna.properties:
            pid = prop.identifier
            if pid == 'rna_type':
                continue
            try:
                if prop.type == 'ENUM' and not prop.is_enum_flag and not prop.is_readonly:
                    live = enum_live_items(obj, pid)
                    static = [i.identifier for i in prop.enum_items]
                    if live is not None and live != static:
                        dyn[(definer_of(rna, pid), pid)] = {'items': live, 'from': path + '.' + pid}
                elif prop.type == 'POINTER' and depth < 4:
                    val = getattr(obj, pid, None)
                    if val is not None and hasattr(val, 'bl_rna'):
                        queue.append((path + '.' + pid, val, depth + 1))
                elif prop.type == 'COLLECTION' and depth < 3:
                    val = getattr(obj, pid, None)
                    if val is not None and len(val):
                        item = val[0]
                        if hasattr(item, 'bl_rna'):
                            queue.append((path + '.' + pid + '[0]', item, depth + 1))
            except Exception:
                pass
    cov['dynamicEnums'] = {'instances': instances, 'props': len(dyn)}
    return dyn


# ---------------------------------------------------------------- nodes

def node_class_names():
    out = []
    for name in dir(bpy.types):
        cls = getattr(bpy.types, name, None)
        if isinstance(cls, type) and issubclass(cls, bpy.types.Node) and cls is not bpy.types.Node:
            out.append(name)
    return sorted(out)


def sock_sig(s):
    label = getattr(s, 'label', '') or ''
    return (s.identifier, s.name, label if label != s.name else '', s.bl_idname, bool(s.enabled))


def layout(node):
    return (tuple(sock_sig(s) for s in node.inputs), tuple(sock_sig(s) for s in node.outputs))


def probe_range(s):
    prop = s.bl_rna.properties.get('default_value')
    if prop is None or prop.type not in ('FLOAT', 'INT') or prop.is_readonly:
        return None
    n = getattr(prop, 'array_length', 0)
    big = 1e30 if prop.type == 'FLOAT' else 2147483647
    try:
        orig = tuple(s.default_value) if n else s.default_value
        if n:
            s.default_value = [big] * n
            hi = s.default_value[0]
            s.default_value = [-big] * n
            lo = s.default_value[0]
        else:
            s.default_value = big
            hi = s.default_value
            s.default_value = -big
            lo = s.default_value
        s.default_value = orig
    except Exception:
        return None
    r = {}
    if prop.type == 'FLOAT':
        if hi < 1e29:
            r['max'] = jv(hi)
        if lo > -1e29:
            r['min'] = jv(lo)
    else:
        if hi < 2147483647:
            r['max'] = hi
        if lo > -2147483647:
            r['min'] = lo
    return r


def socket_full(s, with_range=False):
    d = {'identifier': s.identifier, 'name': s.name, 'type': s.bl_idname, 'enabled': bool(s.enabled)}
    label = getattr(s, 'label', '') or ''
    if label and label != s.name:
        d['label'] = label
    desc = getattr(s, 'description', '') or ''
    if desc:
        d['description'] = desc
    try:
        if s.hide_value:
            d['hideValue'] = True
        if s.is_multi_input:
            d['multiInput'] = True
        if not s.is_output and s.link_limit != 1:
            d['linkLimit'] = s.link_limit
        shape = s.display_shape
        if shape and shape != 'CIRCLE':
            d['shape'] = shape
        st = getattr(s, 'inferred_structure_type', None)
        if st and st not in ('AUTO', 'NONE'):
            d['structure'] = st
    except Exception:
        pass
    if hasattr(s, 'default_value'):
        try:
            d['default'] = jv(s.default_value)
            prop = s.bl_rna.properties.get('default_value')
            if prop is not None and prop.subtype not in ('NONE', ''):
                d['subtype'] = prop.subtype
        except Exception:
            pass
        if with_range:
            r = probe_range(s)
            if r:
                d.update(r)
    return d


def probe_node_in_tree(tree, name, base_props, cov_errors):
    node = tree.nodes.new(name)
    try:
        info = {'inputs': [socket_full(s, True) for s in node.inputs],
                'outputs': [socket_full(s, False) for s in node.outputs]}
        base = layout(node)
        toggles, enum_live, initial = [], {}, {}
        for p in node.bl_rna.properties:
            pid = p.identifier
            if pid in base_props or pid == 'rna_type' or p.is_readonly:
                continue
            # Value right after nodes.new() when node init overrides the RNA default (Noise: '1D' -> '3D').
            if p.type in ('ENUM', 'BOOLEAN', 'INT', 'FLOAT', 'STRING') and not getattr(p, 'is_array', False) \
                    and not (p.type == 'ENUM' and p.is_enum_flag):
                try:
                    v, dflt = getattr(node, pid), p.default
                    if p.type == 'FLOAT':
                        same = abs(v - dflt) <= 1e-6 * max(1.0, abs(dflt))
                    else:
                        same = v == dflt
                    if not same:
                        initial[pid] = jv(v)
                except Exception:
                    pass
            if p.type == 'ENUM' and not p.is_enum_flag:
                static = [i.identifier for i in p.enum_items]
                live = enum_live_items(node, pid)
                items = live if live is not None else static
                if live is not None and live != static:
                    enum_live[pid] = live
                toggles.append((pid, items))
            elif p.type == 'BOOLEAN' and not getattr(p, 'is_array', False):
                toggles.append((pid, [False, True]))
    finally:
        tree.nodes.remove(node)
    variants, errors = [], {}
    for pid, values in toggles:
        groups = {}
        order = []
        for v in values:
            n2 = tree.nodes.new(name)
            sig = None
            try:
                setattr(n2, pid, v)
                sig = layout(n2)
            except Exception as e:
                errors['%s=%s' % (pid, v)] = short_err(e)
            finally:
                tree.nodes.remove(n2)
            if sig is not None:
                if sig not in groups:
                    groups[sig] = []
                    order.append(sig)
                groups[sig].append(v)
        if len(order) > 1 or (len(order) == 1 and order[0] != base):
            variants.append({'prop': pid, 'groups': [
                {'values': groups[sg], 'inputs': [list(x) for x in sg[0]], 'outputs': [list(x) for x in sg[1]]}
                for sg in order]})
    if enum_live:
        info['enumLive'] = enum_live
    if initial:
        info['initial'] = initial
    if variants:
        info['variants'] = variants
    if errors:
        info['variantErrors'] = errors
    return info


def probe_nodes(cov):
    t0 = time.time()
    base_props = set(p.identifier for p in bpy.types.Node.bl_rna.properties)
    tree_types = [t for t in TREE_ORDER if hasattr(bpy.types, t)]
    for name in dir(bpy.types):
        cls = getattr(bpy.types, name, None)
        if isinstance(cls, type) and issubclass(cls, bpy.types.NodeTree) and cls is not bpy.types.NodeTree and name not in tree_types:
            tree_types.append(name)
    trees, tree_errors = {}, {}
    for t in tree_types:
        try:
            trees[t] = bpy.data.node_groups.new('__AA_API_' + t, t)
        except Exception as e:
            tree_errors[t] = short_err(e)
    # Interface socket types are dynamic per tree type (NodeTreeInterface.new_socket(socket_type=...)).
    iface = {}
    for t, tree in trees.items():
        try:
            tree.interface.new_socket(name='__aa', in_out='INPUT', socket_type='__AA_INVALID_ENUM__')
        except TypeError as e:
            msg = str(e)
            i = msg.rfind(' not found in (')
            if i >= 0:
                iface[t] = re.findall(r"'([^']*)'", msg[i:])
        except Exception as e:
            tree_errors[t + '.interface'] = short_err(e)
    INTERFACE_SOCKET_TYPES.update(iface)
    names = node_class_names()
    nodes, failed, per_tree = {}, {}, {t: [] for t in trees}
    try:
        for name in names:
            ok = {}
            errs = {}
            for t, tree in trees.items():
                try:
                    ok[t] = probe_node_in_tree(tree, name, base_props, errs)
                    per_tree[t].append(name)
                except Exception as e:
                    errs[t] = short_err(e)
            if not ok:
                reasons = sorted(set(errs.values()))
                failed[name] = reasons[0] if len(reasons) == 1 else reasons
                continue
            primary = None
            for pre, t in NODE_PREFIX_TREE:
                if name.startswith(pre) and t in ok:
                    primary = t
                    break
            if primary is None:
                primary = next(t for t in tree_types if t in ok)
            rec = {'trees': [t for t in tree_types if t in ok], 'primaryTree': primary, 'probe': ok[primary]}
            other = {}
            pj = json.dumps(ok[primary], sort_keys=True)
            for t, inf in ok.items():
                if t != primary:
                    other[t] = 'same' if json.dumps(inf, sort_keys=True) == pj else inf
            if other:
                rec['otherTrees'] = other
            nodes[name] = rec
    finally:
        for t, tree in trees.items():
            try:
                bpy.data.node_groups.remove(tree)
            except Exception:
                pass
    cov['nodes'] = {'classes': len(names), 'indexed': len(nodes), 'failed': failed, 'treeTypes': tree_types,
                    'treeErrors': tree_errors, 'perTree': {t: len(v) for t, v in per_tree.items()},
                    'variantNodes': sum(1 for r in nodes.values() if r['probe'].get('variants')),
                    'seconds': round(time.time() - t0, 2)}
    return nodes, per_tree


def socket_entries(ix, node_path, node_ident, node_label, rec, prior=1.0):
    probe = rec['probe']
    variants = probe.get('variants', [])
    count = 0
    for io in ('inputs', 'outputs'):
        socks = {}
        order = []
        for idx, s in enumerate(probe[io]):
            r = dict(s)
            r['index'] = idx
            socks[s['identifier']] = r
            order.append(s['identifier'])
        for var in variants:
            pid = var['prop']
            allvals = [v for g in var['groups'] for v in g['values']]
            enabled, types_by, labels_by = {}, {}, {}
            for g in var['groups']:
                for sv in g[io]:
                    ident, sname, label, typ, en = sv
                    if ident not in socks:
                        socks[ident] = {'identifier': ident, 'name': sname, 'type': typ, 'variantOnly': True}
                        order.append(ident)
                    for v in g['values']:
                        if en:
                            enabled.setdefault(ident, []).append(v)
                        types_by.setdefault(ident, {})[str(v)] = typ
                        if label:
                            labels_by.setdefault(ident, {})[str(v)] = label
            for ident in socks:
                ev = enabled.get(ident, [])
                if len(ev) != len(allvals):
                    socks[ident].setdefault('enabledWhen', {})[pid] = ev
                tb = types_by.get(ident, {})
                if len(set(tb.values())) > 1:
                    socks[ident].setdefault('typeWhen', {})[pid] = tb
                lb = labels_by.get(ident)
                if lb:
                    socks[ident].setdefault('labelWhen', {})[pid] = lb
        for ident in order:
            s = socks[ident]
            s['io'] = io[:-1]
            s['node'] = node_ident
            s['tree'] = rec['primaryTree']
            path = '%s.%s[%s]' % (node_path, io, quote_key(ident))
            sig = s['type'] + (' default ' + json.dumps(s['default']) if 'default' in s else '')
            if 'min' in s or 'max' in s:
                sig += ' range [%s, %s]' % (s.get('min', '-inf'), s.get('max', 'inf'))
            if not s.get('enabled', True) and 'enabledWhen' not in s:
                sig += ' (disabled by default)'
            labels = ' '.join(sorted(set(l for m in s.get('labelWhen', {}).values() for l in m.values())))
            ix.add(path, 'socket', node_path, ident, s['name'], sig, first_sentence(s.get('description', '')) or (node_label + ' ' + io[:-1] + ': ' + s['name']), s,
                   words(node_ident, node_label, s['name'], ident), s.get('description', ''), labels, prior - 0.2)
            count += 1
    return count


# ---------------------------------------------------------------- python modules

def is_struct_seq(v):
    return isinstance(v, tuple) and hasattr(v, 'n_fields')


def class_entries(ix, path, cls, parent, cov):
    doc = inspect.getdoc(cls) or ''
    members = []
    recs = []
    for name, attr in sorted(cls.__dict__.items()):
        if name.startswith('_'):
            continue
        try:
            rec = py_member_record(cls.__name__, name, attr)
        except Exception as e:
            cov['errors'].append('%s.%s: %s' % (path, name, short_err(e)))
            continue
        if rec is None:
            if isinstance(attr, (bool, int, float, str, tuple)):
                rec = {'identifier': name, 'kind': 'prop', 'value': jv(attr), 'sig': 'constant ' + repr(attr)[:120], 'doc': '', 'source': 'py'}
            else:
                continue
        members.append(name)
        recs.append((name, rec))
    bases = ['%s.%s' % (b.__module__, b.__qualname__) for b in cls.__mro__[1:] if b is not object]
    sig = doc_signature(cls.__name__, doc) or cls.__name__
    ix.add(path, 'type', parent, cls.__name__, '', 'class ' + sig, first_sentence(doc), {'identifier': cls.__name__, 'doc': doc, 'bases': bases, 'members': members, 'source': 'py'},
           words(path, cls.__name__), doc, ' '.join(members))
    for name, rec in recs:
        ix.add(path + '.' + name, rec['kind'], path, name, '', rec['sig'], first_sentence(rec['doc']), rec,
               words(cls.__name__, name), rec['doc'])


def module_entries(ix, cov):
    import importlib
    done = set()
    queue = list(IMPORTABLE_MODULES)
    ok, failed = [], {}
    while queue:
        modname = queue.pop(0)
        if modname in done:
            continue
        done.add(modname)
        try:
            if '.' in modname:
                parent, leaf = modname.rsplit('.', 1)
                pmod = importlib.import_module(parent) if parent != 'bpy.app' else bpy.app
                mod = getattr(pmod, leaf, None)
                if mod is None:
                    mod = importlib.import_module(modname)
            else:
                mod = importlib.import_module(modname)
        except Exception as e:
            failed[modname] = short_err(e)
            continue
        ok.append(modname)
        doc = inspect.getdoc(mod) or ''
        member_names = []
        mod_all = getattr(mod, '__all__', None) if isinstance(mod, types.ModuleType) else None
        names = list(mod_all) if mod_all else sorted(dir(mod))
        # PyStructSequence pseudo modules (bpy.app, bpy.app.handlers ...): documented descriptors.
        attr_done = set()
        if not isinstance(mod, types.ModuleType):
            for key, descr in sorted(type(mod).__dict__.items()):
                if key.startswith('_') or not isinstance(descr, (types.GetSetDescriptorType, types.MemberDescriptorType)):
                    continue
                full = modname + '.' + key
                if full in IMPORTABLE_MODULES:
                    continue
                try:
                    value = getattr(mod, key)
                except Exception:
                    value = None
                d = {'identifier': key, 'doc': inspect.getdoc(descr) or '', 'value': jv(value), 'valueType': type(value).__name__, 'source': 'py'}
                ix.add(full, 'prop', modname, key, '', type(value).__name__ + ' = ' + repr(value)[:100], first_sentence(d['doc']), d, words(modname, key), d['doc'])
                member_names.append(key)
                attr_done.add(key)
        for name in names:
            if name.startswith('_') or name in attr_done:
                continue
            if name.startswith('n_') or (isinstance(mod, tuple) and hasattr(tuple, name)):
                continue
            full = modname + '.' + name
            try:
                value = getattr(mod, name)
            except AttributeError:
                try:
                    value = importlib.import_module(full)
                except Exception as e:
                    cov['errors'].append('%s: %s' % (full, short_err(e)))
                    continue
            except Exception as e:
                cov['errors'].append('%s: %s' % (full, short_err(e)))
                continue
            if isinstance(value, types.ModuleType):
                if value.__name__ == full or (mod_all and name in mod_all):
                    queue.append(full)
                    member_names.append(name)
                continue
            try:
                if isinstance(value, type):
                    if value.__module__ and value.__module__.split('.')[0] not in (modname.split('.')[0], 'builtins') and not mod_all:
                        continue
                    class_entries(ix, full, value, modname, cov)
                    member_names.append(name)
                    continue
                rec = py_member_record(modname, name, value)
                if rec is None and callable(value) and not isinstance(value, type):
                    # Custom callables such as bmesh.ops.* (BMeshOpFunc) carry generated docstrings.
                    cdoc = inspect.getdoc(value) or ''
                    rec = {'identifier': name, 'doc': cdoc, 'source': 'py', 'kind': 'func', 'pyType': type(value).__name__,
                           'sig': doc_signature(name, cdoc) or name + '(...)'}
                    if modname == 'bmesh.ops':
                        enums = bmesh_slot_enums(value, rec['sig'])
                        if enums:
                            rec['slotEnums'] = enums
                            rec['doc'] += '\n\nEnum slots (probed):\n' + '\n'.join('  %s: %s' % (k, ', '.join(v)) for k, v in enums.items())
                        rec['note'] = 'Runtime docstrings list slots, defaults and returned keys only; per-slot descriptions exist only in the online API docs.'
                if rec is not None and rec['kind'] == 'func':
                    if isinstance(value, types.FunctionType) and value.__module__ and not mod_all:
                        if value.__module__.split('.')[0] != modname.split('.')[0]:
                            continue
                    ix.add(full, 'func', modname, name, '', rec['sig'], first_sentence(rec['doc']), rec, words(modname, name), rec['doc'])
                    member_names.append(name)
                elif isinstance(value, (bool, int, float, str, tuple)) and not is_struct_seq(value):
                    d = {'identifier': name, 'value': jv(value), 'valueType': type(value).__name__, 'doc': '', 'source': 'py'}
                    ix.add(full, 'prop', modname, name, '', 'constant ' + repr(value)[:100], '', d, words(modname, name), '')
                    member_names.append(name)
            except Exception as e:
                cov['errors'].append('%s: %s' % (full, short_err(e)))
        title = modname
        ix.add(modname, 'module', modname.rsplit('.', 1)[0] if '.' in modname else '', modname.rsplit('.', 1)[-1], title, 'module ' + modname,
               first_sentence(doc), {'identifier': modname, 'doc': doc, 'members': member_names, 'source': 'py'}, words(modname), doc, ' '.join(member_names))
    # bpy.types core C-API classes and non-RNA C-API classes.
    capi = []
    for name in dir(bpy.types):
        if name.startswith('_'):
            continue
        cls = getattr(bpy.types, name, None)
        if not isinstance(cls, type):
            continue
        if name in CORE_CAPI_TYPES or not issubclass(cls, bpy.types.bpy_struct):
            capi.append(name)
            try:
                class_entries(ix, 'bpy.types.' + name, cls, 'bpy.types', cov)
            except Exception as e:
                cov['errors'].append('bpy.types.%s: %s' % (name, short_err(e)))
    cov['modules'] = {'ok': ok, 'failed': failed, 'capiTypes': capi}


# ---------------------------------------------------------------- build

def build_index(cfg):
    t0 = time.time()
    cov = {'errors': [], 'limits': [
        'Factory startup: only add-ons enabled by default are indexed; query session-registered types with client=c.',
        'Operator poll()/context requirements are runtime only and not indexed; C operators have no Python source.',
        'Node socket availability: each enum/boolean node property is toggled alone from defaults (no combinations).',
        'Context members come from the official 5.2 doc generator map; availability depends on the editor context.',
        'Dynamic enum items are probed on factory-scene instances; other instances may differ.',
        'bmesh.ops: runtime docstrings give slots, defaults and returned keys (enum slot items probed); no per-slot descriptions.',
    ]}
    bh = bpy.app.build_hash
    meta = {'schema': SCHEMA,
            'blender': {'version': list(bpy.app.version), 'versionString': bpy.app.version_string,
                        'buildHash': bh.decode() if isinstance(bh, bytes) else bh,
                        'buildDate': (lambda v: v.decode() if isinstance(v, bytes) else v)(bpy.app.build_date),
                        'binaryPath': bpy.app.binary_path, 'python': sys.version.split()[0]},
            'background': bpy.app.background,
            'addons': sorted(bpy.context.preferences.addons.keys()),
            'apiUrl': 'https://docs.blender.org/api/%d.%d/' % tuple(bpy.app.version[:2]),
            'builtAt': time.strftime('%Y-%m-%d %H:%M:%S')}
    ix = Index()
    dyn = probe_dynamic_enums(cov)
    nodes, node_trees = probe_nodes(cov)
    t1 = time.time()
    structs, funcs, ops, props = rna_info_mod.BuildRNAInfo()
    cov['rnaInfoSeconds'] = round(time.time() - t1, 2)
    struct_list = sorted(structs.values(), key=lambda s: s.identifier)
    children, coll_users = {}, {}
    for s in struct_list:
        if s.base:
            children.setdefault(s.base.identifier, []).append(s.identifier)
        for p in s.properties:
            if p.type == 'collection' and p.srna is not None:
                coll_users.setdefault(p.srna.identifier, []).append(s.identifier + '.' + p.identifier)
    # Search prior: how often a type is referenced by other RNA properties; subclasses inherit part of
    # their base's weight (BevelModifier <- Modifier, ShaderNodeMix <- Node).
    priors = {}

    def type_prior(s):
        if s.identifier in priors:
            return priors[s.identifier]
        own = math.log10(1 + len(s.references))
        if s.base is not None:
            own = max(own, 0.6 * type_prior(s.base))
        priors[s.identifier] = own
        return own

    n_props = n_funcs = n_sockets = n_py = 0
    for s in struct_list:
        ident = s.identifier
        path = 'bpy.types.' + ident
        prior = type_prior(s)
        bases = []
        b = s.base
        while b is not None:
            bases.append(b.identifier)
            b = b.base
        data = {'identifier': ident, 'name': s.name, 'description': s.description,
                'base': bases[0] if bases else None, 'bases': bases,
                'children': sorted(children.get(ident, [])), 'nested': s.nested.identifier if s.nested else None,
                'references': list(s.references), 'props': [p.identifier for p in s.properties],
                'funcs': [f.identifier for f in s.functions], 'isID': ident == 'ID' or 'ID' in bases}
        if ident in coll_users:
            data['collectionFor'] = coll_users[ident]
        pym = []
        if s.py_class is not None:
            rna_ids = set(data['props']) | set(data['funcs'])
            for name, attr in sorted(s.py_class.__dict__.items()):
                if name.startswith('_') or name in rna_ids or name.startswith('bl_'):
                    continue
                try:
                    rec = py_member_record(ident, name, attr)
                except Exception as e:
                    cov['errors'].append('%s.%s: %s' % (path, name, short_err(e)))
                    rec = None
                if rec is not None:
                    pym.append((name, rec))
        if pym:
            data['pyMembers'] = [n for n, r in pym]
        kind = 'type'
        node = nodes.get(ident)
        extra = ' '.join(bases)
        sig = 'class %s(%s)' % (ident, bases[0]) if bases else 'class ' + ident
        name_text = s.name
        if node is not None:
            kind = 'node'
            cls = getattr(bpy.types, ident)
            data['node'] = {'label': getattr(cls, 'bl_label', '') or s.name, 'description': getattr(cls, 'bl_description', '') or s.description,
                            'staticType': getattr(cls, 'bl_static_type', None), 'trees': node['trees'], 'primaryTree': node['primaryTree']}
            data['node'].update(node['probe'])
            if 'otherTrees' in node:
                data['node']['otherTrees'] = node['otherTrees']
            item_props = [p.identifier for p in s.properties if p.type == 'collection' and (p.identifier.endswith('_items') or 'Item' in (p.fixed_type.identifier if p.fixed_type else ''))]
            if item_props:
                data['node']['dynamicItems'] = item_props
            if 'node_tree' in data['props'] or ident.endswith('Group'):
                data['node']['groupNode'] = True
            name_text = data['node']['label']
            sig = '%s node in %s' % (data['node']['label'], ', '.join(node['trees']))
            extra += ' ' + ' '.join(x['name'] for x in node['probe']['inputs'] + node['probe']['outputs'])
            if data['node']['staticType']:
                extra += ' ' + str(data['node']['staticType'])
        ix.add(path, kind, 'bpy.types', ident, name_text, sig, first_sentence(data['node']['description'] if node else s.description), data,
               words(ident, s.name, name_text), (data['node']['description'] if node else s.description), extra, prior)
        if node is not None:
            n_sockets += socket_entries(ix, path, ident, data['node']['label'], node, prior)
        node_initial = node['probe'].get('initial', {}) if node is not None else {}
        for p in s.properties:
            rec = prop_record(p)
            ppath = path + '.' + p.identifier
            live = dyn.get((ident, p.identifier))
            if ident == 'NodeTreeInterfaceSocket' and p.identifier == 'socket_type' and INTERFACE_SOCKET_TYPES:
                rec['itemsByTree'] = dict(INTERFACE_SOCKET_TYPES)
                rec['sig'] += ' (dynamic: valid socket types depend on the tree type, see itemsByTree)'
            if live:
                rec['liveItems'] = live['items']
                rec['liveFrom'] = live['from']
                rec['sig'] = enum_sig([[x, '', ''] for x in live['items']], p.default, p.is_enum_flag) + ' (dynamic items seen on %s)' % live['from']
            if p.identifier in node_initial:
                rec['initial'] = node_initial[p.identifier]
                rec['sig'] += ' (nodes.new: %s)' % json.dumps(node_initial[p.identifier])
            ex = ''
            if p.type == 'enum':
                ex = ' '.join('%s %s' % (i[0], i[1]) for i in rec['enumItems'])
                if live:
                    ex += ' ' + ' '.join(live['items'])
            ix.add(ppath, 'prop', path, p.identifier, p.name, rec['sig'], first_sentence(p.description), rec,
                   words(ident, p.identifier, p.name), p.description, ex, prior)
            n_props += 1
            # Huge enums (icons) stay inside the property record; separate items would drown searches.
            if p.type == 'enum' and len(rec['enumItems']) <= 200:
                seen = set()
                for i, item in enumerate(rec['enumItems']):
                    seen.add(item[0])
                    ix.add('%s[%s]' % (ppath, quote_key(item[0])), 'enum', ppath, item[0], item[1], "%s = '%s'" % (p.identifier, item[0]),
                           first_sentence(item[2]), {'identifier': item[0], 'name': item[1], 'description': item[2], 'prop': ppath, 'index': i},
                           words(item[0], item[1], p.identifier), item[2], '', prior - 0.3)
                for v in (live['items'] if live else []):
                    if v not in seen:
                        ix.add('%s[%s]' % (ppath, quote_key(v)), 'enum', ppath, v, '', "%s = '%s'" % (p.identifier, v), 'Dynamic item seen on ' + live['from'],
                               {'identifier': v, 'prop': ppath, 'live': True, 'from': live['from']}, words(v, p.identifier), '', '', prior - 0.3)
        for f in s.functions:
            rec = func_record(f)
            if ident == 'NodeTreeInterface' and f.identifier == 'new_socket' and INTERFACE_SOCKET_TYPES:
                rec['argItems'] = {'socket_type': dict(INTERFACE_SOCKET_TYPES)}
                rec['sig'] += '  # socket_type is dynamic per tree type, see argItems'
            fpath = path + '.' + f.identifier
            if fpath in ix.paths:
                # RNA allows a property and a registerable function with the same name (RenderEngine.render).
                rec['pathNote'] = 'A property with the same name exists; this function is listed as ' + f.identifier + '()'
                fpath += '()'
            ix.add(fpath, 'func', path, f.identifier, '', rec['sig'], first_sentence(f.description), rec,
                   words(ident, f.identifier), f.description, ' '.join(a['identifier'] for a in rec['args']), prior)
            n_funcs += 1
        for name, rec in pym:
            ix.add(path + '.' + name, rec['kind'], path, name, '', rec['sig'], first_sentence(rec['doc']), rec, words(ident, name), rec['doc'], '', prior)
            n_py += 1
    # operators
    n_ops = 0
    op_modules = {}
    for op in sorted(ops.values(), key=lambda o: (o.module_name, o.func_name)):
        path = 'bpy.ops.%s.%s' % (op.module_name, op.func_name)
        args = [prop_record(a) for a in op.args]
        doc = ''
        try:
            doc = getattr(getattr(bpy.ops, op.module_name), op.func_name).__doc__ or ''
        except Exception:
            pass
        first = doc.strip().splitlines()[0] if doc.strip() else ''
        sig = first if first.startswith('bpy.ops.') else '%s(%s)' % (path, ', '.join(a.get_arg_default(force=True) for a in op.args))
        src = None
        try:
            rel, line = op.get_location()
            if rel:
                src = {'file': rel, 'line': line}
                op_class = getattr(bpy.types, op.identifier, None)
                fn = op_class and (getattr(op_class, 'execute', None) or getattr(op_class, 'invoke', None) or getattr(op_class, 'poll', None))
                if fn is not None:
                    src['path'] = fn.__code__.co_filename
        except Exception:
            pass
        d = {'identifier': op.func_name, 'module': op.module_name, 'idname': op.identifier, 'name': op.bl_op.name,
             'description': op.description, 'args': args, 'sig': sig, 'source': src or 'native'}
        ix.add(path, 'op', 'bpy.ops.' + op.module_name, op.func_name, op.bl_op.name, sig, first_sentence(op.description), d,
               words(op.module_name, op.func_name, op.bl_op.name), op.description,
               ' '.join('%s %s' % (a['identifier'], ' '.join(i[0] for i in a.get('enumItems', []))) for a in args))
        op_modules.setdefault(op.module_name, []).append(op.func_name)
        n_ops += 1
    for mod, names in sorted(op_modules.items()):
        ix.add('bpy.ops.' + mod, 'module', 'bpy.ops', mod, mod, 'operator module bpy.ops.' + mod, '%d operators' % len(names),
               {'identifier': 'bpy.ops.' + mod, 'members': names, 'source': 'rna'}, words('ops', mod), '', ' '.join(names))
    # context members (screen context, not RNA properties)
    ctx_rna = set(p.identifier for p in bpy.types.Context.bl_rna.properties)
    n_ctx = 0
    for member, typs in sorted(CONTEXT_TYPE_MAP.items()):
        d = {'identifier': member, 'types': [[t, c] for t, c in typs], 'source': CONTEXT_MAP_SOURCE, 'isRnaProperty': member in ctx_rna,
             'note': 'Screen context member: only available in matching editor/mode contexts; may be missing or None in background or timer code. Use bpy.context.temp_override for operators.'}
        sig = ' | '.join(('sequence of %s' if c else '%s') % t for t, c in typs)
        ix.add('bpy.context.' + member, 'prop', 'bpy.context', member, member, sig, 'Context member (%s)' % sig, d, words('context', member), d['note'], '', 1.5)
        n_ctx += 1
    module_entries(ix, cov)
    # manual references
    manual = []
    try:
        for prefix, mapping in bpy.utils.manual_map():
            for pattern, suffix in mapping:
                manual.append((prefix, pattern, suffix))
    except Exception as e:
        cov['errors'].append('manual_map: ' + short_err(e))
    cov['rna'] = {'structs': len(struct_list), 'structProps': n_props, 'structFuncs': n_funcs, 'pyMembers': n_py,
                  'operators': n_ops, 'rnaInfoOperators': len(ops), 'rnaInfoFunctions': len(funcs), 'rnaInfoProperties': len(props)}
    cov['sockets'] = n_sockets
    cov['context'] = {'members': n_ctx, 'source': CONTEXT_MAP_SOURCE}
    cov['manual'] = {'patterns': len(manual)}
    cov['duplicates'] = ix.dups[:200]
    cov['duplicateCount'] = len(ix.dups)
    meta['counts'] = dict(ix.kinds, total=len(ix.rows))
    meta['nodeTrees'] = node_trees
    meta['coverage'] = cov
    meta['seconds'] = round(time.time() - t0, 2)
    write_db(cfg['outDir'], ix, meta, manual)
    meta['seconds'] = round(time.time() - t0, 2)
    return meta


def write_db(out_dir, ix, meta, manual):
    import sqlite3
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, 'api.db')
    if os.path.exists(path):
        os.remove(path)
    db = sqlite3.connect(path)
    try:
        db.execute('PRAGMA journal_mode=OFF')
        db.execute('PRAGMA synchronous=OFF')
        db.execute('CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT)')
        db.execute('CREATE TABLE entry(id INTEGER PRIMARY KEY, path TEXT NOT NULL, kind TEXT NOT NULL, parent TEXT, leaf TEXT, name TEXT, '
                   'sig TEXT, summary TEXT, ident TEXT, words TEXT, descr TEXT, extra TEXT, rank INTEGER, prior REAL, data TEXT)')
        db.executemany('INSERT INTO entry(path,kind,parent,leaf,name,sig,summary,ident,words,descr,extra,rank,prior,data) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)', ix.rows)
        db.execute('CREATE INDEX entry_name ON entry(name COLLATE NOCASE)')
        db.execute('CREATE UNIQUE INDEX entry_path ON entry(path)')
        db.execute('CREATE INDEX entry_path_nocase ON entry(path COLLATE NOCASE)')
        db.execute('CREATE INDEX entry_leaf ON entry(leaf COLLATE NOCASE)')
        db.execute('CREATE INDEX entry_parent ON entry(parent)')
        db.execute('CREATE TABLE manual(ord INTEGER PRIMARY KEY, prefix TEXT, pattern TEXT, url TEXT)')
        db.executemany('INSERT INTO manual(prefix,pattern,url) VALUES (?,?,?)', manual)
        for k, v in meta.items():
            db.execute('INSERT INTO meta(key,value) VALUES (?,?)', (k, json.dumps(v, ensure_ascii=False)))
        db.commit()
    finally:
        db.close()


# ---------------------------------------------------------------- live (read-only) inspection

def parse_live_path(path):
    segs = []
    i, n = 0, len(path)
    while i < n:
        if path[i] in '. ':
            i += 1
            continue
        rest = path[i:]
        m = re.match(r'[A-Za-z_][A-Za-z0-9_]*', rest)
        if m:
            segs.append(('name', m.group(0)))
            i += m.end()
            continue
        m = re.match(r"\[\s*'((?:[^'\\]|\\.)*)'\s*\]", rest) or re.match(r'\[\s*"((?:[^"\\]|\\.)*)"\s*\]', rest)
        if m:
            segs.append(('key', re.sub(r'\\(.)', r'\1', m.group(1))))
            i += m.end()
            continue
        m = re.match(r'\[\s*(-?\d+)\s*\]', rest)
        if m:
            segs.append(('index', int(m.group(1))))
            i += m.end()
            continue
        raise ValueError('cannot parse path near: ' + rest[:24])
    return segs


def view3d_override():
    wm = bpy.context.window_manager
    for win in (wm.windows if wm else []):
        scr = win.screen
        for area in (scr.areas if scr else []):
            if area.type == 'VIEW_3D':
                region = next((r for r in area.regions if r.type == 'WINDOW'), None)
                ov = {'window': win, 'screen': scr, 'area': area}
                if region is not None:
                    ov['region'] = region
                return ov
    return None


def live_socket(s):
    d = {'identifier': s.identifier, 'name': s.name, 'type': s.bl_idname, 'enabled': bool(s.enabled)}
    label = getattr(s, 'label', '') or ''
    if label and label != s.name:
        d['label'] = label
    if s.is_linked:
        d['links'] = [[l.from_node.name, l.from_socket.identifier] if not s.is_output else [l.to_node.name, l.to_socket.identifier] for l in s.links]
    if s.hide:
        d['hidden'] = True
    if hasattr(s, 'default_value'):
        try:
            d['value'] = jv(s.default_value)
        except Exception:
            pass
    return d


def live_tree(tree):
    d = {'nodes': [[n.name, n.bl_idname, n.label] for n in list(tree.nodes)[:300]], 'nodeCount': len(tree.nodes), 'linkCount': len(tree.links)}
    iface = getattr(tree, 'interface', None)
    if iface is not None:
        items = []
        for it in iface.items_tree:
            e = {'itemType': getattr(it, 'item_type', ''), 'name': it.name}
            for attr in ('in_out', 'socket_type', 'identifier', 'description', 'default_value', 'min_value', 'max_value', 'subtype'):
                if hasattr(it, attr):
                    try:
                        v = getattr(it, attr)
                        if v not in ('', None):
                            e[attr] = jv(v)
                    except Exception:
                        pass
            parent = getattr(it, 'parent', None)
            if parent is not None and getattr(parent, 'name', ''):
                e['panel'] = parent.name
            items.append(e)
        d['interface'] = items
    return d


def gn_modifier_items(obj):
    """Geometry Nodes modifier inputs/outputs (5.x typed RNA): map Socket_N -> group interface name/type."""
    pfi = None
    try:
        pfi = obj.path_from_id()
    except Exception:
        # GeometryNodesInterfaceInputs/Outputs cannot build their own path; their Socket_N children can.
        if obj.bl_rna.identifier.startswith('GeometryNodesInterface'):
            for p in obj.bl_rna.properties:
                if p.type == 'POINTER':
                    try:
                        pfi = getattr(obj, p.identifier).path_from_id().rsplit('.', 1)[0]
                        break
                    except Exception:
                        pass
    m = re.match(r'^(modifiers\[".*"\])\.properties\.(inputs|outputs)(?:\.(\w+))?$', pfi or '')
    if not m:
        return None
    try:
        group = getattr(obj.id_data.path_resolve(m.group(1)), 'node_group', None)
    except Exception:
        return None
    if group is None:
        return None
    io = 'INPUT' if m.group(2) == 'inputs' else 'OUTPUT'
    items = {}
    for it in group.interface.items_tree:
        if getattr(it, 'item_type', '') == 'SOCKET' and it.in_out == io:
            items[it.identifier] = {'name': it.name, 'socketType': it.socket_type}
    return items, m.group(3)


def live_struct(obj, trail, opt):
    rna = obj.bl_rna
    bases = []
    b = rna.base
    while b is not None:
        bases.append(b.identifier)
        b = b.base
    d = {'path': trail, 'kind': 'struct', 'rnaType': rna.identifier, 'bases': bases}
    try:
        if obj.id_data is not None and obj.id_data != obj:
            d['idData'] = struct_ref(obj.id_data)
            d['pathFromId'] = obj.path_from_id()
    except Exception:
        pass
    props = []
    limit = int(opt.get('itemLimit') or 20)
    for p in rna.properties:
        pid = p.identifier
        if pid == 'rna_type':
            continue
        e = {'name': pid, 'type': p.type.lower()}
        if p.is_readonly:
            e['readonly'] = True
        try:
            if p.type == 'COLLECTION':
                e['value'] = collection_ref(getattr(obj, pid), limit)
            elif p.type == 'POINTER':
                v = getattr(obj, pid)
                e['value'] = struct_ref(v) if v is not None else None
            elif getattr(p, 'is_array', False) and not getattr(p, 'array_length', 0):
                e['value'] = '<dynamic array not read>'
            else:
                e['value'] = jv(getattr(obj, pid))
            if p.type == 'ENUM' and not p.is_enum_flag and not p.is_readonly:
                static = [i.identifier for i in p.enum_items]
                live = enum_live_items(obj, pid)
                if live is not None and live != static:
                    e['items'] = live
                    e['dynamicItems'] = True
                elif opt.get('enumItems'):
                    e['items'] = static
        except Exception as ex:
            e['error'] = short_err(ex)
        props.append(e)
    d['props'] = props
    gm = gn_modifier_items(obj)
    if gm:
        items, single = gm
        if single:
            if single in items:
                d['interfaceSocket'] = items[single]
        else:
            for e in props:
                it = items.get(e['name'])
                if not it:
                    continue
                e['interfaceName'] = it['name']
                e['socketType'] = it['socketType']
                try:
                    s = getattr(obj, e['name'])
                    if hasattr(s, 'value'):
                        e['value'] = jv(s.value)
                    if getattr(s, 'type', None) == 'ATTRIBUTE':   # field input driven by a named attribute
                        e['inputType'] = s.type
                        e['attributeName'] = s.attribute_name
                except Exception:
                    pass
    if isinstance(obj, bpy.types.Node):
        d['node'] = {'bl_idname': obj.bl_idname, 'label': obj.bl_label,
                     'inputs': [live_socket(s) for s in obj.inputs], 'outputs': [live_socket(s) for s in obj.outputs]}
    if isinstance(obj, bpy.types.NodeTree):
        d['tree'] = live_tree(obj)
    if isinstance(obj, bpy.types.NodeSocket):
        d['socket'] = live_socket(obj)
    return d


def live_path(path, opt):
    segs = parse_live_path(path)
    if len(segs) >= 2 and segs[0] == ('name', 'bpy') and segs[1][1] in ('data', 'context'):
        root, rest = segs[1][1], segs[2:]
    elif segs and segs[0][0] == 'name' and segs[0][1] in ('D', 'C'):
        root, rest = ('data' if segs[0][1] == 'D' else 'context'), segs[1:]
    else:
        raise ValueError('live paths must start with bpy.data, bpy.context, D or C')
    ov = view3d_override() if root == 'context' else None

    def run():
        obj = bpy.data if root == 'data' else bpy.context
        trail = 'bpy.' + root
        if root == 'context' and not rest:
            members = {}
            for k, v in sorted(bpy.context.copy().items()):
                members[k] = struct_ref(v) if isinstance(v, bpy.types.bpy_struct) else (collection_ref(v, 10) if isinstance(v, (list, tuple, bpy.types.bpy_prop_collection)) else jv(v))
            return {'path': trail, 'kind': 'context', 'members': members}
        parent, last = None, None
        for kind, v in rest:
            parent, last = obj, (v if kind == 'name' else None)
            if kind == 'name':
                try:
                    attr = getattr(obj, v)
                except AttributeError as e:
                    out = {'path': trail, 'kind': 'error', 'error': short_err(e), 'missing': v}
                    if isinstance(obj, bpy.types.bpy_struct):
                        import difflib
                        names = [p.identifier for p in obj.bl_rna.properties] + [f.identifier for f in obj.bl_rna.functions]
                        out['similar'] = difflib.get_close_matches(v, names, 6, 0.5)
                    return out
                if callable(attr) and not isinstance(attr, (bpy.types.bpy_struct, bpy.types.bpy_prop_collection)):
                    owner = obj.bl_rna.identifier if isinstance(obj, bpy.types.bpy_struct) else type(obj).__name__
                    return {'path': trail + '.' + v, 'kind': 'callable', 'owner': owner, 'name': v, 'note': 'not called; see the static description'}
                obj = attr
                trail += '.' + v
            else:
                try:
                    obj = obj[v]
                except (KeyError, IndexError, TypeError) as e:
                    out = {'path': trail, 'kind': 'error', 'error': short_err(e), 'missing': v}
                    try:
                        keys = obj.keys() if hasattr(obj, 'keys') else []
                        out['available'] = list(keys)[:50]
                        import difflib
                        if kind == 'key':
                            out['similar'] = difflib.get_close_matches(v, list(keys), 6, 0.5)
                    except Exception:
                        pass
                    return out
                trail += '[%s]' % (quote_key(v) if kind == 'key' else v)
        if isinstance(obj, bpy.types.bpy_struct):
            return live_struct(obj, trail, opt)
        if isinstance(obj, bpy.types.bpy_prop_collection):
            d = {'path': trail, 'kind': 'collection', 'value': collection_ref(obj, int(opt.get('itemLimit') or 50))}
            try:
                d['collectionType'] = obj.bl_rna.identifier
            except Exception:
                pass
            return d
        d = {'path': trail, 'kind': 'value', 'pyType': type(obj).__name__, 'value': jv(obj)}
        if last and isinstance(parent, bpy.types.bpy_struct):
            p = parent.bl_rna.properties.get(last)
            if p is not None:
                d['rnaProperty'] = parent.bl_rna.identifier + '.' + last
                if p.type == 'ENUM' and not p.is_enum_flag and not p.is_readonly:
                    items = enum_live_items(parent, last)
                    d['items'] = items if items is not None else [i.identifier for i in p.enum_items]
        return d

    if ov is not None:
        with bpy.context.temp_override(**ov):
            res = run()
        res['contextOverride'] = 'VIEW_3D'
    else:
        res = run()
        if root == 'context':
            res['contextOverride'] = None
    return res


def live_type(ident):
    cls = getattr(bpy.types, ident, None)
    if cls is None or not hasattr(cls, 'bl_rna'):
        return None
    s = rna_info_mod.GetInfoStructRNA(cls.bl_rna)
    s.build()
    props, funcs = [], []
    for p in s.properties:
        p.build()
        props.append(prop_record(p))
    for f in s.functions:
        f.build()
        for a in list(f.args) + list(f.return_values):
            a.build()
        funcs.append(func_record(f))
    bases = []
    b = cls.bl_rna.base
    while b is not None:
        bases.append(b.identifier)
        b = b.base
    return {'kind': 'type', 'identifier': ident, 'name': cls.bl_rna.name, 'description': cls.bl_rna.description,
            'bases': bases, 'module': getattr(cls, '__module__', None), 'props': props, 'funcs': funcs, 'source': 'live'}


def live_op(module, name):
    opfunc = getattr(getattr(bpy.ops, module), name)
    op = rna_info_mod.GetInfoOperatorRNA(opfunc.get_rna_type())
    op.build()
    for a in op.args:
        a.build()
    doc = opfunc.__doc__ or ''
    rel, line = op.get_location()
    return {'kind': 'op', 'identifier': name, 'module': module, 'idname': op.identifier, 'name': op.bl_op.name,
            'description': op.description, 'args': [prop_record(a) for a in op.args],
            'sig': doc.strip().splitlines()[0] if doc.strip() else name, 'source': {'file': rel, 'line': line} if rel else 'native',
            'origin': 'live'}


def _aa_live_main(a):
    opt = a.get('options') or {}
    action = a.get('action')
    if action == 'path':
        return live_path(opt['path'], opt)
    if action == 'type':
        return live_type(opt['name'])
    if action == 'op':
        return live_op(opt['module'], opt['name'])
    raise ValueError('unknown live action: %r' % action)


def _aa_build_main():
    out = {'ok': False}
    try:
        meta = build_index(config)
        out = {'ok': True, 'result': {'counts': meta['counts'], 'seconds': meta['seconds'], 'blender': meta['blender'],
                                      'coverage': meta['coverage']}}
    except Exception as e:
        out = {'ok': False, 'error': short_err(e), 'traceback': traceback.format_exc()}
    with open(result_path, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False)
    if not out['ok']:
        sys.exit(1)


if 'config' in globals() and 'result_path' in globals():
    _aa_build_main()
elif isinstance(globals().get('args'), dict) and globals()['args'].get('action'):
    result = _aa_live_main(globals()['args'])
