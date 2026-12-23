"""Four looks at a figure without the browser, to judge its shape: front, three quarters, its left side, back. No pile is drawn.

    blender -b --factory-startup -P figure_look.py -- FIGURE.glb OUT.png [materials.json ...] [--acc]

Colours come from the materials.json files given, later ones over earlier ones; fur is grey. --acc shows what it can wear."""
import json
import math
import os
import re
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

ARGS = sys.argv[sys.argv.index('--') + 1:]
ACC = '--acc' in ARGS
GLB, OUT, *MATS = [a for a in ARGS if a != '--acc']
spec = {}
for m in MATS:
    spec.update(json.load(open(m, encoding='utf-8')))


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
span = max(2 * reach, tall) * 1.12
d = span / 36 * 85
mid = Vector((0, 0, (lo.z + hi.z) / 2))
import numpy as np  # noqa: E402

row = []
for az in (0, 40, 90, 180):
    a = math.radians(az)
    cam.location = mid + Vector((math.sin(a) * d, -math.cos(a) * d, d * 0.05)); cam.rotation_euler = (mid - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = f'{OUT}.part.png'; bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(sc.render.filepath, check_existing=False)
    a = np.empty(S * S * 4, np.float32); im.pixels.foreach_get(a); row.append(a.reshape(S, S, 4)); bpy.data.images.remove(im)
os.remove(f'{OUT}.part.png')
sheet = bpy.data.images.new('sheet', S * 4, S); sheet.pixels.foreach_set(np.concatenate(row, 1).ravel()); sheet.filepath_raw = os.path.abspath(OUT); sheet.file_format = 'PNG'; sheet.save()
print('wrote', OUT, f'height {tall:.2f} m, reaches {reach:.2f} m from its middle')
