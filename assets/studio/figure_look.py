"""Four looks at a figure without the browser, to judge its shape: front, three quarters, its left side, back. No pile is drawn.

    blender -b --factory-startup -P figure_look.py -- FIGURE.glb OUT.png [materials.json | pack.json ...] [--acc] [--ref front=REF.png ...]

Colours come from the files given, later ones over earlier ones; without a pack.json the fur is grey. --acc shows what it can wear.
--ref lays pictures of the one to be matched under the looks: front, quarter (40 degrees to its left), side (its left), back, or an angle. The whole figure
must be in the picture, on a transparent or a plain ground. Both are brought to one height, the figure's outline is drawn in red on
the picture, and what the widths differ by is printed for every tenth of the height. The pile is not in the figure's outline."""
import json
import math
import os
import re
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit.stop  # noqa: E402,F401

ARGS = sys.argv[sys.argv.index('--') + 1:]
ACC = '--acc' in ARGS
ANGLES = {'front': 0, 'quarter': 40, 'side': 90, 'back': 180}
REFS, rest, asked = {}, [], False
for a in ARGS:
    if a == '--ref':
        asked = True
    elif asked and '=' in a:
        k, path = a.split('=', 1); REFS[ANGLES[k] if k in ANGLES else int(k)] = os.path.abspath(path)
    elif a != '--acc':
        rest.append(a)
GLB, OUT, *MATS = rest
AZ = sorted({*ANGLES.values(), *REFS})
spec = {}
for m in MATS:
    d = json.load(open(m, encoding='utf-8'))
    if 'id' in d:                                            # a pack: its fur, and what it says of materials
        spec.update({'fur': {'color': d['fur']['color']}} if 'color' in d.get('fur', {}) else {})
        spec.update({f'fur_{k}': {'color': f['color']} for k, f in d.get('furs', {}).items() if 'color' in f})
        d = {k: {**spec.get(k, {}), **v} for k, v in d.get('materials', {}).items() if v}
    spec.update(d)


def linear(h):
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in (int(c, 16) / 255 for c in re.findall('..', h.lstrip('#')))]


for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
bpy.ops.import_scene.gltf(filepath=os.path.abspath(GLB))
greys = iter((0.42, 0.75, 0.20, 0.55))
for m in sorted(bpy.data.materials, key=lambda m: m.name):
    c = linear(spec[m.name]['color']) if m.name in spec else [next(greys, 0.4)] * 3 if m.name.startswith('fur') else [0.1] * 3
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = spec.get(m.name, {}).get('rough', 0.9)
from studio import cycles  # noqa: E402

sc = bpy.context.scene
cycles(32)
sc.cycles.use_denoising = True
for o in bpy.data.objects:
    if o.name.startswith('Acc_'):
        for c in o.children:
            c.hide_render = not ACC
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.7
sun = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); sun.data.energy = 2; sun.data.angle = 0.5; sun.rotation_euler = (math.radians(50), 0, math.radians(-30)); sc.collection.objects.link(sun)
corners = [o.matrix_world @ Vector(c) for o in bpy.data.objects if o.type == 'MESH' for c in o.bound_box]
lo, hi = (Vector([f(c[i] for c in corners) for i in range(3)]) for f in (min, max))
reach, tall = max(max(abs(c.x), abs(c.y)) for c in corners), hi.z - lo.z
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.lens = 85; cam.data.sensor_width = 36
S = 560
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = S, S, 100
sc.view_settings.view_transform = 'Standard'
sc.render.film_transparent = bool(REFS); sc.render.image_settings.color_mode = 'RGBA'
span = max(2 * reach, tall) * 1.12
d = span / 36 * 85
mid = Vector((0, 0, (lo.z + hi.z) / 2))
import numpy as np  # noqa: E402

