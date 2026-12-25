"""Builds a character's GLB from figures/<name>.py.

    blender -b --factory-startup -P figure.py -- <name> [--out app/packs/characters/<name>/<name>.glb] [--rays 120]
"""
import argparse
import importlib
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import kit.stop  # noqa: E402,F401
import bpy  # noqa: E402
import numpy as np  # noqa: E402

from kit import face, gear, sdf  # noqa: E402
from kit.export import Glb  # noqa: E402
from kit.figure import Figure, Piece, smooth, unit  # noqa: E402

T0 = time.time()


def log(*a):
    print(f'[figure {time.time() - T0:6.1f}s]', *a, flush=True)


def named(path):
    """What 'package.module:Name' stands for."""
    module, name = path.split(':')
    return getattr(importlib.import_module(module), name)


def under(v, n, clothes):
    """Which points of the skin the clothes lie over."""
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    vs, fs, b = [], [], 0
    for p in clothes:
        vs += [tuple(x) for x in p.v]; fs += [[i + b for i in t] for t in p.f]; b += len(p.v)
    tree = BVHTree.FromPolygons(vs, fs)
    # it is under cloth if the first thing it looks at is the inside of some
    hits = (tree.ray_cast(Vector(a - m * 0.004), Vector(m), 0.075) for a, m in zip(v, n))
    return np.array([h[0] is not None and h[1] @ Vector(m) > 0 for h, m in zip(hits, n)])


