"""What comes and goes with the year: a small tree in a pot where the Christmas tree stands in December,
and a few things on the furniture. Every piece is a node of its own, out of sight until its days."""
import math
import random

from mathutils import Matrix, Vector

from kit.geo import Builder, Chunk, ellipsoid, extrude, fbm, grid, lathe, smooth_path, tube
from .decor import _pot, bow
from .shell import HX, WIN, floor_shade

SPOT = (2.76, -1.62, 0)
UP = Vector((0, 0, 1))


def _aim(p, d, roll=0.0):
    """A frame at p whose y runs along d."""
    q = d.to_track_quat('Y', 'Z')
    return Matrix.Translation(p) @ q.to_matrix().to_4x4() @ Matrix.Rotation(roll, 4, 'Y')


def _spray(b, p, d, l, cell, tone, roll, mat='sprig', cols=3, rows=2, bend=0.18, cup=0.0):
    """A bent card with the end of a branch on it."""
    c0, r0 = cell

    def f(s, t):
        x = (s - 0.5) * l
        # cupped as well as bent, so that it shows some face to every side
        return x * (1 - 0.1 * t), l * t, -bend * l * t * t - abs(x) * 0.30 - cup * x * x / l
    e = 0.006
    c = grid(f, 4 if cup else 2, 3, (1, 1)).uvmap(lambda u: ((c0 + e + (1 - 2 * e) * u[0]) / cols, (r0 + e + (1 - 2 * e) * u[1]) / rows))
    b.add(c.xf(_aim(p, d, roll)), mat, tone, lm=0.16)


def _limbs(b, rnd, height, crown, spread, n=8, r=0.030, lean=0.03, start=0.52, flat=1.0, droop=0.0, turn=0.0):
    """A bent trunk and boughs that fork twice. Returns the ends of the twigs: [(point, direction)].
    start: where on the trunk the boughs begin; flat below 1 lays them out level; droop bends their ends down."""
    trunk = smooth_path([(0, 0, 0.24), (lean, -lean * 0.4, height * 0.45), (-lean * 0.7, lean * 0.6, height * 0.8), (lean * 0.4, 0, crown)], 6)
    m = len(trunk)
    b.add(tube(trunk, [r * (1 - 0.62 * i / (m - 1)) for i in range(m)], 10), 'bark', lm=0.7)
    ends = []

    def grow(p, d, l, w, depth):
        q = p + d * l * 0.55 + UP * l * 0.04
        d = (d - UP * droop * (depth + 1)).normalized()
        e = q + (d + Vector((rnd.uniform(-0.3, 0.3), rnd.uniform(-0.3, 0.3), rnd.uniform(-0.05, 0.35)))).normalized() * l * 0.45
        path = smooth_path([p, q, e], 3)
        b.add(tube(path, [w * (1 - 0.5 * i / (len(path) - 1)) for i in range(len(path))], 6 if depth else 8), 'bark', lm=0.4)
        out = (e - q).normalized()
        ends.append((e, out)); ends.append((q, (out + Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-0.2, 0.8)))).normalized()))
        if depth < 2:
            for k in range(2 if depth else 3):
                a = rnd.uniform(0.45, 0.95) * (1 if k % 2 else -1)
                side = Matrix.Rotation(a, 3, (out.cross(UP) if k == 2 else UP).normalized()) @ out
                grow(e if k < 2 else q, (side + UP * 0.15).normalized(), l * rnd.uniform(0.55, 0.72), w * 0.52, depth + 1)
    for i in range(n):
        a = turn + i * 2.399 + rnd.uniform(-0.2, 0.2)
        t = (i + 0.6) / n
        p = trunk[int((start + (0.98 - start) * t) * (m - 1))]
        el = (0.25 + 0.85 * t) * flat
        grow(Vector(p), Vector((math.cos(a) * math.cos(el), math.sin(a) * math.cos(el), math.sin(el))), spread * (1.0 - 0.35 * t), r * 0.42, 0)
    return ends


def _broadleaf(name, seed, kind, size, tone, per=2, crown=1.05, spread=0.30, glaze=None, pot=(0.205, 0.30), bend=0.18, cup=0.0, blush=0.0, back=0.25, **limbs):
    b = Builder(name, SPOT, lm=0.9, default_visible=False)
    _pot(b, 0, 0, 0, *pot, 'ceramic' if glaze else 'terracotta', glaze)
    floor_shade(b, 0.95)
    rnd = random.Random(seed)
    ends = _limbs(b, rnd, crown * 0.9, crown, spread, **limbs)
    mid = Vector((0, 0, sum(p.z for p, _ in ends) / len(ends)))
    far = max((p - mid).length for p, _ in ends)
    for p, d in ends:
        for k in range(per):
            q = (d + Vector((rnd.uniform(-0.8, 0.8), rnd.uniform(-0.8, 0.8), rnd.uniform(-0.5, 0.6)))).normalized()
            g = rnd.uniform(*tone)
            w = blush * rnd.random()

            def tone_at(v, g=g, w=w):
                # little light reaches the heart of the crown
                k = 0.42 + 0.58 * min(max(((v - mid).length / far - 0.25) / 0.65, 0), 1)
                return g * k, g * (1 - w) * k, g * (1 - 0.6 * w) * k
            _spray(b, p - q * size * back, q, size * rnd.uniform(0.8, 1.15), (kind, rnd.randrange(2)), tone_at, rnd.uniform(-0.9, 0.9), bend=bend, cup=cup)
    return b, rnd, ends


