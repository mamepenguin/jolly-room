"""What grows and lies along the open edges of the island: blades of grass that spill over the timber and the
rim, daisies in their season, drifts of snow."""
import math
import random

from mathutils import Vector

from kit.geo import Builder, Chunk, ellipsoid, fbm, grid
from .shell import HX, HY, RIM_X, RIM_Y, edging, height, outline, strips

UP = Vector((0, 0, 1))


def _tuft(rnd, root, lean, n, length, wide=0.0042, spread=0.016):
    """Blades from one root that part and bow towards `lean`."""
    v, f, uv = [], [], []
    for _ in range(n):
        l = length * rnd.uniform(0.55, 1.15)
        p = root + Vector((rnd.gauss(0, spread), rnd.gauss(0, spread), 0))
        a = rnd.uniform(0, 2 * math.pi)
        side = Vector((math.cos(a), math.sin(a), 0))
        d = (UP + side.cross(UP) * rnd.uniform(0.1, 0.5) + lean * rnd.uniform(0.3, 1.0)).normalized()
        w, m = wide * rnd.uniform(0.7, 1.2), 4
        k = len(v)
        for i in range(m):
            v += [p - side * w * (1 - 0.20 * i) / 2, p + side * w * (1 - 0.20 * i) / 2]
            p = p + d * l / m
            d = (d + (lean * 0.55 - UP * 0.16) * (0.5 + i * 0.5)).normalized()
        v.append(p)
        for i in range(m - 1):
            f.append([k + 2 * i, k + 2 * i + 1, k + 2 * i + 3, k + 2 * i + 2]); uv.append([(0, 0)] * 4)
        f.append([k + 2 * m - 2, k + 2 * m - 1, k + 2 * m]); uv.append([(0, 0)] * 3)
    return Chunk(v, f, uv)


def _stones():
    return [(x, y, r) for x, y, r, *_ in edging()]


def tufts():
    """Blades where the shells of the turf end: over the timber, at its foot, over the rim, against the stones."""
    b = Builder('Turf_Blades', lm=0.9)
    rnd = random.Random(77)

    def put(root, lean, n, length):
        hue, low = rnd.uniform(-1, 1), root.z

        def tone(p):
            k = 0.62 + 0.50 * min(max((p - root).length / 0.05, 0), 1)
            return (1.0 + 0.16 * hue) * k, k, (0.85 - 0.12 * hue) * k
        b.add(_tuft(rnd, root, lean, n, length), 'blade', tone, lm=0.30)
    # the lawn is thick in places and thin in others, and so is its edge
    thick = lambda p: 0.35 + 0.65 * min(max(0.5 + 1.3 * fbm((p[0] * 2.1 + 5, p[1] * 2.1, 2.0), 2), 0), 1)
    for along, end in (((1, 0), HX + 0.10), ((0, 1), HY + 0.10)):
        s = -(HX if along[0] else HY) - 0.12
        while s < end:
            s += rnd.uniform(0.018, 0.042)
            out = Vector((-along[1], -along[0], 0))
            p = Vector((s, RIM_Y, 0)) if along[0] else Vector((RIM_X, s, 0))
            if rnd.random() < thick(p):
                put(p - out * rnd.uniform(0.008, 0.034) + UP * 0.004, out * rnd.uniform(0.5, 1.0), rnd.randint(4, 7), rnd.uniform(0.045, 0.078))
            if rnd.random() < 0.50 * thick(p * 1.7):
                q = p + out * rnd.uniform(0.010, 0.030)
                put(Vector((q.x, q.y, height(q.x, q.y)[0] - 0.004)), out * rnd.uniform(-0.1, 0.4), rnd.randint(4, 7), rnd.uniform(0.050, 0.095))
    a = 0.0
    while a < 2 * math.pi:
        a += rnd.uniform(0.006, 0.014)
        x, y = outline(a, rnd.uniform(0.02, 0.125))
        if x > HX or y > HY:
            continue
        p = Vector((x, y, height(x, y)[0] - 0.004))
        if rnd.random() < thick(p):
            put(p, Vector((math.cos(a), math.sin(a), 0)) * rnd.uniform(0.4, 1.0), rnd.randint(4, 7), rnd.uniform(0.050, 0.085))
    for sx, sy, r in _stones():
        for _ in range(int(3 + r * 50)):
            w = rnd.uniform(0, 2 * math.pi)
            out = Vector((math.cos(w), math.sin(w), 0))
            x, y = sx + out.x * r * 1.02, sy + out.y * r * 1.02
            if x > RIM_X - 0.01 and y > RIM_Y - 0.01:
                continue
            put(Vector((x, y, height(x, y)[0] - 0.004)), out * rnd.uniform(0.0, 0.5), rnd.randint(3, 6), rnd.uniform(0.040, 0.080))
    return b