row = []
for az in AZ:
    a = math.radians(az)
    cam.location = mid + Vector((math.sin(a) * d, -math.cos(a) * d, d * 0.05)); cam.rotation_euler = (mid - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = f'{OUT}.part.png'; bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(sc.render.filepath, check_existing=False)
    a = np.empty(S * S * 4, np.float32); im.pixels.foreach_get(a); row.append(a.reshape(S, S, 4)); bpy.data.images.remove(im)
os.remove(f'{OUT}.part.png')


def figure_in(a, what):
    """Which pixels are the figure: what is not see-through or, on a plain ground, not the colour of the border."""
    if a[..., 3].min() < 0.1:
        return a[..., 3] > 0.5
    border = np.concatenate([a[0, :, :3], a[-1, :, :3], a[:, 0, :3], a[:, -1, :3]])
    ground = np.median(border, 0)
    if (np.abs(border - ground).max(1) > 0.12).mean() > 0.02:
        sys.exit(f'{what}: the ground is not plain, or the figure is cut off at the edge; cut it out first')
    return np.abs(a[..., :3] - ground).max(2) > 0.12


def box(m):
    y, x = np.where(m.sum(1) > 2)[0], np.where(m.sum(0) > 2)[0]
    return x[0], x[-1] + 1, y[0], y[-1] + 1


def laid(a, m, to):
    """The picture with its figure as high as `to` and in the middle of it, on the canvas of the looks."""
    x0, x1, y0, y1 = box(m); X0, X1, Y0, Y1 = to
    k = (y1 - y0) / (Y1 - Y0); yy, xx = np.mgrid[0:S, 0:S]
    sy, sx = ((yy + 0.5 - Y0) * k + y0).astype(int), ((xx + 0.5 - (X0 + X1) / 2) * k + (x0 + x1) / 2).astype(int)
    ok = (sy >= 0) & (sy < a.shape[0]) & (sx >= 0) & (sx < a.shape[1])
    out, om = np.ones((S, S, 4), np.float32), np.zeros((S, S), bool)
    c = a[sy[ok], sx[ok]]; out[ok, :3] = c[:, :3] * c[:, 3:] + 1 - c[:, 3:]; om[ok] = m[sy[ok], sx[ok]]
    return out, om


rows = [np.concatenate(row, 1)]
if REFS:
    under, per = [], span / S
    for az, a in zip(AZ, row):
        if az not in REFS:
            under.append(np.ones((S, S, 4), np.float32)); continue
        im = bpy.data.images.load(REFS[az]); wide, high = im.size
        ref = np.empty(wide * high * 4, np.float32); im.pixels.foreach_get(ref); ref = ref.reshape(high, wide, 4)
        mine = a[..., 3] > 0.5; X0, X1, Y0, Y1 = box(mine)
        pic, theirs = laid(ref, figure_in(ref, REFS[az]), (X0, X1, Y0, Y1))
        inner = mine.copy()
        for _ in range(2):
            inner[1:-1, 1:-1] = inner[1:-1, 1:-1] & inner[2:, 1:-1] & inner[:-2, 1:-1] & inner[1:-1, 2:] & inner[1:-1, :-2]
        pic[mine & ~inner] = (0.9, 0.05, 0.05, 1); under.append(pic)
        print(f'{az} degrees: {(mine & theirs).sum() / (mine | theirs).sum():.0%} of the two outlines is common')
        print('   height above the soles    picture    figure    figure is wider by (cm, both sides together)')
        for t in np.arange(0.95, 0, -0.1):
            y = int(Y0 + t * (Y1 - Y0)); w = [np.ptp(np.where(m[y])[0]) * per * 100 if m[y].any() else 0 for m in (theirs, mine)]
            print(f'   {t * tall * 100:6.0f} cm ({t:4.0%})         {w[0]:6.1f}    {w[1]:6.1f}    {w[1] - w[0]:+6.1f}')
    rows.insert(0, np.concatenate(under, 1))                 # pictures begin at the bottom row
    row = [np.where(a[..., 3:] > 0.5, a, 1.0) for a in row]; rows[-1] = np.concatenate(row, 1)
sheet = bpy.data.images.new('sheet', S * len(AZ), S * len(rows)); sheet.pixels.foreach_set(np.concatenate(rows, 0).ravel()); sheet.filepath_raw = os.path.abspath(OUT); sheet.file_format = 'PNG'; sheet.save()
print('wrote', OUT, f'height {tall:.2f} m, reaches {reach:.2f} m from its middle')
