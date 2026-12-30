"""The room from above: furniture as it stands in room.glb, and the places, routes and touch boxes of pack.json on it.
Prints every route on which furniture reaches further into the body than tests/ways_in_page.mjs lets it, and what furniture.

    uv run --with numpy --with pillow --with scipy python3 scripts/room_plan.py ROOM OUT.png [INSTANCE]

The body is that of INSTANCE's character at its "characterScale", in the room as the page fits it to that size; left out, of
the instance with the room's own name, or of jolly. An instance that has no room of its own may stand for ROOM: it is judged in
the room it lives in. A stool is in the way like furniture, and a walk to what is stood on one ends at its "walk.step".

x runs right and z down, in metres, as in pack.json: the window wall of the shipped room is on the right, its back wall on top.
White is open floor. Pink stands there in one season only; it counts all year. Blue circle: stand, as wide as the body. Purple arrow: a seat and the way it faces. Green: hub and routes. Yellow: touch. Red: too near.
Only what stands between ankle and chest is drawn dark; rugs and lamps' heads are pale."""
import json
import math
import os
import struct
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

import packs

APP = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'app')
ROOT = os.path.join(APP, 'packs', 'rooms')
PX = 150                      # pixels a metre
BRUSH, SINK = 0.10, 0.15      # how far furniture may reach into the trunk, and what is sat on (tests/ways_in_page.mjs)
SWAY = 0.055                  # how far a walk leans to the side of its line
BANDS = np.arange(0.10, 1.31, 0.10)


def pack_of(path):
    p = json.load(open(path, encoding='utf-8'))
    if 'extends' not in p:
        return {**packs.resolve(p), 'dir': os.path.dirname(path)}
    base = pack_of(os.path.normpath(os.path.join(os.path.dirname(path), p.pop('extends'))))
    out = packs.lay(base, p)
    out['dir'], out['of'] = (os.path.dirname(path), p.get('id')) if 'glb' in p else (base['dir'], base.get('of', base.get('id')))
    return out


def opened(path):
    """the GLB's JSON, and what reads an accessor of it"""
    d = open(path, 'rb').read()
    if b'EXT_meshopt_compression' in d[20:20 + struct.unpack('<I', d[12:16])[0]]:
        d = subprocess.run(['node', os.path.join(APP, '..', 'scripts', 'pack_glb.mjs'), '--open', path], check=True, capture_output=True).stdout
    n = struct.unpack('<I', d[12:16])[0]
    j, b = json.loads(d[20:20 + n]), d[28 + n:]

    def read(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]
        t = {5120: 'i1', 5121: 'u1', 5122: 'i2', 5123: 'u2', 5125: 'u4', 5126: 'f4'}[a['componentType']]
        k = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[a['type']]
        size = np.dtype(t).itemsize
        step = v.get('byteStride', size * k) // size
        x = np.frombuffer(b, t, offset=v.get('byteOffset', 0), count=(a['count'] - 1) * step + k)
        x = np.concatenate([x, np.zeros(step - k, t)]).reshape(a['count'], step)[:, :k]
        return x / 32767 if a.get('normalized') and t == 'i2' else x
    return j, read


