"""Write a scene snapshot without changing the open document filepath or saving preferences."""
import bpy
import os
if bpy.context.mode != 'OBJECT':
    raise ValueError('Finish Edit/Sculpt/Pose mode before writing a render snapshot')
options = args['options']
scene = bpy.context.scene
if not scene.camera:
    raise ValueError('Current scene needs an active camera for renderBackground')
bpy.context.view_layer.update()
path = os.path.join(options['outputDir'], 'snapshot.blend')
os.makedirs(options['outputDir'], exist_ok=True)
bpy.data.libraries.write(path, {scene}, path_remap='ABSOLUTE')
addon = bpy.context.preferences.addons.get('cycles')
cycles = None
if addon:
    prefs = addon.preferences
    cycles = {'computeDeviceType': prefs.compute_device_type,
              'devices': [{'id': d.id, 'type': d.type, 'use': d.use} for d in prefs.devices]}
result = {'path': path, 'scene': scene.name, 'viewLayer': bpy.context.view_layer.name,
          'frame': scene.frame_current, 'cyclesPreferences': cycles}