def _bloom(s, cup, kind=0, row=1):
    """One flower, or one leaf of the lower sprays, that looks along z."""
    (cu, cv), w = ((0.095, 0.905), 0.085) if kind == 0 else ((0.47, 0.90), 0.10)
    c = grid(lambda u, v: ((u - 0.5) * s, (v - 0.5) * s, cup * s * ((u - 0.5) ** 2 + (v - 0.5) ** 2) * 2), 2, 2, (1, 1))
    return c.uvmap(lambda q: ((kind + cu - w + 2 * w * q[0]) / 3, (row + cv - w + 2 * w * q[1]) / 2))


def _joined(parts):
    v, f, uv = [], [], []
    for c in parts:
        f += [[i + len(v) for i in q] for q in c.f]; uv += c.uv; v += c.v
    return Chunk(v, f, uv)


def _posy(rnd, p, r, n, size):
    """Flowers side by side on a ball, each a little its own way. Together they take the light as one ball does."""
    spin, out = rnd.uniform(0, 6.283), []
    for i in range(n):
        z = 1 - 2 * (i + 0.5) / n
        a = i * 2.399 + spin
        d = Vector((math.sqrt(1 - z * z) * math.cos(a), math.sqrt(1 - z * z) * math.sin(a), z))
        look = (d + Vector([rnd.uniform(-0.45, 0.45) for _ in range(3)])).normalized()
        m = Matrix.Translation(p + d * r * rnd.uniform(0.80, 1.12)) @ look.to_track_quat('Z', 'Y').to_matrix().to_4x4() @ Matrix.Rotation(rnd.uniform(0, 6.283), 4, 'Z')
        out.append(_bloom(size * rnd.uniform(0.85, 1.15), 0.34, 0, i % 2).xf(m))
    return _joined(out)


def _litter(b, rnd, n, kind, size, reach=0.62):
    """Single blooms and leaves that have come down round the pot."""
    for i in range(n):
        a, r = rnd.uniform(0, 6.283), rnd.uniform(0.24, reach)
        c = _bloom(size * rnd.uniform(0.8, 1.2), 0.16, kind)
        b.add(c.at(rz=rnd.uniform(0, 360)).at(r * math.cos(a), r * math.sin(a), 0.0045), 'sprig', lm=0.5)


def _narrow(b, k=0.82):
    """Slimmer than grown, so that one can pass the pot."""
    b.items = [(c.at(s=(k, k, 1)), *rest) for c, *rest in b.items]
    return b


def cherry():
    b, rnd, ends = _broadleaf('Season_Cherry', 307, 0, 0.130, (0.84, 1.0), per=0, crown=1.14, spread=0.40, glaze=(0.80, 0.84, 0.86), pot=(0.215, 0.235),
                           n=8, r=0.036, lean=0.085, start=0.42, flat=0.80, droop=0.05)
    mid = Vector((0, 0, sum(p.z for p, _ in ends) / len(ends)))
    far = max((p - mid).length for p, _ in ends)
    for p, d in ends:
        g, w = rnd.uniform(0.94, 1.10), rnd.random()
        k = 0.70 + 0.30 * min(max(((p - mid).length / far - 0.25) / 0.5, 0), 1)
        r = rnd.uniform(0.030, 0.044)
        b.add(_posy(rnd, p + d * r * 0.5, r, int(9 + r * 260), 0.040), 'sprig', (g * k * 1.10, g * k * (1.10 - 0.10 * w), g * k * (1.10 - 0.05 * w)), lm=0.40)
    _litter(b, rnd, 40, 0, 0.034)
    return b


def maple():
    b, rnd, _ = _broadleaf('Season_Maple', 503, 2, 0.215, (0.62, 0.92), per=2, crown=1.30, spread=0.36, glaze=(0.20, 0.25, 0.30), pot=(0.190, 0.34),
                        n=10, r=0.026, lean=-0.050, start=0.34, flat=0.42, droop=0.03, turn=1.1)
    _litter(b, rnd, 18, 2, 0.055)
    return b