def trunk_of(inst):
    """The trunk of an instance's character as an ellipsoid: half its width, half its height, its middle over the floor."""
    file = os.path.join(APP, 'instances', f'{inst}.json')
    I = json.load(open(file, encoding='utf-8'))
    C = pack_of(os.path.normpath(os.path.join(os.path.dirname(file), I['packs']['character'])))
    j, read = opened(os.path.join(C['dir'], C['glb']))
    size, low = {}, []
    for node in j['nodes']:
        for p in j['meshes'][node['mesh']]['primitives'] if 'mesh' in node else []:
            if '_SKIN' in p['attributes']:
                v = read(p['attributes']['POSITION']); low.append(v[:, 1].min())
                v = v[read(p['attributes']['_SKIN'])[:, 2] < 128]
                if len(v):
                    size[node['name']] = v.min(0), v.max(0)
    if C['names']['body'] not in size:
        raise SystemExit(f'the figure of {inst} does not tell its trunk from its limbs: name another instance')
    # clothes that go right round the trunk make it wider; a beak or a tail does not
    bare = np.subtract(*size[C['names']['body']][::-1])
    worn = [q for q in size.values() if ((q[1] - q[0])[[0, 2]] >= bare[[0, 2]] * 0.7).all()]
    lo, hi = np.min([q[0] for q in worn], 0), np.max([q[1] for q in worn], 0)
    if C.get('of', C['id']) != C['id']:
        print(f'{inst} has no "glb" of its own: measured with the body of {C["of"]}')
    s = I['characterScale']
    return (hi[0] - lo[0]) / 2 * s, (hi[1] - lo[1]) / 2 * s, ((lo[1] + hi[1]) / 2 - min(low)) * s


def room_for(trunk, most):
    """For each band of heights, how near the body's middle may come to what stands there."""
    x, y, mid = trunk
    d = np.arange(0.005, 0.8, 0.005)
    out = []
    for b in BANDS:
        u = np.linspace(b, b + 0.10, 5)[:, None] - mid
        r = np.sqrt((d / x) ** 2 + (u / y) ** 2)
        deep = np.where(r < 1, np.hypot(d, u) * (1 / r - 1), 0) > most
        out.append(d[deep.any(0)].max() if deep.any() else 0.0)
    return out


def nodes_of(path):
    """name, triangles in the room's axes, shown at the start"""
    j, read = opened(path)
    for node in j['nodes']:
        for c in node.get('children', []):
            m = j['nodes'][c]
            if 'mesh' not in m or node['name'] == 'Room_Root':
                continue
            q = node.get('rotation', [0, 0, 0, 1]); yaw = 2 * math.atan2(q[1], q[3])
            R = np.array([[math.cos(yaw), 0, math.sin(yaw)], [0, 1, 0], [-math.sin(yaw), 0, math.cos(yaw)]])
            tri = []
            for p in j['meshes'][m['mesh']]['primitives']:
                v = read(p['attributes']['POSITION']) * m.get('scale', [1, 1, 1]) + m.get('translation', [0, 0, 0])
                tri.append((v @ R.T + node.get('translation', [0, 0, 0]))[read(p['indices']).ravel().astype(int)].reshape(-1, 3, 3))
            yield node['name'], np.concatenate(tri), node.get('extras', {}).get('default_visible', True)
    j_nodes = {n['name']: n for n in j['nodes']}
    nodes_of.anchors = {k: (v.get('translation', [0, 0, 0]), 2 * math.atan2(*(v.get('rotation', [0, 0, 0, 1])[i] for i in (1, 3)))) for k, v in j_nodes.items()}


def fitted(P, inst):
    """The room pack as the page reads it for the size of INST's body: its seats and places to stand moved (js/core/size.js)."""
    scale = json.load(open(os.path.join(APP, 'instances', f'{inst}.json'), encoding='utf-8')).get('characterScale', 0.95)
    js = "const { fitRoom } = await import(process.argv[1]); let s = ''; for await (const c of process.stdin) s += c; console.log(JSON.stringify(fitRoom(JSON.parse(s), Number(process.argv[2]))));"
    size = os.path.abspath(os.path.join(APP, 'js', 'core', 'size.js'))
    run = subprocess.run(['node', '--input-type=module', '-e', js, size, str(scale)], input=json.dumps(P), capture_output=True, text=True)
    if run.returncode:
        raise SystemExit(run.stderr)
    return json.loads(run.stdout)


