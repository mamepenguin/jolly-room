"""Builds, bakes and exports a room.

    blender -b --factory-startup -P studio.py -- build  diorama
    blender -b --factory-startup -P studio.py -- bake   diorama [--spp 128] [--layers sky,lamps] [--probes]
    blender -b --factory-startup -P studio.py -- export diorama
    blender -b --factory-startup -P studio.py -- look   diorama --out x.png [--cam x,y,z --at x,y,z --fov 30] [--layer lamps]
"""
import argparse
import importlib
import json
import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import kit.stop  # noqa: E402,F401
from kit import export, geo, lm  # noqa: E402
from kit.mats import APP, Mats, table  # noqa: E402

t0 = time.time()
log = lambda *a: print(f'[studio {time.time() - t0:6.1f}s]', *a, flush=True)


def paths(room):
    out = os.path.join(HERE, 'out', room)
    os.makedirs(out, exist_ok=True)
    return out, os.path.join(APP, 'packs', 'rooms', room)


def build(room, a):
    R = importlib.import_module(f'rooms.{room}.room')
    out, pack = paths(room)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = Mats(table(pack))
    builders, lamps = R.pieces()
    log('modelled', len(builders))
    obs = [b.build(mats) for b in builders]
    sizes, where = [], []
    for b, ob in zip(builders, obs):
        where.append(len(sizes)); sizes += b.sizes if b.lm > 0 else []
    pos, dens = lm.pack(sizes, R.ATLAS, 1)
    log(f'{len(sizes)} charts, {dens:.0f} texels a metre, {1000 / dens:.1f} mm a texel')
    tris = 0
    for b, ob, w in zip(builders, obs, where):
        me = ob.data
        me.calc_loop_triangles(); tris += len(me.loop_triangles)
        uvl = me.uv_layers['LM'].data
        uv = np.empty(len(me.loops) * 2, np.float32); uvl.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
        if b.lm > 0:
            isl = np.empty(len(me.polygons), np.int32); me.attributes['lm_island'].data.foreach_get('value', isl)
            cnt = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', cnt)
            uv = (uv * dens + pos[np.repeat(isl, cnt) + w]) / R.ATLAS
        else:
            uv = uv * 0
        uvl.foreach_set('uv', uv.astype(np.float32).ravel())
        me.attributes.remove(me.attributes['lm_island'])
    log(f'{tris} triangles')
    bpy.context.scene['lamps'] = json.dumps(lamps)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, 'room.blend'), check_existing=False)
    log('saved')


def cycles(spp):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    pr = bpy.context.preferences.addons['cycles'].preferences
    c = sc.cycles
    c.device = 'CPU'
    for kind in ('METAL', 'OPTIX', 'CUDA', 'HIP', 'ONEAPI'):
        try:
            pr.compute_device_type = kind                     # raises for a kind this Blender was not built with
        except TypeError:
            continue
        pr.get_devices()
        for d in pr.devices:
            d.use = d.type == kind
        if any(d.use for d in pr.devices):
            c.device = 'GPU'
            break
    log('rendering on', c.device, kind if c.device == 'GPU' else '')
    c.samples = spp; c.use_adaptive_sampling = False
    c.max_bounces = 8; c.diffuse_bounces = 6; c.glossy_bounces = 2; c.transparent_max_bounces = 24
    c.sample_clamp_indirect = 6; c.caustics_reflective = c.caustics_refractive = False
    c.use_light_tree = True
    sc.render.use_persistent_data = True
    sc.view_settings.view_transform = 'Standard'


def clear_lights():
    for o in list(bpy.data.objects):
        if o.type == 'LIGHT':
            bpy.data.objects.remove(o)