def lemon():
    b, rnd, ends = _broadleaf('Season_Lemon', 401, 1, 0.225, (0.58, 0.82), per=3, crown=1.02, spread=0.235, n=9, r=0.027, lean=0.012, start=0.60, flat=1.0)
    # each hangs from the end of a twig, as far from the others as there are twigs
    tips = [Vector(p) + Vector(d).normalized() * 0.115 + Vector((p[0], p[1], 0)).normalized() * 0.03 for p, d in ends]
    outer = sorted(tips, key=lambda p: -math.hypot(p.x, p.y) - 0.35 * p.z)[:44]
    chosen = [outer[0]]
    while len(chosen) < 14:
        chosen.append(max(outer, key=lambda p: min((p - q).length for q in chosen)))
    for p in chosen:
        s = rnd.uniform(0.030, 0.037)
        half = smooth_path([(0, 0, -1.42 * s), (0.20 * s, 0, -1.34 * s), (0.42 * s, 0, -1.12 * s), (0.86 * s, 0, -0.55 * s), (1.0 * s, 0, 0.05 * s), (0.84 * s, 0, 0.62 * s), (0.44 * s, 0, 1.02 * s), (0.18 * s, 0, 1.14 * s), (0, 0, 1.16 * s)], 3)
        out = Vector((p.x, p.y, 0)).normalized()
        top = p + out * 0.035 - UP * 0.016
        fruit = lathe([(max(q.x, 0.0), q.z - 1.16 * s) for q in half], 26)
        b.add(fruit.at(rx=rnd.uniform(-14, 14), ry=rnd.uniform(-14, 14)).at(*top), 'food', (0.93, 0.72, 0.10), lm=0.5)
        b.add(tube(smooth_path([p - out * 0.05 - UP * 0.004, p + out * 0.020 + UP * 0.002, top - UP * 0.004], 3), 0.0030, 5), 'stem', lm=0.2)
    return b


def pine():
    """After Christmas: a young conifer with cones and a red bow on its pot."""
    b = Builder('Season_Pine', SPOT, lm=0.9, default_visible=False)
    _pot(b, 0, 0, 0, 0.205, 0.30, 'ceramic', (0.82, 0.78, 0.70))
    floor_shade(b, 0.95)
    rnd = random.Random(211)
    b.add(tube([(0, 0, 0.25), (0.006, 0, 0.8), (0, 0, 1.34)], [0.024, 0.017, 0.004], 9), 'bark', lm=0.5)
    H, z0 = 1.02, 0.36
    tiers = 15
    for i in range(tiers):
        t = i / tiers
        n = max(5, int(12 * (1 - t) + 4))
        for j in range(n):
            a = 2 * math.pi * (j + 0.5 * (i % 2)) / n + rnd.uniform(-0.15, 0.15)
            l = (0.40 * (1 - t) ** 0.8 + 0.075) * rnd.uniform(0.85, 1.1)
            up = 0.10 + 0.75 * t + rnd.uniform(-0.1, 0.1)
            d = Vector((math.cos(a) * math.cos(up), math.sin(a) * math.cos(up), math.sin(up)))
            g = rnd.uniform(0.75, 1.20)
            _spray(b, Vector((0, 0, z0 + H * t)), d, l, (rnd.randrange(2), 0), (g * 0.92, g, g * 1.02), rnd.uniform(-0.3, 0.3), 'fir', 2, 1, 0.10)
    _spray(b, Vector((0, 0, z0 + H - 0.07)), UP, 0.17, (0, 0), (1, 1, 1), 0.3, 'fir', 2, 1, 0.0)
    for i in range(9):                                # cones: scales in a spiral
        a, t = i * 2.399, 0.08 + 0.075 * i
        r = 0.33 * (1 - t) ** 0.8 + 0.03
        o = Vector((r * math.cos(a), r * math.sin(a), z0 + H * t - 0.015))
        for k in range(26):
            q = k / 25
            w = 0.017 * math.sin(math.pi * (0.16 + 0.80 * q)) ** 0.8
            e = k * 2.399
            b.add(ellipsoid(0.0062, 0.0075, 0.0032, 6, 4).at(rx=38).at(rz=math.degrees(e) - 90).at(w * math.cos(e), w * math.sin(e), -0.052 * q).at(*o), 'bark', lm=0.15)
    bow(b, Matrix.Translation((0.05, -0.208, 0.215)) @ Matrix.Rotation(math.radians(8), 4, 'Z'), 0.095, 'ribbon_red')
    return b


