"""Builds, bakes and exports a room.

    blender -b --factory-startup -P studio.py -- build  diorama
    blender -b --factory-startup -P studio.py -- bake   diorama [--spp 128] [--layers sky,lamps] [--probes] [--set none|chair=wood] [--only Prop_Notebook]
    blender -b --factory-startup -P studio.py -- export diorama
    blender -b --factory-startup -P studio.py -- look   diorama --out x.png [--cam x,y,z --at x,y,z --fov 30] [--layer lamps]
"""
import argparse
import hashlib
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


SLOT_EDGE = 6                                 # texels, so that what grows out of one place in the atlas does not reach the next


def pack_charts(builders, at, edge=0):
    """Lays the charts of the builders into one part of the atlas (left, low, wide, high): {builder: (positions, texels a metre)}."""
    x, y, w, h = at
    sizes = [s for b in builders if b.lm > 0 for s in b.sizes]
    pos, dens = lm.pack(sizes, w - 2 * edge, 1, h - 2 * edge)
    pos = pos + (x + edge, y + edge)
    out, i = {}, 0
    for b in builders:
        n = len(b.sizes) if b.lm > 0 else 0
        out[b] = pos[i:i + n], dens; i += n
    return out


def build(room, a):
    R = importlib.import_module(f'rooms.{room}.room')
    out, pack = paths(room)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = Mats(table(pack))
    builders, lamps = R.pieces()
    log('modelled', len(builders))
    obs = [b.build(mats) for b in builders]
    slots, low = getattr(R, 'SLOTS', {}), getattr(R, 'ROOM_FROM', 0)
    rest = [b for b in builders if not b.props.get('slot')]
    places = pack_charts(rest, (0, low, R.ATLAS, R.ATLAS - low))
    log(f'the room at {places[rest[0]][1]:.0f} texels a metre')
    sets = {}
    for b in builders:
        if b.props.get('slot') and b.lm > 0:
            sets.setdefault((b.props['slot'], b.props['piece']), []).append(b)
    for (slot, piece), bs in sets.items():
        places |= pack_charts(bs, slots[slot]['at'], SLOT_EDGE)
        log(f'{slot}={piece} at {places[bs[0]][1]:.0f} texels a metre')
    tris = 0
    for b, ob in zip(builders, obs):
        me = ob.data
        me.calc_loop_triangles(); tris += len(me.loop_triangles)
        uvl = me.uv_layers['LM'].data
        uv = np.empty(len(me.loops) * 2, np.float32); uvl.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
        if b.lm > 0:
            isl = np.empty(len(me.polygons), np.int32); me.attributes['lm_island'].data.foreach_get('value', isl)
            cnt = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', cnt)
            pos, dens = places[b]
            uv = (uv * dens + pos[np.repeat(isl, cnt)]) / R.ATLAS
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


def chosen(R, text):
    """The piece in each place: '' for those the room comes with, 'none', or 'chair=wood,shelf=iron' for these and no other."""
    slots = getattr(R, 'SLOTS', {})
    if not text:
        return {k: next(iter(s['pieces'])) for k, s in slots.items()}
    got = dict(p.split('=') for p in text.split(',')) if text != 'none' else {}
    for k, piece in got.items():
        s = slots.get(k, {'pieces': ()})
        if piece not in s['pieces'] and piece not in s.get('shades', ()):
            raise SystemExit(f'{k}={piece}: no such piece of furniture')
    return got


def set_dir(out, text):
    """Where the bakes of a choice of furniture are kept, apart from those of the room as it comes."""
    d = os.path.join(out, 'sets', text) if text else out
    os.makedirs(d, exist_ok=True)
    return d


