"""Read GPU display information separately from Cycles compute-device settings."""

def diagnostics(options):
    import bpy
    import platform
    info = {'blender': bpy.app.version_string, 'background': bpy.app.background,
            'os': platform.platform(), 'displayGpu': {}, 'cycles': {}, 'warnings': []}
    if not bpy.app.background:
        try:
            import gpu
            for key in ('vendor', 'renderer', 'version', 'backend_type', 'device_type'):
                fn = getattr(gpu.platform, key + '_get', None)
                if fn:
                    try:
                        info['displayGpu'][key] = fn()
                    except Exception as exc:
                        info['displayGpu'][key + 'Error'] = str(exc)
        except Exception as exc:
            info['displayGpu']['error'] = str(exc)
    addon = bpy.context.preferences.addons.get('cycles')
    if addon:
        prefs = addon.preferences
        refreshed = False
        if options.get('refreshDevices', False):
            try:
                prefs.refresh_devices()
                refreshed = True
            except Exception as exc:
                info['warnings'].append('Cycles device refresh failed: ' + str(exc))
        info['cycles'] = {'computeDeviceType': prefs.compute_device_type,
                          'sceneDevice': bpy.context.scene.cycles.device,
                          'refreshed': refreshed,
                          'devices': [{'name': d.name, 'type': d.type, 'use': d.use} for d in prefs.devices]}
        info['warnings'].append('Cycles devices are compute devices, NOT a viewport-support test; unrefreshed lists may be stale')
    else:
        info['cycles'] = {'available': False}
    if info['displayGpu'].get('device_type') == 'SOFTWARE':
        info['warnings'].append('Software display renderer detected; GPU viewport performance may be limited')
    info['viewports'] = [{'windowIndex': wi + 1, 'scene': window.scene.name,
                         'areas': [{'areaIndex': ai + 1, 'width': area.width, 'height': area.height}
                                   for ai, area in enumerate([a for a in window.screen.areas if a.type == 'VIEW_3D'])]}
                        for wi, window in enumerate(bpy.context.window_manager.windows)]
    info['supportVerdict'] = 'not_inferred_from_device_names_or_local_benchmarks'
    return info

result = diagnostics(args.get('options') or {})