def pumpkins():
    b = Builder('Season_Pumpkins', (-2.62, -0.10, 0), lm=1.0, default_visible=False)
    floor_shade(b, 0.30)
    rnd = random.Random(31)
    for x, y, r, h, col, tilt in ((-0.04, 0.02, 0.150, 0.80, (0.80, 0.30, 0.055), 4), (0.115, -0.165, 0.098, 0.72, (0.86, 0.48, 0.13), -6), (-0.165, -0.150, 0.075, 0.86, (0.72, 0.70, 0.58), 3)):
        ribs, ph = 11, rnd.uniform(0, 6)

        def f(s, t, r=r, h=h, ribs=ribs, ph=ph):
            a, p = 2 * math.pi * s, math.pi * t
            rib = 1 - 0.095 * (1 - abs(math.sin(a * ribs / 2 + ph))) ** 2.2 * math.sin(p) ** 0.5
            q = r * (math.sin(p) ** 0.82) * rib * (1 + 0.03 * fbm((math.cos(a) * 2, math.sin(a) * 2, r * 50), 2))
            dent = 0.24 * math.exp(-(q / (0.42 * r)) ** 2)
            return q * math.cos(a), q * math.sin(a), r * h * (1 - math.cos(p) * (1 - dent))
        b.add(grid(f, 88, 22).outward().at(ry=tilt).at(x, y, 0), 'food', col)
        top = 2 * r * h * 0.76
        st = smooth_path([(x, y, top - 0.01), (x + 0.006, y, top + 0.32 * r), (x + 0.24 * r, y - 0.1 * r, top + 0.52 * r)], 5)
        b.add(tube(st, [r * (0.15 - 0.055 * i / (len(st) - 1)) for i in range(len(st))], 8), 'stem', (0.75, 0.70, 0.55), lm=0.6)
    return b


def mochi():
    """Two rice cakes and a bitter orange on a stand, for the new year."""
    b = Builder('Season_Mochi', (0.78, 1.66, 0.86), lm=1.0, default_visible=False)
    b.add(lathe([(0, 0), (0.036, 0), (0.033, 0.020), (0.030, 0.028), (0.062, 0.030), (0.062, 0.036), (0, 0.036)], 4).at(rz=45), 'wood_table')
    b.add(extrude([(-0.050, -0.050), (0.050, -0.050), (0.050, 0.050), (-0.050, 0.050)], 0.0008, 0.0).at(rx=-90).at(rz=45).at(0, 0, 0.0372), 'paper')
    for z, r in ((0.0380, 0.045), (0.0665, 0.033)):
        b.add(lathe([(0, 0), (r * 0.72, 0), (r * 0.94, r * 0.14), (r, r * 0.32), (r * 0.90, r * 0.54), (r * 0.60, r * 0.70), (0, r * 0.75)], 36).at(z=z), 'mochi', lm=0.8)
    b.add(ellipsoid(0.0165, 0.0165, 0.0145, 20, 12).at(0, 0, 0.1045), 'food', (0.93, 0.42, 0.05), lm=0.6)
    b.add(ellipsoid(0.010, 0.0045, 0.0012, 8, 4).at(rz=25).at(0.008, 0.003, 0.1195), 'stem', lm=0.3)
    return b


def chime():
    """A glass wind bell in the window, a strip of paper hanging from its clapper."""
    b = Builder('Season_Chime', (HX - 0.075, WIN['y'] - 0.30, WIN['z1'] - 0.03), -90, lm=0.7, default_visible=False)
    b.add(tube([(0, 0, 0), (0, 0, -0.14)], 0.0011, 5), 'throw_yarn', lm=0.2)
    r = 0.048
    bell = [(0.0, 0.0), (r * 0.42, -r * 0.08), (r * 0.80, -r * 0.40), (r, -r * 0.95), (r * 0.96, -r * 1.42), (r * 0.82, -r * 1.66)]
    b.add(lathe(bell[::-1], 36).at(0, 0, -0.14), 'glass')
    for k in range(5):                                # painted fish-red dabs round the glass
        a = 2 * math.pi * k / 5
        b.add(ellipsoid(0.0085, 0.0018, 0.0042, 10, 6).at(rz=0).at(0, -r * 1.005, 0).at(rz=math.degrees(a)).at(0, 0, -0.14 - r * (0.85 + 0.18 * (k % 2))), 'sauce', lm=0.3)
    b.add(tube([(0, 0, -0.14), (0, 0, -0.275)], 0.0009, 5), 'throw_yarn', lm=0.2)
    b.add(lathe([(0, 0.0), (0.0085, -0.004), (0.0085, -0.010), (0, -0.014)], 14).at(0, 0, -0.205), 'ceramic', (0.35, 0.55, 0.78), lm=0.3)
    b.add(grid(lambda s, t: ((s - 0.5) * 0.034, 0.006 * math.sin(t * 5), -0.275 - 0.135 * t), 1, 8, (1, 1)).facing((0, -1, 0)), 'throw_yarn', lm=0.6)
    return b


def pieces():
    return [_narrow(cherry()), _narrow(lemon()), _narrow(maple()), _narrow(pine()), pumpkins(), mochi(), chime()]