def stools(P, file):
    """name, triangles of what is stood on (the props "under" a place), built by the page's own shapes."""
    under = {k: v for k, v in P.get('props', {}).items() if v.get('under')}
    if not under:
        return []
    root = os.path.abspath(os.path.join(APP, '..'))
    js = """
const { pathToFileURL } = await import('node:url');
const from = (rel) => import(pathToFileURL(`${process.argv[1]}/${rel}`).href);
await from('scripts/three_in_node.mjs');
const THREE = await import('three');
const { readPack } = await from('scripts/packs.mjs');
const { makeShape, ownShapes } = await from('app/js/studio/props.js');
const own = await ownShapes(readPack(process.argv[2]), (file) => import(pathToFileURL(file).href));
let s = ''; for await (const c of process.stdin) s += c;
const material = () => new THREE.MeshBasicMaterial(), out = [], v = new THREE.Vector3();
for (const [name, P] of Object.entries(JSON.parse(s))) {
  const { object } = makeShape(P, material, own, `props.${name}`), tri = [];
  object.position.set(...P.at);
  object.rotation.set(...(P.rot ?? [0, 0, 0]).map(THREE.MathUtils.degToRad));
  object.updateMatrixWorld(true);
  object.traverse((o) => {
    if (!o.isMesh) return;
    const at = o.geometry.attributes.position, index = o.geometry.index;
    for (let i = 0; i < (index ?? at).count; i++) tri.push(...v.fromBufferAttribute(at, index ? index.getX(i) : i).applyMatrix4(o.matrixWorld).toArray());
  });
  out.push([`Prop_${name}`, tri]);
}
console.log(JSON.stringify(out));
"""
    run = subprocess.run(['node', '--input-type=module', '-e', js, root, os.path.abspath(file)], input=json.dumps(under), capture_output=True, text=True)
    if run.returncode:
        raise SystemExit(run.stderr)
    return [(name, np.array(tri).reshape(-1, 3, 3)) for name, tri in json.loads(run.stdout)]