def set_layer(L):
    """Switches on the lights of one layer and nothing else."""
    clear_lights()
    sc = bpy.context.scene
    w = sc.world or bpy.data.worlds.new('w'); sc.world = w
    nt = w.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out, bg = nt.nodes.new('ShaderNodeOutputWorld'), nt.nodes.new('ShaderNodeBackground')
    nt.links.new(bg.outputs[0], out.inputs[0])
    bg.inputs[1].default_value = L.get('sky', 0)
    if L.get('sky'):
        tc, sep, ramp = nt.nodes.new('ShaderNodeTexCoord'), nt.nodes.new('ShaderNodeSeparateXYZ'), nt.nodes.new('ShaderNodeMapRange')
        nt.links.new(tc.outputs['Generated'], sep.inputs[0]); nt.links.new(sep.outputs[2], ramp.inputs[0])
        ramp.inputs[1].default_value, ramp.inputs[2].default_value = -0.35, 0.25
        ramp.inputs[3].default_value, ramp.inputs[4].default_value = 0.55, 1.0
        nt.links.new(ramp.outputs[0], bg.inputs[0])

    def add(kind, energy):
        d = bpy.data.lights.new('l', kind); d.energy = energy
        o = bpy.data.objects.new('l', d); sc.collection.objects.link(o)
        return o, d
    if L.get('sun'):
        az, el = map(math.radians, L['sun'])
        o, d = add('SUN', math.pi)
        d.angle = math.radians(3.0)
        o.rotation_euler = Vector((math.cos(az) * math.cos(el), math.sin(az) * math.cos(el), math.sin(el))).to_track_quat('Z', 'Y').to_euler()
    for p, watt, r in L.get('points', []):
        o, d = add('POINT', watt); o.location = p; d.shadow_soft_size = r
    if L.get('area'):
        p, size, yaw, watt = L['area']
        o, d = add('AREA', watt); d.shape = 'RECTANGLE'; d.size, d.size_y = size[1], size[0]
        o.location = p
        o.rotation_euler = (0, 0, 0) if yaw is None else (math.radians(90), 0, math.radians(yaw))


def merged(objs, name):
    """One mesh of copies of objs in world space, so that the bake runs once over all of them."""
    dup = []
    for o in objs:
        c = o.copy(); c.data = o.data.copy(); bpy.context.scene.collection.objects.link(c); dup.append(c)
    for o in bpy.context.selected_objects:
        o.select_set(False)
    for c in dup:
        c.select_set(True)
    bpy.context.view_layer.objects.active = dup[0]
    if len(dup) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    return ob


def bake_into(ob, img, uv, only=('DIRECT', 'INDIRECT')):
    for m in bpy.data.materials:
        if m.node_tree is None:
            continue
        n = m.node_tree.nodes.get('BAKE') or m.node_tree.nodes.new('ShaderNodeTexImage')
        n.name = 'BAKE'; n.image = img
        for q in m.node_tree.nodes:
            q.select = False
        n.select = True; m.node_tree.nodes.active = n
    for o in bpy.context.selected_objects:
        o.select_set(False)
    ob.select_set(True); bpy.context.view_layer.objects.active = ob
    ob.data.uv_layers.active = ob.data.uv_layers[uv]
    bpy.ops.object.bake(type='DIFFUSE', pass_filter=set(only), margin=0, use_clear=False, uv_layer=uv)


def image(name, w, h):
    i = bpy.data.images.new(name, w, h, alpha=False, float_buffer=True, is_data=True)
    a = np.full(w * h * 4, -1.0, np.float32); i.pixels.foreach_set(a); i.update()
    return i


def pixels(i):
    a = np.empty(i.size[0] * i.size[1] * 4, np.float32); i.pixels.foreach_get(a)
    return a.reshape(i.size[1], i.size[0], 4)[:, :, :3].copy()


def fill(a, mask, rounds=10):
    """Grows baked texels into the gaps between charts."""
    a = np.where(mask[..., None], a, 0); m = mask.astype(np.float32)
    for k in range(rounds):
        s = np.zeros_like(a); w = np.zeros_like(m)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                s += np.roll(a * m[..., None], (dy, dx), (0, 1)); w += np.roll(m, (dy, dx), (0, 1))
        new = (m == 0) & (w > 0)
        a[new] = s[new] / w[new, None]; m[new] = 1
    return a