def bake(room, a):
    R = importlib.import_module(f'rooms.{room}.room')
    out, pack = paths(room)
    bpy.ops.wm.open_mainfile(filepath=os.path.join(out, 'room.blend'))
    lamps = json.loads(bpy.context.scene['lamps'])
    L = R.layers(lamps)
    names = a.layers.split(',') if a.layers else list(L)
    json.dump(list(L), open(os.path.join(out, 'layers.json'), 'w', encoding='utf-8'))
    cycles(a.spp)
    out = set_dir(out, a.set)
    keep = chosen(R, a.set)
    for o in [o for o in bpy.data.objects if o.get('slot') and keep.get(o['slot']) != o['piece']]:
        bpy.data.objects.remove(o)
    room_obs = [o for o in bpy.data.objects if o.type == 'MESH']
    marks = {'layout': layout([o for o in room_obs if not o.get('slot')], L, R.PROBES), 'spp': a.spp,
             'pieces': {f'{k}={p}': layout(obs) for (k, p), obs in by_piece(room_obs).items()}, 'standing': standing(room_obs)}
    lit = [o for o in room_obs if o.get('lm', 1) > 0]
    # a thing that is only there while somebody holds it stands at the origin of the room, and must not darken the floor there
    shades = [o for o in room_obs if o.get('slot') and o not in lit and o.get('default_visible', True)]
    for o in room_obs:
        if o not in lit and o not in shades:
            o.hide_render = True
    tog = {o.name: o for o in lit if o.name in R.TOGGLES}
    static = merged([o for o in lit if o.name not in tog], 'STATIC')
    day = [n for v in R.TOGGLES.values() for n in v]
    static_without = merged([o for o in lit if o.name not in tog and o.name not in day], 'STATIC_WITHOUT')
    for o in lit:
        o.hide_render = True
    static_without.hide_render = True
    again = [n for n in a.only.split(',') if n]
    if lost := [n for n in again if n not in tog]:
        raise SystemExit(f'--only is for what comes and goes (TOGGLES), not {lost}')
    before = read_marks(out) if again else {}
    if other := [n for n in names if again and any(before.get(n, {}).get(k) != marks[k] for k in ('layout', 'pieces', 'spp'))]:
        raise SystemExit(f'--only goes over a bake of these very shapes and samples, and that of {", ".join(other)} is another: bake it all')
    if gone := [f for n in names if again for f in baked(n, L[n]) if not os.path.exists(os.path.join(out, f))]:
        raise SystemExit(f'--only goes over a bake that is all there, and of this one {", ".join(gone)} is missing: bake it all')
    probes, grid_n = probe_mesh(R.PROBES)
    log('scene ready', len(static.data.polygons), 'faces,', len(probes.data.polygons) // 6, 'probes')
    S = R.ATLAS
    beside = getattr(R, 'BESIDE', {})

    def lightmap(name, only):
        """The whole atlas under the lights that are on: the room, then each toggle in it."""
        img = image(f'lm_{name}', S, S)
        if not again:
            bake_into(static, img, 'LM', only)
        for n, o in tog.items():
            if again and n not in again:
                continue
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

    def ground(mask):
        """The texels that the light of `again` goes to: its own charts, and the gaps round them as far as they are nearer than others."""
        img = image('others', S, S)
        bpy.context.scene.cycles.samples = 1
        for o in (static, *(o for n, o in tog.items() if n not in again)):
            was, o.hide_render = o.hide_render, False
            bake_into(o, img, 'LM')
            o.hide_render = was
        theirs = pixels(img)[..., 0] >= 0
        bpy.data.images.remove(img)
        wide = lambda m: np.logical_or.reduce([np.roll(m, (dy, dx), (0, 1)) for dy in (-1, 0, 1) for dx in (-1, 0, 1)])
        ours = mask.copy()
        for _ in range(6):
            free = ~(ours | theirs)
            near = wide(theirs) & free
            ours, theirs = ours | (wide(ours) & free & ~near), theirs | near
        return ours

    def keep(file, px):
        """Saves a picture; with `again`, over the one that is there and only where it is new."""
        p = os.path.join(out, file)
        if again:
            old = np.load(p)
            old[spot] = px[spot]
            px = old
        np.save(p, px.astype(np.float16))

    spot = None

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
        # the sun itself and what it throws back are kept apart: the browser has to know which is which
        parts = [{**l, 'only': ['DIRECT']}, {**l, 'only': ['INDIRECT']}] if l.get('sun') else l.get('parts', [l])
        for part in parts:
            only = part.get('only', ('DIRECT', 'INDIRECT'))
            set_layer(part)
            if not a.probes:
                bpy.context.scene.cycles.samples = spp
                maps.append(lightmap(name, only))
            if not again:
                balls.append(probe_light(name, only, spp))
        if maps:
            mask = maps[0][..., 0] >= 0
            if again and spot is None:
                spot = ground(mask)
            total, done = 0, []
            for px in maps:                  # apart, so that a soft bounce does not blur the shadows of the direct light
                px = fill(px, mask, 4)
                if not a.raw:
                    px = fill(denoise(px, os.path.join(out, 'dn.exr')), mask, 6)
                total = total + px
                done.append(px)
            if l.get('sun'):
                keep(f'lm_{name}_sun.npy', done[0].mean(-1))
            keep(f'lm_{name}.npy', total)
        if not again:
            np.save(os.path.join(out, f'pr_{name}.npy'), sum(balls).astype(np.float32))
            if l.get('sun'):
                np.save(os.path.join(out, f'pr_{name}_sun.npy'), balls[0].astype(np.float32))
            note_marks(out, name, marks)
        else:
            stood = before[name].get('standing', {})
            note_marks(out, name, {**marks, 'standing': {n: at if n in again else stood.get(n) for n, at in marks['standing'].items()}})
        for o in shown:
            o.hide_render = True
        log('baked', name)
    if again:
        return
    valid = np.logical_and.reduce([probe_valid(R.PROBES, o) for o in [static, *shades]])
    np.save(os.path.join(out, 'pr_valid.npy'), valid)


def baked(name, layer):
    """The files that the bake of one layer leaves."""
    return [f'{kind}_{name}{of}.npy' for kind in ('lm', 'pr') for of in ('', *(['_sun'] if layer.get('sun') else []))]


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
    t = BVHTree.FromObject(static, bpy.context.evaluated_depsgraph_get())    # in the object's own coordinates
    into = static.matrix_basis.inverted()
    turn = into.to_3x3()
    dirs = [Vector((x, y, z)).normalized() for x in (-1, 0, 1) for y in (-1, 0, 1) for z in (-1, 0, 1) if (x, y, z) != (0, 0, 0)]
    out = []
    for p in probe_points(P):
        p, back = into @ Vector(p), 0
        for d in dirs:
            loc, n, i, dist = t.ray_cast(p, turn @ (d + Vector((0.013, 0.007, 0.003))))
            back += loc is not None and n.dot(turn @ d) > 0 and dist < 1.2
        near = t.find_nearest(p)
        out.append(back < 9 and near[3] > 0.012)
    return np.array(out)


def export_glb(room, a):
    R = importlib.import_module(f'rooms.{room}.room')
    out, pack = paths(room)
    bpy.ops.wm.open_mainfile(filepath=os.path.join(out, 'room.blend'))
    spec, slots, first = table(pack), getattr(R, 'SLOTS', {}), chosen(R, '')

    def put(g, o, name, parent=None):
        prims = export.primitives(o.data, lambda m: spec[m].get('vertexColor'))
        mi, c, s = g.mesh(name, prims, o.get('lm', 1) > 0)
        ex = {'default_visible': bool(o['default_visible'])} if 'default_visible' in o else None
        n = g.node(name, extras=ex, parent=parent, translation=[o.location.x, o.location.z, -o.location.y], rotation=export.quat(o.rotation_euler.z))
        g.node(f'{name}_Mesh', parent=n, mesh=mi, translation=c, scale=[s, s, s])
    obs = [o for o in bpy.data.objects if o.type == 'MESH']
    g = export.Glb()
    root = g.node('Room_Root')
    for o in obs:
        slot = o.get('slot')
        if not slot or first[slot] == o['piece']:
            put(g, o, o['node'] if slot else o.name, root)
    for slot, s in slots.items():
        nodes_without(g, s['nodes'], [o for o in obs if o.get('slot') == slot and o['piece'] == first[slot]], root)
    if slots:
        mark = layout([o for o in obs if not o.get('slot')], R.layers(json.loads(bpy.context.scene['lamps'])), R.PROBES)
        g.j['asset']['extras'] = {'furniture': room, 'layout': mark}
        export_furniture(room, R, spec, obs, mark, put)
    for name, (x, y, z, yaw) in R.ANCHORS.items():
        g.node(name, parent=root, translation=[x, z, -y], rotation=export.quat(math.radians(yaw)))
    p = os.path.join(pack, 'room.glb')
    g.save(p)
    log('wrote', p, os.path.getsize(p) // 1024, 'KB')


def nodes_without(g, names, parts, parent=None):
    """The names of a place that a piece has no shape for: scripts/furnish.py swaps node for node."""
    for n in names:
        if n not in {o['node'] for o in parts}:
            g.node(n, parent=parent)


def read_marks(out):
    p = os.path.join(out, 'marks.json')
    return json.load(open(p, encoding='utf-8')) if os.path.exists(p) else {}


def note_marks(out, name, marks):
    """Beside the light of a layer, which shapes it was baked on: pack_furniture.py takes no light of other shapes."""
    json.dump({**read_marks(out), name: marks}, open(os.path.join(out, 'marks.json'), 'w', encoding='utf-8'), indent=1)


def points(o, name=None):
    """The points of a mesh, one after the other: those it is drawn with, or those of the attribute `name`."""
    me = o.data
    seq, key = (me.attributes[name].data, 'vector') if name else (me.vertices, 'co')
    v = np.empty(len(seq) * 3, np.float32); seq.foreach_get(key, v)
    return v


def standing(obs):
    """Where the things stand of which the layout says something else (`marked`), and what shape those have of which it tells
    another (`marked_co`): their own light goes by this."""
    out = {o.name: [round(float(v), 4) for v in (*o.location, *o.rotation_euler)] for o in obs if 'marked' in o}
    for o in obs:
        if 'marked_co' in o.data.attributes:
            shape = hashlib.sha256(np.round(points(o) * 1e4).astype(np.int32).tobytes()).hexdigest()
            out[o.name] = out.get(o.name, []) + [int(shape[:8], 16)]
    return out


def layout(obs, *lit_by):
    """A name for the shapes, where they stand and where their charts lie, and for the lights on them. Furniture whose light
    was baked for another layout does not fit the room. `marked`, `marked_co`: where a thing that comes and goes stood, and what points
    it had, when the furniture was baked; it throws nothing on the furniture, and a room made before it changed still takes the pieces."""
    h = hashlib.sha256(json.dumps(lit_by, sort_keys=True).encode())
    for o in sorted(obs, key=lambda o: o.name):
        u = np.empty(len(o.data.loops) * 2, np.float32); o.data.uv_layers['LM'].data.foreach_get('uv', u)
        v = points(o, 'marked_co' if 'marked_co' in o.data.attributes else None)
        h.update(o.name.encode()); h.update(np.round(u * 65535).astype(np.uint16).tobytes())
        at = list(o['marked']) if 'marked' in o else [*o.location, *o.rotation_euler]
        h.update(np.round(np.concatenate([v, np.asarray(at, np.float32)]) * 1e4).astype(np.int32).tobytes())
    return h.hexdigest()[:12]


def by_piece(obs):
    """{(slot, piece): its objects}"""
    out = {}
    for o in obs:
        if o.get('slot'):
            out.setdefault((o['slot'], o['piece']), []).append(o)
    return out


def flat_map(o, size, plan=True):
    """What takes (x, y, 1) of the world to texels of the atlas, for the one chart of a thing seen from above."""
    me = o.data
    on = np.ones(len(me.polygons), np.int32)
    if plan:
        me.attributes['lm_plan'].data.foreach_get('value', on)
    n = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', n)
    on = np.repeat(on, n) > 0
    vi = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', vi)
    co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co)
    uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers['LM'].data.foreach_get('uv', uv)
    m = np.array(o.matrix_basis)
    at = np.concatenate([co.reshape(-1, 3), np.ones((len(co) // 3, 1))], 1)[vi[on]] @ m.T
    at = np.concatenate([at[:, :2], np.ones((len(at), 1))], 1)
    px = uv.reshape(-1, 2)[on] * size
    to, *_ = np.linalg.lstsq(at, px, rcond=None)
    if (off := np.abs(at @ to - px).max()) > 0.05:
        raise SystemExit(f'{o.name}: its chart is not the ground seen from above ({off:.2f} texels off)')
    return to.T, px


def lies_on(o, floor, size):
    """For a rug: the texels of its chart (left, low, wide, high), and what takes (x, y, 1) there to the floor's below."""
    rug, px = flat_map(o, size)
    ground, _ = flat_map(floor, size, False)
    lo, hi = np.floor(px.min(0)) - 2, np.ceil(px.max(0)) + 2
    to = ground @ np.linalg.inv(np.vstack([rug, (0, 0, 1)]))
    return {'at': [int(v) for v in (*lo, *(hi - lo))], 'to': [[round(float(v), 6) for v in r] for r in to]}


def texels(parts, at, size, coarse=4):
    """Where in the room the texels of a piece's part of the atlas lie and which way they look, at a coarser grain: positions in
    millimetres, normals of 127, and which are drawn at all. A rug's are left out: they are told by lies_on."""
    x, y, w, h = (v // coarse for v in at)
    pos, nor, hits = np.zeros((h, w, 3)), np.zeros((h, w, 3)), np.zeros((h, w))
    rnd = np.random.default_rng(1)
    for o in parts:
        me = o.data
        me.calc_loop_triangles()
        tri = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('loops', tri); tri = tri.reshape(-1, 3)
        if 'lm_plan' in me.attributes:
            of, plan = np.empty(len(tri), np.int32), np.empty(len(me.polygons), np.int32)
            me.loop_triangles.foreach_get('polygon_index', of); me.attributes['lm_plan'].data.foreach_get('value', plan)
            tri = tri[plan[of] == 0]
        vi = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', vi)
        co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co)
        no = np.empty(len(me.loops) * 3, np.float32); me.corner_normals.foreach_get('vector', no)
        uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers['LM'].data.foreach_get('uv', uv)
        m = np.array(o.matrix_basis)
        co, no = co.reshape(-1, 3)[vi] @ m[:3, :3].T + m[:3, 3], no.reshape(-1, 3) @ m[:3, :3].T
        uv = uv.reshape(-1, 2) * size / coarse - (x, y)
        a = uv[tri]
        e, f = a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]
        # points strewn over every triangle, so many that no texel of it is missed
        each = np.repeat(np.arange(len(tri)), np.ceil(np.abs(e[:, 0] * f[:, 1] - e[:, 1] * f[:, 0]) * 3).astype(int) + 1)
        r = rnd.random((len(each), 2)); over = r.sum(1) > 1; r[over] = 1 - r[over]
        b = np.stack([1 - r.sum(1), r[:, 0], r[:, 1]], 1)
        mix = lambda v: np.einsum('ij,ijk->ik', b, v[tri[each]])
        px = np.floor(mix(uv)).astype(int)
        ok = (px >= 0).all(1) & (px[:, 0] < w) & (px[:, 1] < h)
        to = px[ok, 1], px[ok, 0]
        np.add.at(pos, to, mix(co)[ok]); np.add.at(nor, to, mix(no)[ok]); np.add.at(hits, to, 1)
    on = hits > 0
    nor = nor / np.maximum(np.linalg.norm(nor, axis=-1, keepdims=True), 1e-6)
    return {'on': on, 'at': np.round(pos[on] / hits[on, None] * 1000).astype(np.int16), 'looks': np.round(nor[on] * 127).astype(np.int8)}


def export_furniture(room, R, spec, obs, mark, put):
    """Every piece as a GLB of its own, under the names of its place, and what pack_furniture.py has to know of them."""
    top = os.path.join(APP, 'packs', 'furniture', room)
    slots = {k: {'nodes': s['nodes'], 'at': s['at'], 'default': next(iter(s['pieces'])), 'pieces': {}} for k, s in R.SLOTS.items()}
    floor = next((o for o in obs if o.name == 'Floor'), None)
    for (k, p), parts in by_piece(obs).items():
        if p in R.SLOTS[k].get('shades', {}):
            slots[k]['pieces'][p] = {'layout': layout(parts), 'materials': [], 'shade': True}
            continue
        d = os.path.join(top, f'{k}-{p}')
        os.makedirs(d, exist_ok=True)
        g = export.Glb()
        for o in parts:
            put(g, o, o['node'])
        nodes_without(g, R.SLOTS[k]['nodes'], parts)
        g.save(os.path.join(d, 'shape.glb'))
        np.savez_compressed(os.path.join(d, 'texels.npz'), **texels(parts, R.SLOTS[k]['at'], R.ATLAS))
        touch = R.SLOTS[k].get('touch', {}).get(p)
        rug = next((o for o in parts if 'lm_plan' in o.data.attributes), None)
        slots[k]['pieces'][p] = {'layout': layout(parts), 'materials': list(dict.fromkeys(m.name for o in parts for m in o.data.materials)),
                                 **({'touch': touch} if touch else {}), **({'lies': lies_on(rug, floor, R.ATLAS)} if rug else {})}
    for k, s in R.SLOTS.items():
        slots[k]['pieces'] = {p: slots[k]['pieces'][p] for p in (*s['pieces'], *s.get('shades', ()))}
        if s.get('empty'):
            slots[k]['pieces']['none'] = {'materials': [], 'empty': True}
        for p, says in s.get('says', {}).items():
            slots[k]['pieces'][p]['says'] = says
    used = {m for s in slots.values() for p in s['pieces'].values() for m in p['materials']}
    L = R.layers(json.loads(bpy.context.scene['lamps']))
    json.dump({'layout': mark, 'standing': standing(obs), 'atlas': R.ATLAS, 'roomFrom': R.ROOM_FROM, 'layers': list(L), 'suns': [n for n, l in L.items() if l.get('sun')], 'probes': R.PROBES['n'], 'probesFrom': R.PROBES['lo'], 'probesTo': R.PROBES['hi'],
               'materials': {n: m for n, m in spec.items() if n in used}, 'slots': slots}, open(os.path.join(top, 'shapes.json'), 'w', encoding='utf-8'), indent=1)


def look(room, a):
    """A quick Cycles picture of the model, to judge shapes before baking."""
    out, pack = paths(room)
    R = importlib.import_module(f'rooms.{room}.room')
    bpy.ops.wm.open_mainfile(filepath=os.path.join(out, 'room.blend'))
    sc = bpy.context.scene
    cycles(a.spp)
    keep = chosen(R, a.set)
    for o in bpy.data.objects:
        if o.type == 'MESH' and (o.get('slot') and keep.get(o['slot']) != o['piece'] or not o.get('default_visible', True) and o.name not in a.show.split(',') or o.name in a.hide.split(',')):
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
    p.add_argument('--spp', type=int, default=64); p.add_argument('--layers', default=''); p.add_argument('--probes', action='store_true'); p.add_argument('--raw', action='store_true'); p.add_argument('--set', default=''); p.add_argument('--only', default='')
    p.add_argument('--out', default='/tmp/look.png'); p.add_argument('--cam', default='-6.0,-9.6,7.2'); p.add_argument('--at', default='0.05,-0.1,0.75')
    p.add_argument('--fov', type=float, default=33); p.add_argument('--res', default='1400x1000'); p.add_argument('--layer', default=''); p.add_argument('--show', default=''); p.add_argument('--hide', default=''); p.add_argument('--backfaces', action='store_true')
    a = p.parse_args(sys.argv[sys.argv.index('--') + 1:])
    {'build': build, 'bake': bake, 'export': export_glb, 'look': look}[a.cmd](a.room, a)
