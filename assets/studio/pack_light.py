"""Turns the baked arrays of a room into what the browser loads: light/<layer>.webp and probes.bin.

    uv run --with numpy --with pillow --with scipy python3 pack_light.py diorama [layer ...]

A layer's texel is (value / scale) ^ (1 / 2.2): the browser undoes both. Probes are half floats,
layer by layer, z slices of six faces (+x -x +y -y +z -z in Blender axes turned to glTF ones).
"""
import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'scripts'))
from furnish import encode_part, sun_part  # noqa: E402

ROOM, *ONLY = sys.argv[1:]
SRC = os.path.join(HERE, 'out', ROOM)
DST = os.path.join(HERE, '..', '..', 'app', 'packs', 'rooms', ROOM, 'light')
ORDER = json.load(open(f'{SRC}/layers.json', encoding='utf-8'))            # the room's layers, as baked
QUALITY = 90


def layer(name):
    a = np.maximum(np.load(f'{SRC}/lm_{name}.npy').astype(np.float32), 0)
    lum = a.max(-1)
    top = float(np.percentile(lum[lum > 0], 99.7)) if (lum > 0).any() else 1.0
    scale = max(min(top * 1.15, float(lum.max())), 1e-3)
    v = np.clip(a / scale, 0, 1) ** (1 / 2.2)
    r = np.random.default_rng(1)
    v = v + (r.random(v.shape[:2])[..., None] - 0.5) / 255
    if lum.max() < 1e-5:
        v = np.full_like(v, 8 / 255)          # next to no light: a picture of nothing but black passes for one that never reached the GPU
    im = Image.fromarray((np.clip(v, 0, 1) * 255 + 0.5).astype(np.uint8)[::-1])
    p = f'{DST}/{name}.webp'
    im.save(p, quality=QUALITY, method=5)
    mean = a[lum > 0].mean(0) if (lum > 0).any() else (0, 0, 0)          # dark: a layer no lamp of this room belongs to
    says = {'file': f'{name}.webp', 'scale': round(scale, 5), 'mean': [round(float(x), 5) for x in mean]}
    if os.path.exists(s := f'{SRC}/lm_{name}_sun.npy'):
        with open(f'{DST}/{name}_sun.webp', 'wb') as f:
            f.write(encode_part(sun_part(np.maximum(np.load(s).astype(np.float32), 0), a), QUALITY))
        says['sun'] = f'{name}_sun.webp'
    return name, says, os.path.getsize(p)


def probes(names, P):
    nx, ny, nz = P['n']
    ok = np.load(f'{SRC}/pr_valid.npy').reshape(nz, ny, nx)
    # a probe inside something takes the light of its nearest open neighbours
    idx = ndi.distance_transform_edt(~ok, return_distances=False, return_indices=True, sampling=(1.4, 1, 1))
    out = []
    for n in names:
        a = np.load(f'{SRC}/pr_{n}.npy').reshape(nz, ny, nx, 6, 3)
        a = a[idx[0], idx[1], idx[2]]
        # Blender's +y -y +z -z are glTF's -z +z +y -y; its y runs against glTF's z
        a = a[:, ::-1, :, [0, 1, 4, 5, 3, 2], :]
        out.append(a)
    a = np.maximum(np.stack(out), 0).astype(np.float16)      # layer, z(up), y(depth), x, face, rgb
    a = a.transpose(0, 4, 2, 1, 3, 5)                        # layer, face, depth, up, x, rgb
    a.tofile(f'{DST}/probes.bin')
    lo, hi = P['lo'], P['hi']
    return {'file': 'probes.bin', 'n': [nx, nz, ny], 'lo': [lo[0], lo[2], -hi[1]], 'hi': [hi[0], hi[2], -lo[1]], 'layers': names}


if __name__ == '__main__':
    os.makedirs(DST, exist_ok=True)
    mp = f'{DST}/light.json'
    old = json.load(open(mp, encoding='utf-8')) if os.path.exists(mp) else {'layers': {}}
    have = [n for n in ORDER if os.path.exists(f'{SRC}/lm_{n}.npy')]
    todo = ONLY or have
    with ProcessPoolExecutor(8) as ex:
        for n, m, size in ex.map(layer, todo):
            old['layers'][n] = m
            print(f'{n:8s} scale {m["scale"]:8.3f}  {size // 1024} KB')
    src = open(os.path.join(HERE, 'rooms', ROOM, 'room.py'), encoding='utf-8').read()
    P = eval(src[src.index('PROBES = ') + 9:].split('\n')[0])
    old['probes'] = probes(have, P)
    old['layers'] = {k: old['layers'][k] for k in ORDER if k in old['layers']}
    json.dump(old, open(mp, 'w', encoding='utf-8'), indent=1)