def denoise(a, tmp):
    """Runs a float picture through the compositor's OpenImageDenoise."""
    h, w = a.shape[:2]
    old = bpy.context.window.scene if bpy.context.window else bpy.context.scene
    sc = bpy.data.scenes.new('dn')
    img = bpy.data.images.new('dn_in', w, h, float_buffer=True, is_data=True)
    b = np.ones((h, w, 4), np.float32); b[..., :3] = a
    img.pixels.foreach_set(b.ravel()); img.update()
    ng = bpy.data.node_groups.new('dn', 'CompositorNodeTree')
    ng.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    n0, n1, n2 = ng.nodes.new('CompositorNodeImage'), ng.nodes.new('CompositorNodeDenoise'), ng.nodes.new('NodeGroupOutput')
    n0.image = img
    ng.links.new(n0.outputs[0], n1.inputs[0]); ng.links.new(n1.outputs[0], n2.inputs[0])
    sc.compositing_node_group = ng
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100
    sc.render.engine = 'BLENDER_WORKBENCH'
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
    sc.render.image_settings.file_format = 'OPEN_EXR'; sc.render.image_settings.color_depth = '32'
    sc.view_settings.view_transform = 'Raw'
    sc.render.filepath = tmp
    bpy.ops.render.render(write_still=True, scene=sc.name)
    r = bpy.data.images.load(tmp, check_existing=False); r.colorspace_settings.name = 'Non-Color'
    out = pixels(r)
    for i in (r, img):
        bpy.data.images.remove(i)
    bpy.data.scenes.remove(sc); bpy.data.node_groups.remove(ng)
    return out