def daisies():
    """Little companies of daisies and a few buttercups, most of them turned to the light."""
    b = Builder('Season_Daisies', lm=0.9, default_visible=False)
    stones = _stones()
    rnd = random.Random(19)
    beds = []
    for _ in range(400):
        x, y = (rnd.uniform(RIM_X - 0.10, HX - 0.2), RIM_Y - rnd.uniform(0.07, 0.30)) if rnd.random() < 0.45 else (RIM_X - rnd.uniform(0.07, 0.30), rnd.uniform(RIM_Y - 0.10, HY - 0.2))
        if all(math.hypot(x - sx, y - sy) > r + 0.05 for sx, sy, r in stones) and all(math.hypot(x - q[0], y - q[1]) > 0.52 for q in beds) and height(x, y)[1] < 0.92:
            beds.append((x, y))
        if len(beds) == 11:
            break
    for k, (x, y) in enumerate(beds):
        gold = k % 4 == 3
        for i in range(rnd.randint(6, 12)):
            a, r = i * 2.399 + k, 0.030 * math.sqrt(i + 0.3) * rnd.uniform(0.7, 1.2)
            px, py = x + r * math.cos(a), y + r * math.sin(a)
            if any(math.hypot(px - sx, py - sy) < r0 for sx, sy, r0 in stones) or (px > RIM_X - 0.015 and py > RIM_Y - 0.015):
                continue
            z = height(px, py)[0]
            h, s = rnd.uniform(0.045, 0.072), rnd.uniform(0.0125, 0.0165) * (0.7 if gold else 1)
            top = Vector((px + rnd.uniform(-0.01, 0.01), py + rnd.uniform(-0.01, 0.01), z + h))
            tilt = dict(rx=rnd.uniform(-10, 34), rz=rnd.uniform(-60, 10))
            n, v, f = 5 if gold else 13, [], []
            for j in range(n):
                w, q = 2 * math.pi * j / n, math.pi / n * (1.15 if gold else 0.92)
                m = len(v)
                v += [(0.12 * s * math.cos(w), 0.12 * s * math.sin(w), 0), (0.72 * s * math.cos(w - q), 0.72 * s * math.sin(w - q), 0.16 * s), (s * math.cos(w), s * math.sin(w), (0.55 if gold else 0.10) * s), (0.72 * s * math.cos(w + q), 0.72 * s * math.sin(w + q), 0.16 * s)]
                f.append([m, m + 1, m + 2, m + 3])
            b.add(Chunk(v, f, [[(0, 0)] * 4 for _ in f]).facing(UP).at(**tilt).at(*top), 'petal', (1.0, 0.74, 0.08) if gold else (1, 1, 1), lm=0.4)
            b.add(ellipsoid(0.34 * s, 0.34 * s, 0.22 * s, 8, 5).at(z=0.10 * s).at(**tilt).at(*top), 'petal', (0.93, 0.56, 0.06), lm=0.2)
            b.add(Chunk([(px - 0.0012, py, z), (px + 0.0012, py, z), top + Vector((0.0010, 0, 0)), top - Vector((0.0010, 0, 0))], [[0, 1, 2, 3]], [[(0, 0)] * 4]), 'blade', (0.9, 1.0, 0.7), lm=0.1)
    return b