def add(glb, piece, parent, origin=(0, 0, 0)):
    o = np.array(origin, float)
    P = (piece.v - o).astype(np.float32)
    n = np.zeros((len(P), 4), np.int8); n[:, :3] = np.round(piece.n * 127)
    at = {'POSITION': glb.accessor(P, 5126, 'VEC3', bounds=True), 'NORMAL': glb.accessor(n, 5120, 'VEC3', True), 'TEXCOORD_0': glb.accessor(piece.uv.astype(np.float32), 5126, 'VEC2')}
    s = piece.skin if piece.skin is not None else np.zeros((len(P), 3))
    byte = lambda x: np.round(np.clip(x, 0, 1) * 255)
    q = np.stack([s[:, 0], byte(piece.ao_up), byte(s[:, 2]), byte(piece.ao)], 1).astype(np.uint8)
    at['_SKIN'] = glb.accessor(q, 5121, 'VEC4')
    if piece.flow is not None:
        fl = piece.flow.copy(); fl[:, 3] /= 0.05
        at['_FLOW'] = glb.accessor(np.round(np.clip(fl / [1.5, 1.5, 1.5, 1], -1, 1) * 32767).astype(np.int16), 5122, 'VEC4', True)
    t = piece.triangles().ravel()
    big = len(P) > 65535
    glb.j['meshes'].append({'name': piece.name, 'primitives': [{'attributes': at, 'indices': glb.accessor(t.astype(np.uint32 if big else np.uint16), 5125 if big else 5123, 'SCALAR', target=34963), 'material': glb.material(piece.material)}]})
    glb.node(piece.name, parent=parent, mesh=len(glb.j['meshes']) - 1, **({'translation': list(map(float, origin))} if any(origin) else {}))
    return len(t) // 3


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('name'); ap.add_argument('--out'); ap.add_argument('--rays', type=int, default=120)
    a = ap.parse_args(sys.argv[sys.argv.index('--') + 1:])
    spec = importlib.import_module(f'figures.{a.name}').spec()
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    fig = Figure(spec)
    v, f, n, part = fig.build_skin()
    log('skin', len(v), 'points', len(f), 'faces')
    garment = named(spec['garment'])(fig) if spec['garment'] else None
    clothes = garment.pieces() if garment else []
    fig.cloth = {p.name for p in clothes}
    log('clothes', sum(len(p.f) for p in clothes), 'faces')

    # skin nobody sees goes: under the clothes and behind the face
    rim = fig.rim(v)
    gone = rim < 0.97
    short = np.ones(len(v))
    if clothes:
        cov = under(v, n, clothes) | garment.covers(v, part)
        near = [[] for _ in v]
        for t in f:
            for i in t:
                near[i].extend(t)
        # shorter and shorter towards the cloth, so that the pile meets its edge instead of piercing it
        hem = sdf.project(fig.skin, garment.edges(), limit=0.08)
        d = np.sqrt(np.min([((v - e) ** 2).sum(1) for e in hem], 0))
        short = np.where(cov, 0.23 - 0.20 * smooth(0.0, 0.012, d), 0.23 + 0.77 * smooth(0.0, getattr(garment, 'meet', 0.062), d))
        out = ~cov
        for r in range(3):
            out = np.array([out[i] or any(out[j] for j in near[i]) for i in range(len(v))])
        gone |= ~out
    keep = [t for t in f if not all(gone[i] for i in t)]
    # the edge of the hood is drawn clean: its last points move onto the opening
    count = {}
    for t in keep:
        for i in range(len(t)):
            e = tuple(sorted((t[i], t[i - 1]))); count[e] = count.get(e, 0) + 1
    edge = np.unique([i for e, c in count.items() if c == 1 for i in e])
    edge = edge[(rim[edge] < 0.97) & (part[edge] == 0)]        # not the edge towards a hood round the face
    # a triangle with every point on the edge would lie across the opening: such a face goes, and a quad with
    # three points there is split from the fourth
    rimmed = set(edge.tolist())
    keep = [t for t in keep if not all(i in rimmed for i in t)]
    first = lambda t: next(k for k, i in enumerate(t) if i not in rimmed) if sum(i in rimmed for i in t) == 3 else 0
    keep = [t[first(t):] + t[:first(t)] for t in keep]
    F = spec['face']
    ang = np.arctan2((v[edge, 1] - F['y']) / F['hy'], v[edge, 0] / F['hx'])
    for _ in range(4):
        x, y = fig.on_rim(ang, 0.955)
        ang += np.arctan2((v[edge, 1] - F['y']) / F['hy'], v[edge, 0] / F['hx']) - np.arctan2((y - F['y']) / F['hy'], x / F['hx'])
    x, y = fig.on_rim(ang, 0.955)
    v[edge] = np.stack([x, y, fig.skin_z(x, y) + 0.003], 1)
    # and the row behind it keeps its distance: on a face pressed to a sliver no hair would show
    row = np.setdiff1d([i for t in keep if any(j in set(edge) for j in t) for i in t], edge)
    row = row[(fig.rim(v[row]) < 1.03) & (part[row] == 0)]
    way = np.arctan2((v[row, 1] - F['y']) / F['hy'], v[row, 0] / F['hx'])
    for _ in range(4):
        x, y = fig.on_rim(way, 1.03)
        way += np.arctan2((v[row, 1] - F['y']) / F['hy'], v[row, 0] / F['hx']) - np.arctan2((y - F['y']) / F['hy'], x / F['hx'])
    x, y = fig.on_rim(way, 1.03)
    v[row] = np.stack([x, y, fig.lip_z(x, y)], 1); n[row] = sdf.normals(fig.trunk, v[row])
    # the hem is rolled: its last hairs stand towards the face and fringe it
    k = smooth(1.12, 0.96, fig.rim(v))[:, None] * 0.6
    n = unit(n * (1 - k * 0.5) - unit(np.stack([v[:, 0], v[:, 1] - F['y'], v[:, 0] * 0], 1)) * k)
    log('hood edge', len(edge), 'points')
    use = np.unique([i for t in keep for i in t]); new = -np.ones(len(v), int); new[use] = np.arange(len(use))
    solid = Piece('solid', '', v, f, n, np.zeros((len(v), 2)), fig.weights(v, part=part))
    v, n, short, part = v[use], n[use], short[use], part[use]
    keep = [[int(new[i]) for i in t] for t in keep]
    w, limb = fig.weights(v, part=part), fig.weights(v, part=part, flesh=False)
    src, uv, faces = fig.unwrap(v, keep, n, limb)
    flow = fig.hair(v, n, limb)
    flow[:, 3] *= short
    body = Piece('Body', 'fur', v[src], faces, n[src], uv, w[src], flow[src])
    log('unwrapped', len(body.v), 'points', len(faces), 'faces')

    plate = face.plate(fig)
    extras = [p for f in spec['extras'] for p in named(f)(fig)]
    fig.pieces = [body, plate, face.lining(fig)] + clothes + extras
    fig.shade([solid] + clothes + extras, rays=a.rays)
    log('shaded')
    parts = face.eyes(fig) + face.mouth(fig)

    g = Glb(); g.j['extensionsUsed'] = g.j['extensionsRequired'] = ['KHR_mesh_quantization']
    root = g.node('Character_Root', extras={'figure': a.name})
    J = spec['joints']
    side = lambda p, k: [p[0] * k, p[1], p[2]]
    joints = {}
    for part in ('Joint_Arm', 'Leg') + (('Ear',) if spec['ears'] else ()):
        for k, s in (('L', 1), ('R', -1)):
            joints[f'{part}_{k}'] = g.node(f'{part}_{k}', parent=root, translation=side(J[part], s))
    for k, s in (('L', 1), ('R', -1)):
        joints[f'Joint_Elbow_{k}'] = g.node(f'Joint_Elbow_{k}', parent=joints[f'Joint_Arm_{k}'], translation=side((np.array(J['Joint_Elbow']) - J['Joint_Arm']).tolist(), s))
        g.node(f'Anchor_Hand_{k}', parent=joints[f'Joint_Elbow_{k}'], translation=side((np.array(spec['hand']) - J['Joint_Elbow']).tolist(), s))
    F = spec['face']
    fz = lambda x, y: float(face.surface(fig, x, y)[0][0, 2])
    for name, p in {'Head_Top': (0, spec.get('head_top', 0.683), 0), 'Seat': (0, -0.5, -0.05), 'Feet': (0, -0.75, 0.01), 'Chest': (0, 0.05, 0.36), 'Face': (0, F['y'], fz(0, F['y'])),
                    'Mouth': (0, F['mouth'][0], fz(0, F['mouth'][0])), 'Eye_L': (F['eye'][0], F['eye'][1], fz(*F['eye'][:2])), 'Eye_R': (-F['eye'][0], F['eye'][1], fz(*F['eye'][:2]))}.items():
        g.node(f'Anchor_{name}', parent=root, translation=[float(x) for x in p])
    tri = {p.name: add(g, p, root) for p in fig.pieces + parts}
    for name in spec['accessories']:
        grp = g.node(f'Acc_{name}', parent=root, extras={'default_visible': False})
        tri[name] = sum(add(g, p, grp) for p in getattr(gear, name.lower())(fig))
    out = a.out or os.path.join(HERE, '..', '..', 'app', 'packs', 'characters', a.name, f'{a.name}.glb')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    g.save(out)
    log(tri, 'total', sum(tri.values()), f'{os.path.getsize(out) / 1024:.0f} KB ->', os.path.relpath(out))


main()