def bake(room, a):
    R = importlib.import_module(f'rooms.{room}.room')
    out, pack = paths(room)
    bpy.ops.wm.open_mainfile(filepath=os.path.join(out, 'room.blend'))
    lamps = json.loads(bpy.context.scene['lamps'])
    L = R.layers(lamps)
    names = a.layers.split(',') if a.layers else list(L)
    json.dump(list(L), open(os.path.join(out, 'layers.json'), 'w', encoding='utf-8'))
    cycles(a.spp)
    room_obs = [o for o in bpy.data.objects if o.type == 'MESH']
    lit = [o for o in room_obs if o.get('lm', 1) > 0]
    for o in room_obs:
        if o not in lit:
            o.hide_render = True
    tog = {o.name: o for o in lit if o.name in R.TOGGLES}
    static = merged([o for o in lit if o.name not in tog], 'STATIC')
    day = [n for v in R.TOGGLES.values() for n in v]
    static_without = merged([o for o in lit if o.name not in tog and o.name not in day], 'STATIC_WITHOUT')
    for o in lit:
        o.hide_render = True
    static_without.hide_render = True
    probes, grid_n = probe_mesh(R.PROBES)
    log('scene ready', len(static.data.polygons), 'faces,', len(probes.data.polygons) // 6, 'probes')
    S = R.ATLAS
    beside = getattr(R, 'BESIDE', {})

    def lightmap(name, only):
        """The whole atlas under the lights that are on: the room, then each toggle in it."""
        img = image(f'lm_{name}', S, S)
        bake_into(static, img, 'LM', only)
        for n, o in tog.items():
            was = o.hide_render
            by = [tog[k] for k in beside.get(n, [])]
            for k in [o, *by]:
                k.hide_render = False
            static.hide_render, static_without.hide_render = bool(R.TOGGLES[n]), not R.TOGGLES[n]
            bake_into(o, img, 'LM', only)
            static.hide_render, static_without.hide_render = False, True
            o.hide_render = was
            for k in by:
                k.hide_render = True
        px = pixels(img)
        bpy.data.images.remove(img)
        return px

    def probe_light(name, only, spp):
        n = len(probes.data.polygons)
        img = image(f'pr_{name}', PW, math.ceil(n / (PW // 2)) * 2)
        bpy.context.scene.cycles.samples = max(1024, spp * 4)
        bake_into(probes, img, 'LM', only)
        p = pixels(img)
        bpy.data.images.remove(img)
        return ((p[0::2, 0::2] + p[1::2, 0::2] + p[0::2, 1::2] + p[1::2, 1::2]) / 4).reshape(-1, 3)[:n]

    for name in names:
        l = L[name]
        spp = int(a.spp * l.get('spp', 1))
        shown = [tog[n] for n in l.get('show', []) if n in tog]
        for o in shown:
            o.hide_render = False
        maps, balls = [], []
        for part in l.get('parts', [l]):
            only = part.get('only', ('DIRECT', 'INDIRECT'))
            set_layer(part)
            if not a.probes:
                bpy.context.scene.cycles.samples = spp
                maps.append(lightmap(name, only))
            balls.append(probe_light(name, only, spp))
        if maps:
            mask = maps[0][..., 0] >= 0
            total = 0
            for px in maps:                  # apart, so that a soft bounce does not blur the shadows of the direct light
                px = fill(px, mask, 4)
                if not a.raw:
                    px = fill(denoise(px, os.path.join(out, 'dn.exr')), mask, 6)
                total = total + px
            np.save(os.path.join(out, f'lm_{name}.npy'), total.astype(np.float16))
        np.save(os.path.join(out, f'pr_{name}.npy'), sum(balls).astype(np.float32))
        for o in shown:
            o.hide_render = True
        log('baked', name)
    valid = probe_valid(R.PROBES, static)
    np.save(os.path.join(out, 'pr_valid.npy'), valid)


PW = 512


def probe_points(P):
    ax = [np.linspace(P['lo'][i], P['hi'][i], P['n'][i]) for i in range(3)]
    return [(x, y, z) for z in ax[2] for y in ax[1] for x in ax[0]]


def probe_mesh(P):
    """A 3 mm cube at every grid point; its six faces, +x -x +y -y +z -z, measure the light from their side."""
    e = 0.0015
    v, f, uv = [], [], []
    D = [((1, 0, 0), (0, 1, 0), (0, 0, 1)), ((-1, 0, 0), (0, -1, 0), (0, 0, 1)), ((0, 1, 0), (-1, 0, 0), (0, 0, 1)),
         ((0, -1, 0), (1, 0, 0), (0, 0, 1)), ((0, 0, 1), (1, 0, 0), (0, 1, 0)), ((0, 0, -1), (-1, 0, 0), (0, 1, 0))]
    pts = probe_points(P)
    n = len(pts) * 6
    H = math.ceil(n / (PW // 2)) * 2
    k = 0
    for p in pts:
        for d, a, b in D:
            c = Vector(p) + Vector(d) * e
            i = len(v)
            for s, t in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                v.append(c + Vector(a) * s * e + Vector(b) * t * e)
            f.append([i, i + 1, i + 2, i + 3])
            x, y = (k % (PW // 2)) * 2, (k // (PW // 2)) * 2
            uv += [(x / PW, y / H), ((x + 2) / PW, y / H), ((x + 2) / PW, (y + 2) / H), (x / PW, (y + 2) / H)]
            k += 1
    me = bpy.data.meshes.new('PROBES'); me.from_pydata(v, [], f)
    me.uv_layers.new(name='LM').data.foreach_set('uv', np.array(uv, np.float32).ravel())
    m = bpy.data.materials.new('probe'); me.materials.append(m)
    ob = bpy.data.objects.new('PROBES', me); bpy.context.scene.collection.objects.link(ob)
    for k in ('visible_diffuse', 'visible_shadow', 'visible_glossy', 'visible_transmission', 'visible_camera'):
        setattr(ob, k, k == 'visible_camera')
    return ob, P['n']


def probe_valid(P, static):
    """A probe inside furniture or in a wall sees mostly the backs of faces."""
    from mathutils.bvhtree import BVHTree
    t = BVHTree.FromObject(static, bpy.context.evaluated_depsgraph_get())
    dirs = [Vector((x, y, z)).normalized() for x in (-1, 0, 1) for y in (-1, 0, 1) for z in (-1, 0, 1) if (x, y, z) != (0, 0, 0)]
    out = []
    for p in probe_points(P):
        back = 0
        for d in dirs:
            loc, n, i, dist = t.ray_cast(Vector(p), d + Vector((0.013, 0.007, 0.003)))
            back += loc is not None and n.dot(d) > 0 and dist < 1.2
        near = t.find_nearest(Vector(p))
        out.append(back < 9 and near[3] > 0.012)
    return np.array(out)


def export_glb(room, a):
    R = importlib.import_module(f'rooms.{room}.room')
    out, pack = paths(room)
    bpy.ops.wm.open_mainfile(filepath=os.path.join(out, 'room.blend'))
    spec = table(pack)
    g = export.Glb()
    root = g.node('Room_Root')
    for o in [o for o in bpy.data.objects if o.type == 'MESH']:
        prims = export.primitives(o.data, lambda m: spec[m].get('vertexColor'))
        mi, c, s = g.mesh(o.name, prims, o.get('lm', 1) > 0)
        ex = {'default_visible': bool(o['default_visible'])} if 'default_visible' in o else None
        n = g.node(o.name, extras=ex, parent=root, translation=[o.location.x, o.location.z, -o.location.y], rotation=export.quat(o.rotation_euler.z))
        g.node(f'{o.name}_Mesh', parent=n, mesh=mi, translation=c, scale=[s, s, s])
    for name, (x, y, z, yaw) in R.ANCHORS.items():
        g.node(name, parent=root, translation=[x, z, -y], rotation=export.quat(math.radians(yaw)))
    p = os.path.join(pack, 'room.glb')
    g.save(p)
    log('wrote', p, os.path.getsize(p) // 1024, 'KB')


def look(room, a):
    """A quick Cycles picture of the model, to judge shapes before baking."""
    out, pack = paths(room)
    R = importlib.import_module(f'rooms.{room}.room')
    bpy.ops.wm.open_mainfile(filepath=os.path.join(out, 'room.blend'))
    sc = bpy.context.scene
    cycles(a.spp)
    for o in bpy.data.objects:
        if o.type == 'MESH' and (not o.get('default_visible', True) and o.name not in a.show.split(',') or o.name in a.hide.split(',')):
            o.hide_render = True
    L = R.layers(json.loads(sc['lamps']))
    if a.layer:
        q = dict(L[a.layer]); q.setdefault('sky', 0.12)
        q['points'] = q.get('points', []) + [x for part in q.get('parts', []) for x in part['points']]
        set_layer(q)
    else:
        set_layer(dict(sky=0.45, sun=(232, 52)))
    if a.backfaces:                      # red where a surface shows its back
        for m in bpy.data.materials:
            nt = m.node_tree
            if not nt:
                continue
            g, e, o = nt.nodes.new('ShaderNodeNewGeometry'), nt.nodes.new('ShaderNodeEmission'), next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
            mx = nt.nodes.new('ShaderNodeMixShader')
            e.inputs[0].default_value = (1, 0, 0, 1)
            for l in list(o.inputs[0].links):
                nt.links.new(l.from_socket, mx.inputs[1])
            nt.links.new(g.outputs['Backfacing'], mx.inputs[0]); nt.links.new(e.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], o.inputs[0])
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    v = lambda s: Vector([float(x) for x in s.split(',')])
    p, t = v(a.cam), v(a.at)
    cam.location = p; cam.rotation_euler = (t - p).to_track_quat('-Z', 'Y').to_euler()
    cam.data.sensor_fit = 'VERTICAL'; cam.data.angle = math.radians(a.fov); cam.data.clip_start = 0.02
    w, h = map(int, a.res.split('x'))
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100
    sc.cycles.use_denoising = True
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'
    sc.render.film_transparent = False
    sc.render.filepath = a.out
    bpy.ops.render.render(write_still=True)
    log('rendered', a.out)


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('cmd'); p.add_argument('room')
    p.add_argument('--spp', type=int, default=64); p.add_argument('--layers', default=''); p.add_argument('--probes', action='store_true'); p.add_argument('--raw', action='store_true')
    p.add_argument('--out', default='/tmp/look.png'); p.add_argument('--cam', default='-6.0,-9.6,7.2'); p.add_argument('--at', default='0.05,-0.1,0.75')
    p.add_argument('--fov', type=float, default=33); p.add_argument('--res', default='1400x1000'); p.add_argument('--layer', default=''); p.add_argument('--show', default=''); p.add_argument('--hide', default=''); p.add_argument('--backfaces', action='store_true')
    a = p.parse_args(sys.argv[sys.argv.index('--') + 1:])
    {'build': build, 'bake': bake, 'export': export_glb, 'look': look}[a.cmd](a.room, a)