def _loaf(at, r, h, seed, long=1.0, yaw=0.0, nu=22, nv=7, room=None, rough=1.0):
    """A cushion of snow, drawn in a little where it meets the ground. at(x, y) is the ground's height;
    room(x, y) brings a point back that lies where no snow can."""
    c, s = math.cos(yaw), math.sin(yaw)
    low = math.cos(math.radians(102))

    def f(u, v):
        a, q = 2 * math.pi * u, math.radians(102) * v
        n = Vector((math.cos(a), math.sin(a), seed * 1.7))
        k = r * (1 + 0.16 * rough * fbm(n * 0.8, 2)) * math.sin(q) ** 0.80
        px, py = k * math.cos(a) * long, k * math.sin(a)
        x, y = px * c - py * s, px * s + py * c
        if room:
            x, y = room(x, y)
        lump = 1 + rough * (0.16 * fbm((x / r * 0.9 + seed, y / r * 0.9, 2.0), 2) + 0.10 * fbm((x / r * 2.4, y / r * 2.4 + seed, 5.0), 2))
        return Vector((x, y, at(x, y) - 0.006 + h * lump * (math.cos(q) - low) / (1 - low)))
    c = grid(f, nu, nv, (1, 1)).facing(UP)
    # spread out as a round, not cut from the top to the ground: the light on it has no seam
    far = 1.5 * r * math.sqrt(long)
    return Chunk(c.v, c.f, [[(far * v * math.cos(2 * math.pi * u), far * v * math.sin(2 * math.pi * u)) for u, v in q] for q in c.uv]).as_sheet()


def drifts():
    """Snow that has gathered: a cushion on each stone in the lee of the timber, crumbs on the timber. The dust on
    the grass is the turf's own (materials.js snowDust)."""
    b = Builder('Snow_Drifts', lm=0.7, default_visible=False)
    rnd = random.Random(5)
    for k, (x, y, r, long, yaw) in enumerate(edging()):
        ground0 = height(x, y)[0] - 0.22 * r

        def beside(px, py, x=x, y=y):
            # against the timber it lies flat
            if x < RIM_X:
                return min(px, RIM_X - 0.004 - x), py
            return px, min(py, RIM_Y - 0.004 - y)

        def under(px, py, x=x, y=y, low=ground0):
            # over the rim it does not follow the ground down
            return max(height(px + x, py + y)[0], low)
        # what fell in two goes lies in two heaps
        lobes = ((-0.36, 1.02, 0.74), (0.52, 0.74, 0.74)) if rnd.random() < 0.55 else ((0.0, 1.06, 1.0),)
        flip = rnd.choice((-1, 1))
        for q, wide, far in lobes:
            dx, dy = (flip * q * r * long * t for t in (math.cos(yaw), math.sin(yaw)))
            b.add(_loaf(lambda px, py: under(px + dx, py + dy), r * wide, r * wide * rnd.uniform(0.60, 0.80), k + q, long * far, yaw, 26, 9,
                        lambda px, py: (lambda e: (e[0] - dx, e[1] - dy))(beside(px + dx, py + dy)), 1.0).at(x + dx, y + dy, 0).as_sheet(), 'snow', lm=0.9)
    for f, length in strips():
        s = 0.0
        while s < length:
            s += rnd.uniform(0.02, 0.07) if rnd.random() < 0.62 else rnd.uniform(0.18, 0.50)
            r = 0.010 + 0.022 * rnd.random() ** 2
            if s > length - 0.05:
                break
            p, n = f(s / length, rnd.uniform(0.30, 0.70))
            along = f(min(s / length + 0.01, 1), 0.5)[0] - f(s / length, 0.5)[0]
            c = _loaf(lambda px, py: 0.0, r, r * rnd.uniform(0.40, 0.60), k + s, rnd.uniform(1.2, 2.3), math.atan2(along.y, along.x) + rnd.uniform(-0.3, 0.3), 14, 5)
            b.add(c.at(p.x, p.y, p.z).as_sheet(), 'snow', lm=0.5)
    return b