def main(room, out, inst=None):
    who = inst or (room if os.path.exists(os.path.join(APP, 'instances', f'{room}.json')) else 'jolly')
    trunk = trunk_of(who)
    file = os.path.join(ROOT, room, 'pack.json')
    if not os.path.exists(file):
        inst = os.path.join(APP, 'instances', f'{room}.json')
        if not os.path.exists(inst):
            raise SystemExit(f'{room} is neither a room pack nor an instance')
        file = os.path.normpath(os.path.join(os.path.dirname(inst), json.load(open(inst, encoding='utf-8'))['packs']['room']))
    P = fitted(pack_of(file), who)
    walls = {n for c in P.get('cutaway', []) for n in c['nodes']}
    season = {n for v in P.get('decorations', {}).values() for n in v.get('show', [])}
    parts = [(n, t) for n, t, shown in nodes_of(os.path.join(P['dir'], P['glb'])) if shown or n in season and t[:, :, 1].min() < 0.1]
    stepped = stools(P, file)
    parts += stepped
    W = P['walk']
    frame = [nodes_of.anchors[P['anchors'][k]][0] for k in ('frameMin', 'frameMax')]
    x0, z0 = min(f[0] for f in frame) - 0.4, min(f[2] for f in frame) - 0.4
    w, h = (int((max(f[i] for f in frame) + 0.4 - o) * PX) for i, o in ((0, x0), (2, z0)))
    at = lambda p: ((p[0] - x0) * PX, (p[1] - z0) * PX)
    im = Image.new('RGB', (w, h), (214, 224, 210)); d = ImageDraw.Draw(im)
    # what stands all year, then what stands in one season only: what is passed, what is sat on, each by height
    masks = lambda: [[[Image.new('L', (w, h), 0) for _ in BANDS] for _ in range(2)] for _ in range(2)]
    solid = masks()
    # apart from the furniture: a route may end close to a stool only where it is that stool one gets onto
    on_stool = {name: masks() for name, _ in stepped}
    seats = []
    for s in P['places'].values():
        s = {'anchor': s} if isinstance(s, str) else s
        seats.append([u + v for u, v in zip(nodes_of.anchors[s['anchor']][0], s.get('offset', [0, 0, 0]))] if s.get('anchor') in nodes_of.anchors else s.get('at', [99, 99, 99]))
    stood, labels = [], []
    for name, t in sorted(parts, key=lambda q: q[1][:, :, 1].max()):
        lo, hi = t.min((0, 1)), t.max((0, 1))
        floor = hi[1] < 0.02 and name.startswith('Floor')
        if hi[1] < 0.0 or lo[1] > 1.9 or (hi[0] - lo[0]) * (hi[2] - lo[2]) > 40 or not floor and hi[1] < 0.02:
            continue
        stands = name not in walls and hi[1] > 0.14 and (not name.startswith('Prop_') or lo[1] < 0.02)
        sat = any(lo[0] < x < hi[0] and lo[2] < z < hi[2] and lo[1] < y < hi[1] + 0.15 for x, y, z in seats)
        if stands:
            stood.append((name, t.reshape(-1, 3)))
        for q in t[t[:, :, 1].min(1) < BANDS[-1]]:
            xy = [at((p[0], p[2])) for p in q]
            d.polygon(xy, fill=(252, 250, 244) if floor else (150, 146, 156) if name in walls else (236, 178, 178) if name in season else (196, 176, 150) if stands else (236, 226, 214))
            for b in np.flatnonzero((BANDS < q[:, 1].max()) & (BANDS + 0.10 > q[:, 1].min())) if stands else ():
                ImageDraw.Draw(on_stool.get(name, solid)[name in season][sat][b]).polygon(xy, fill=255)
        if not floor and (stands or name in walls) and (hi - lo)[[0, 2]].max() > 0.25:
            labels.append((name, at(((lo[0] + hi[0]) / 2, (lo[2] + hi[2]) / 2))))
    # how much further off the body's middle ought to be, at every point of the floor
    def short_of(solid):
        return [np.max([need + SWAY - ndi.distance_transform_edt(np.asarray(s) == 0) / PX for by, most in zip(kind, (BRUSH, SINK))
                        for s, need in zip(by, room_for(trunk, most)) if need and s.getbbox()] + [np.full((h, w), -9.0)], 0) for kind in solid]

    short = short_of(solid)
    by_stool = {name: short_of(m) for name, m in on_stool.items()}

    def over(p, k, short=short):
        x, y = (int(v) for v in at(p))
        return short[k][min(max(y, 0), h - 1), min(max(x, 0), w - 1)]

    def nearest(p, k):
        return min((np.hypot(v[:, 0] - p[0], v[:, 2] - p[1])[v[:, 1] > BANDS[0]].min(initial=9), n) for n, v in stood if (n in season) == bool(k))[1]

    for b in P.get('touch', []):
        c, s = math.cos(math.radians(b.get('yawDeg', 0))), math.sin(math.radians(b.get('yawDeg', 0)))
        X, Z = b['half'][0], b['half'][2]
        d.polygon([at((b['at'][0] + u * c + v * s, b['at'][2] - u * s + v * c)) for u, v in ((-X, -Z), (X, -Z), (X, Z), (-X, Z))], outline=(214, 170, 20), width=3)

    stand, via, hub = W['stand'], W.get('via', {}), W['hub']
    # where the walk itself ends: what is stood on a stool is climbed from the step before it
    end = {n: W['step'][n] if W.get('up', {}).get(n) else p for n, p in stand.items()}
    direct = [tuple(sorted(p)) for p in W.get('direct', [])]
    mounts = {(n, name) for name, t in stepped for n in W.get('up', {})
              if math.dist(stand[n], (t.mean((0, 1))[0], t.mean((0, 1))[2])) < (t[:, :, 0].max() - t[:, :, 0].min()) / 2}
    near, legs = {}, set()
    names = [n for n in stand]
    for i, a in enumerate(names):
        for b in names[i + 1:]:
            mid = [] if tuple(sorted((a, b))) in direct else [hub]
            pts = [end[a], *via.get(a, [])[::-1], *mid, *via.get(b, []), end[b]]
            for p, q in zip(pts, pts[1:]):
                legs.add((tuple(p), tuple(q)))
            run = np.concatenate([np.linspace(p, q, max(2, int(math.dist(p, q) / 0.04))) for p, q in zip(pts, pts[1:])])
            # one stands close to what one uses: the ends of a route may be near it
            clear = lambda p, ends: all(math.dist(p, end[n]) > 0.35 for n in ends)
            checked = [(short, [p for p in run if clear(p, (a, b))])]
            checked += [(m, [p for p in run if clear(p, [n for n in (a, b) if (n, name) in mounts])]) for name, m in by_stool.items()]
            for k in (0, 1):
                found = [(over(p, k, m), p) for m, mids in checked for p in mids]
                g, worst = max(found, key=lambda q: q[0], default=(0, None))
                if g > 0:
                    near[f'{a} - {b}', k] = (worst, g)
    for p, q in legs:
        d.line([at(p), at(q)], fill=(86, 160, 96), width=2)
    X, Y = at(hub); d.ellipse([X - 9, Y - 9, X + 9, Y + 9], fill=(40, 130, 60)); d.text((X + 11, Y - 5), 'hub', fill=(20, 90, 40), font_size=15)
    for n, p in stand.items():
        X, Y = at(p); r = trunk[0] * PX
        d.ellipse([X - r, Y - r, X + r, Y + r], outline=(50, 90, 200), width=2); d.text((X - 20, Y - 7), n, fill=(30, 60, 170), font_size=15)
        if n in W.get('face', {}):
            f = math.radians(W['face'][n]); d.line([X, Y, X + r * math.sin(f), Y + r * math.cos(f)], fill=(50, 90, 200), width=3)
    for n, s in P['places'].items():
        s = {'anchor': s} if isinstance(s, str) else s
        if 'anchor' in s:
            if s['anchor'] not in nodes_of.anchors:
                raise SystemExit(f'places.{n}: no anchor {s["anchor"]} in the GLB')
            o, yaw = nodes_of.anchors[s['anchor']]; o = [u + v for u, v in zip(o, s.get('offset', [0, 0, 0]))]
        else:
            o, yaw = s['at'], math.radians(s.get('yawDeg', 0))
        X, Y = at((o[0], o[2]))
        d.line([X, Y, X + 60 * math.sin(yaw), Y + 60 * math.cos(yaw)], fill=(150, 40, 170), width=5); d.ellipse([X - 7, Y - 7, X + 7, Y + 7], fill=(150, 40, 170)); d.text((X + 9, Y + 5), n, fill=(120, 20, 140), font_size=15)
    for n, (X, Y) in labels:
        d.text((X - 3.4 * len(n), Y - 6), n, fill=(70, 60, 50), font_size=13)
    for p, g in near.values():
        X, Y = at(p); d.ellipse([X - 12, Y - 12, X + 12, Y + 12], outline=(220, 30, 30), width=4)
    im.save(out)
    for (route, k), (p, g) in sorted(near.items(), key=lambda q: -q[1][1]):
        print(f'{g:.2f} m too near {nearest(p, k)}: {route} at [{p[0]:.2f}, {p[1]:.2f}]' + (', which stands there in one season only' if k else ''))
    for n, p in end.items():
        if any(np.asarray(s)[int(at(p)[1]), int(at(p)[0])] for m in (solid, *on_stool.values()) for kind in m for by in kind for s in by):
            print(f'inside furniture: stand.{n} {p}')
    year = sum(not k for _, k in near)
    print(f'{out}: {len(stand)} stands, {year} routes too near for {who}, {2 * trunk[0]:.2f} m wide, and {len(near) - year} too near to what stands there in one season only')


main(*sys.argv[1:])
