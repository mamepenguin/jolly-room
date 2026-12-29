"""More for the place beside the low table. What is sat on has its top at 0.37, as the round knitted one, so that sitting stays the same;
the rest is only there to be looked at, and keeps within 0.62 by 0.52."""
import math
import random

from mathutils import Matrix, Vector

from kit.geo import Builder, box, boxmap, cushion, ellipsoid, fbm, grid, lathe, pad, round_profile, smooth_path, tube
from .furniture import BOOK_COLORS, _book_parts

AT = (-1.62, -1.10, 0)
TAU = 2 * math.pi


def _turn(r, a, z=0.0):
    return Vector((r * math.cos(a), r * math.sin(a), z))


def _curve(pts, n=5):
    return [(max(p.x, 0.0), p.y) for p in smooth_path([(r, z, 0) for r, z in pts], n)]


# ---- to sit on ------------------------------------------------------------------------------------

def leather():
    """Twelve gores of leather sewn round, a star of stitches on the top."""
    b = Builder('Pouf_Leather', AT, lm=1.0)
    n = 12
    prof = _curve([(0, 0.0), (0.225, 0.0), (0.300, 0.040), (0.336, 0.130), (0.332, 0.230), (0.278, 0.318), (0.170, 0.360), (0.070, 0.368), (0, 0.368)])

    def gore(v, out=0.0):
        a, r = math.atan2(v.y, v.x), math.hypot(v.x, v.y)
        k = abs(math.sin(a * n / 2)) ** 0.55                       # 0 at a seam
        high = min(1, r / 0.16)
        s = 1 - 0.052 * (1 - k) * high + out
        return v.x * s, v.y * s, v.z - 0.010 * (1 - k) * high * (1 if v.z > 0.2 else 0) + 0.004 * fbm((v.x * 7, v.y * 7, v.z * 7), 3)
    b.add(boxmap(lathe(prof, 144).warp(gore)), 'pouf_leather')
    for i in range(n):
        a = TAU * i / n
        line = [Vector(gore(_turn(r, a, z), 0.004)) + Vector((0, 0, 0.0022)) for r, z in prof if r > 0.150 and z > 0.006]
        b.add(tube(line, 0.0024, 6), 'pouf_stitch', lm=0.3)
    # the star: two rounds of points, and a button of leather
    for r0, r1, k in ((0.078, 0.128, 12), (0.046, 0.070, 12)):
        pts = [_turn(r1 if i % 2 else r0, TAU * i / (2 * k)) for i in range(2 * k)]
        top = lambda p: 0.3665 - 0.35 * max(0.0, math.hypot(p.x, p.y) - 0.09) ** 1.35 * 1.4
        b.add(tube([Vector((p.x, p.y, top(p) + 0.0035)) for p in pts], 0.0021, 6, closed=True), 'pouf_stitch', lm=0.3)
    b.add(ellipsoid(0.026, 0.026, 0.010, 24, 10).at(z=0.372), 'pouf_leather', lm=0.6)
    return b


def beans():
    """A sack of beads, slumped, with a hollow where one sits and a loop to carry it by."""
    b = Builder('Pouf_Beans', AT, yaw=20, lm=1.0)

    prof = _curve([(0, 0.0), (0.235, 0.0), (0.312, 0.026), (0.342, 0.095), (0.330, 0.190), (0.268, 0.296), (0.160, 0.366), (0.070, 0.384), (0, 0.386)], 9)

    def slump(p):
        a, r, z = math.atan2(p.y, p.x), math.hypot(p.x, p.y), p.z
        crease = 0.030 * math.sin(a * 11 + 3.0 * fbm((math.cos(a) * 2, math.sin(a) * 2, z * 5), 2)) * math.exp(-((z - 0.050) / 0.050) ** 2) * min(1, r / 0.2)
        k = 1 + 0.028 * math.sin(3 * a + 1) + crease + 0.050 * fbm((p.x * 4 + 2, p.y * 4, z * 5), 3)
        high = min(1, z / 0.25)
        dent = 0.040 * math.exp(-((p.x + 0.02) ** 2 + (p.y + 0.03) ** 2) / 0.022) * high
        rear = 0.034 * max(0, math.sin(a)) * min(1, r / 0.2) * high ** 2
        return p.x * k, p.y * k, max(0.0, z - dent + rear + 0.014 * fbm((p.x * 5, p.y * 5, 7), 3) * high)
    b.add(boxmap(lathe(prof, 144).warp(slump)), 'pouf_beans')
    for i in range(6):
        a = TAU * i / 6 + 0.3
        line = [Vector(slump(_turn(r, a, z))) for r, z in prof if z > 0.012 and r > 0.040]
        b.add(tube([p + (p - Vector((0, 0, 0.17))).normalized() * 0.0012 for p in line], 0.0030, 6), 'pouf_beans', lm=0.3)
    b.add(ellipsoid(0.042, 0.042, 0.006, 24, 8).at(*slump(Vector((0, 0, 0.386)))), 'pouf_beans', lm=0.5)
    at = Vector(slump(_turn(0.250, math.pi / 2, 0.312)))
    b.add(tube(smooth_path([at + Vector((-0.045, 0, -0.012)), at + Vector((-0.038, 0.030, 0.014)), at + Vector((0, 0.044, 0.020)), at + Vector((0.038, 0.030, 0.014)), at + Vector((0.045, 0, -0.012))], 6), 0.0110, 10, flat=0.45), 'pouf_beans', lm=0.4)
    return b


def ottoman():
    """A square stool with a buttoned velvet top on four turned feet."""
    b = Builder('Pouf_Ottoman', AT, yaw=14, lm=1.0)
    w = 0.56
    holes = [(x, y) for x in (-0.14, 0, 0.14) for y in (-0.14, 0, 0.14)]
    b.add(pad(w, w, 0.215, 0.050, 26, 0.012, [('z+', x, y, 0.052, 0.028) for x, y in holes]).at(z=0.150), 'pouf_velvet')
    for x, y in holes:
        b.add(ellipsoid(0.0125, 0.0125, 0.0070, 16, 8).at(x, y, 0.3535), 'pouf_velvet', lm=0.4)
    r, e = 0.050, w / 2 + 0.002
    rim = [Vector((sx * (e - r) + r * math.cos(q), sy * (e - r) + r * math.sin(q), 0.186)) for i, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))) for q in [math.radians(90 * i + 15 * j) for j in range(7)]]
    b.add(tube(rim, 0.0060, 8, closed=True), 'pouf_velvet', lm=0.4)
    b.add(box(w - 0.050, w - 0.050, 0.030, 0.006).at(z=0.122), 'wood_dark')
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.add(lathe(_curve([(0, 0.0), (0.013, 0.0), (0.016, 0.012), (0.018, 0.050), (0.026, 0.092), (0.021, 0.106), (0.028, 0.116), (0.028, 0.126), (0, 0.126)], 3), 24).at(sx * 0.205, sy * 0.205, 0), 'wood_dark', lm=0.7)
    return b


def straw():
    """Rope of rice straw wound into a round seat."""
    b = Builder('Pouf_Straw', AT, lm=1.0)
    m = 'pouf_straw'
    part = 10                                                      # points: a strand in one piece is one chart, too long for the place in the atlas

    def rope(path, r, turns, closed):
        """Two strands round each other along path: [(point, outward)]."""
        n = len(path)
        for k in range(2):
            pts = []
            for i, (p, out) in enumerate(path):
                a = TAU * turns * i / n + k * math.pi
                pts.append(p + out * (r * 0.50 * math.cos(a)) + Vector((0, 0, r * 0.50 * math.sin(a))))
            pts = [*pts, pts[0]] if closed else pts
            for i in range(0, len(pts) - 1, part):
                b.add(tube(pts[i:i + part + 1], r * 0.60, 10, cap=not closed and (i == 0 or i + part >= len(pts) - 1)), m, lm=0.45)
    r = 0.036
    rows = [(0.286, 0.036), (0.302, 0.101), (0.307, 0.166), (0.302, 0.231), (0.286, 0.296)]
    for i, (big, z) in enumerate(rows):
        rope([(_turn(big, TAU * j / 100 + i, z), _turn(1, TAU * j / 100 + i)) for j in range(100)], r, 16, True)
    n = 420
    a, pts = 0.0, []
    for j in range(n):
        rad = max(0.010, 0.262 * math.sqrt(1 - j / (n - 1)))
        a += 0.0385 / rad if rad > 0.03 else 0.40
        pts.append((_turn(rad, a, 0.338 + 0.006 * math.sin(rad * 9)), _turn(1, a)))
    rope(pts, r * 0.84, 66, False)
    b.add(lathe([(0, 0.004), (0.280, 0.004), (0.292, 0.080), (0.292, 0.300), (0.262, 0.330), (0, 0.330)], 48), m, (0.45, 0.42, 0.36), lm=0.3)
    return b


def mushroom():
    """A toadstool of cloth: a stuffed cap with spots sewn on, gathered below, on a thick stalk."""
    b = Builder('Pouf_Mushroom', AT, lm=1.0)
    cap = _curve([(0.322, 0.176), (0.340, 0.196), (0.338, 0.232), (0.300, 0.300), (0.220, 0.350), (0.110, 0.370), (0, 0.373)], 7)

    def soft(v):
        a = math.atan2(v.y, v.x)
        k = 1 + 0.010 * math.sin(a * 5 + 1) + 0.012 * fbm((v.x * 5, v.y * 5, v.z * 5), 2)
        return v.x * k, v.y * k, v.z + 0.004 * fbm((v.x * 6, v.y * 6, 4), 2)
    b.add(boxmap(lathe(cap, 96).warp(soft)), 'pouf_cap')
    gills = lathe(_curve([(0.120, 0.196), (0.200, 0.200), (0.290, 0.180), (0.322, 0.176)], 5), 192)
    b.add(gills.warp(lambda v: (v.x, v.y, v.z + 0.0050 * math.sin(48 * math.atan2(v.y, v.x)) * min(1, (0.330 - math.hypot(v.x, v.y)) / 0.05))).facing((0, 0, -1)), 'pouf_cream')
    b.add(boxmap(lathe(_curve([(0, 0.0), (0.190, 0.0), (0.220, 0.032), (0.212, 0.095), (0.182, 0.155), (0.166, 0.206)], 5), 64).warp(soft)), 'pouf_cream')

    def high(r):
        for (r0, z0), (r1, z1) in zip(cap[8:], cap[9:]):
            if r1 <= r <= r0:
                q = (r - r1) / max(r0 - r1, 1e-6)
                return z1 + (z0 - z1) * q, math.atan2(z1 - z0, r0 - r1)
        return cap[-1][1], 0.0
    for r, a, big in ((0.030, 40, 0.062), (0.165, 100, 0.044), (0.175, 172, 0.052), (0.160, 246, 0.040), (0.180, 318, 0.050), (0.285, 62, 0.034), (0.280, 134, 0.030), (0.288, 208, 0.036), (0.282, 282, 0.030), (0.288, 350, 0.034), (0.150, 25, 0.028)):
        z, slope = high(r)
        m = Matrix.Translation(_turn(r, math.radians(a), z)) @ Matrix.Rotation(math.radians(a), 4, 'Z') @ Matrix.Rotation(slope, 4, 'Y')
        b.add(boxmap(ellipsoid(big, big, 0.0085, 30, 12)).xf(m), 'pouf_cream', lm=0.6)
    return b


def macaron():
    """Two shells with a frilled foot, cream between them."""
    b = Builder('Pouf_Macaron', AT, yaw=8, lm=1.0)

    def shell(up):
        prof = _curve([(0, 0.0), (0.300, 0.0), (0.330, 0.012), (0.334, 0.040), (0.322, 0.088), (0.276, 0.136), (0.180, 0.158), (0.080, 0.163), (0, 0.164)], 6)

        def frill(v):
            a, r = math.atan2(v.y, v.x), math.hypot(v.x, v.y)
            foot = math.exp(-((v.z - 0.018) / 0.016) ** 2) * min(1, r / 0.2)
            k = 1 + foot * (0.016 + 0.030 * fbm((math.cos(a) * 14, math.sin(a) * 14, v.z * 60), 3)) - 0.020 * math.exp(-((v.z - 0.044) / 0.007) ** 2) * min(1, r / 0.2)
            return v.x * k, v.y * k, v.z
        c = boxmap(lathe(prof, 160).warp(frill))
        return c.at(z=0.209) if up else c.at(rx=180).at(z=0.164)
    b.add(shell(False), 'pouf_macaron')
    b.add(shell(True), 'pouf_macaron')
    b.add(lathe(_curve([(0.285, 0.160), (0.312, 0.168), (0.320, 0.186), (0.312, 0.204), (0.285, 0.212)], 5), 96).warp(lambda v: (v.x * (1 + 0.012 * fbm((v.x * 12, v.y * 12, 3), 2)), v.y * (1 + 0.012 * fbm((v.x * 12, v.y * 12, 3), 2)), v.z)), 'pouf_cream')
    return b


# ---- to look at -----------------------------------------------------------------------------------

def toys():
    """A crate of toys: a ball, blocks, a train on the floor beside it."""
    b = Builder('Pouf_Toys', AT, yaw=-12, lm=1.0)
    w, l, d, h = 'wood_oak', 0.50, 0.34, 0.235
    for z in (0.022, 0.096, 0.170):
        for s in (-1, 1):
            b.add(box(l, 0.014, 0.062, 0.004).at(0, s * (d / 2 - 0.007), z), w)
            b.add(box(0.014, d - 0.028, 0.062, 0.004).at(s * (l / 2 - 0.007), 0, z), w)
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.add(box(0.026, 0.026, h, 0.005).at(sx * (l / 2 - 0.027), sy * (d / 2 - 0.027), 0), w, lm=0.6)
        b.add(tube(smooth_path([(sx * (l / 2 + 0.002), -0.065, 0.196), (sx * (l / 2 + 0.024), -0.040, 0.176), (sx * (l / 2 + 0.028), 0.040, 0.176), (sx * (l / 2 + 0.002), 0.065, 0.196)], 5), 0.0075, 8), 'pouf_twine', lm=0.4)
    b.add(box(l - 0.03, d - 0.03, 0.012, 0.0).at(0, 0, 0.020), w, lm=0.4)
    b.add(box(l - 0.034, d - 0.034, 0.010, 0.0).at(0, 0, 0.120), 'wood_dark', lm=0.4)
    red, sun, sea, leaf, milk = (0.70, 0.13, 0.11), (0.90, 0.62, 0.12), (0.12, 0.34, 0.60), (0.22, 0.48, 0.26), (0.90, 0.87, 0.80)

    def beach(p):
        q = p - Vector((-0.125, 0.020, 0.235))
        if abs(q.z) > 0.088:
            return milk
        return (red, milk, sea, milk, sun, milk)[int((math.atan2(q.y, q.x) / TAU + 0.5) * 6 + 0.3) % 6]
    b.add(ellipsoid(0.098, 0.098, 0.098, 72, 40).at(-0.125, 0.020, 0.235), 'plastic_white', beach)
    rnd = random.Random(5)
    for x, y, z, r, c in ((0.030, 0.060, 0.170, 20, sun), (0.040, -0.075, 0.176, -15, leaf), (0.115, 0.010, 0.186, 38, sea), (0.180, 0.080, 0.172, 8, red), (0.182, -0.080, 0.170, -24, milk), (0.060, 0.000, 0.232, 50, red)):
        b.add(pad(0.066, 0.066, 0.066, 0.008, 4).at(rx=rnd.uniform(-16, 16), ry=rnd.uniform(-16, 16), rz=r).at(x, y, z), 'plastic_white', c, lm=0.7)
    # a little train on the floor in front
    def car(x, y, a, c, engine):
        m = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(math.radians(a), 4, 'Z')
        b.add(pad(0.092, 0.050, 0.020, 0.006, 4).at(0, 0, 0.018).xf(m), 'wood_oak', lm=0.6)
        if engine:
            b.add(tube([(-0.040, 0, 0.060), (0.018, 0, 0.060)], 0.0215, 20).xf(m), 'plastic_white', c, lm=0.6)
            b.add(pad(0.032, 0.048, 0.062, 0.006, 4).at(0.030, 0, 0.038).xf(m), 'plastic_white', sea, lm=0.6)
            b.add(lathe([(0, 0), (0.007, 0), (0.007, 0.018), (0.011, 0.026), (0, 0.026)], 14).at(-0.026, 0, 0.078).xf(m), 'plastic_black', lm=0.4)
        else:
            b.add(pad(0.082, 0.046, 0.030, 0.006, 4).at(0, 0, 0.038).xf(m), 'plastic_white', c, lm=0.6)
        for ex in (-0.028, 0.028):
            for s in (-1, 1):
                b.add(lathe(round_profile(0.0145, 0, 0.009, 0.002, 2), 18).at(rx=90).at(ex, s * 0.0265 + 0.0045, 0.0145).xf(m), 'plastic_white', red if engine else sun, lm=0.4)
    car(-0.115, -0.232, 6, red, True)
    car(-0.012, -0.226, -2, sun, False)
    car(0.092, -0.236, -10, leaf, False)
    return b


def books():
    """Two piles of books, a pair of glasses on the one and a small plant on the other."""
    b = Builder('Pouf_Books', AT, yaw=18, lm=1.0)
    rnd, k = random.Random(11), 0
    tops = []
    for x, y, n, big in ((-0.150, 0.020, 8, 1.0), (0.150, -0.030, 5, 1.06)):
        z = 0.0
        for i in range(n):
            t = rnd.uniform(0.026, 0.046)
            w, d = big * rnd.uniform(0.235, 0.275), big * rnd.uniform(0.175, 0.205)
            m = Matrix.Translation((x + rnd.uniform(-0.012, 0.012), y + rnd.uniform(-0.010, 0.010), z)) @ Matrix.Rotation(rnd.uniform(-0.20, 0.20) + (math.pi if i % 3 == 1 else 0), 4, 'Z')
            for c, mat, col, f, lm in _book_parts(w, d, t, k % 16, BOOK_COLORS[(k * 5 + 1) % len(BOOK_COLORS)]):
                b.items.append((c.xf(m), mat, col, f, lm))
            z += t + 0.0006
            k += 1
        tops.append((x, y, z))
    x, y, z = tops[0]
    m = Matrix.Translation((x + 0.010, y - 0.010, z + 0.004)) @ Matrix.Rotation(math.radians(-24), 4, 'Z')
    for s in (-1, 1):
        b.add(tube([(s * 0.034 + 0.027 * math.cos(a), 0, 0.024 + 0.022 * math.sin(a)) for a in [TAU * i / 28 for i in range(28)]], 0.0028, 7, closed=True).xf(m), 'plastic_black', lm=0.3)
        b.add(tube(smooth_path([(s * 0.061, 0, 0.030), (s * 0.063, 0.050, 0.028), (s * 0.060, 0.092, 0.018), (s * 0.058, 0.108, 0.002)], 4), 0.0022, 6).xf(m), 'plastic_black', lm=0.3)
    b.add(tube(smooth_path([(-0.008, 0, 0.030), (0, -0.002, 0.034), (0.008, 0, 0.030)], 4), 0.0024, 6).xf(m), 'plastic_black', lm=0.3)
    x, y, z = tops[1]
    x += 0.020
    b.add(lathe([(0, 0), (0.042, 0), (0.047, 0.006), (0.058, 0.078), (0.060, 0.084), (0.055, 0.086), (0.050, 0.074), (0, 0.072)], 40).at(x, y, z), 'ceramic', (0.93, 0.91, 0.86))
    b.add(lathe([(0, 0), (0.050, 0)], 24).flipped().facing((0, 0, 1)).at(x, y, z + 0.073), 'soil', lm=0.4)
    for i in range(17):                                            # a round succulent: thick leaves in a spiral
        a, up = i * 2.39996, i / 16
        r = 0.046 * (1 - up) + 0.006
        c = ellipsoid(0.0145 - 0.004 * up, 0.0090, 0.030 - 0.008 * up, 12, 10).at(z=0.022).at(ry=62 - 52 * up)
        b.add(c.at(r * 0.55, 0, 0).at(rz=math.degrees(a)).at(x, y, z + 0.078 + 0.022 * up), 'leaf', (0.80, 1.05, 0.92), lm=0.5)
    return b


def tea():
    """A low lacquered table for one: a side-handled pot, two cups, three dumplings on a stick."""
    b = Builder('Pouf_Tea', AT, yaw=10, lm=1.0)
    lac, l, d, h = 'tea_lacquer', 0.56, 0.38, 0.170
    b.add(pad(l, d, 0.020, 0.008, 6).at(z=h - 0.020), lac)
    for s in (-1, 1):
        b.add(box(l, 0.012, 0.016, 0.004).at(0, s * (d / 2 - 0.006), h - 0.003), lac, lm=0.4)
        b.add(box(0.012, d - 0.02, 0.016, 0.004).at(s * (l / 2 - 0.006), 0, h - 0.003), lac, lm=0.4)
        b.add(pad(0.020, d - 0.10, 0.152, 0.006, 5).at(s * (l / 2 - 0.070), 0, 0), lac)
    b.add(box(l - 0.16, 0.014, 0.034, 0.004).at(0, 0, 0.100), lac, lm=0.5)
    glaze, dark = (0.30, 0.40, 0.36), (0.16, 0.13, 0.11)
    # the pot
    p = Matrix.Translation((-0.120, 0.030, h))
    b.add(lathe(_curve([(0, 0.0), (0.044, 0.0), (0.066, 0.018), (0.075, 0.050), (0.066, 0.082), (0.044, 0.096), (0.036, 0.098)], 5), 48).xf(p), 'ceramic', glaze)
    b.add(lathe(_curve([(0.042, 0.097), (0.038, 0.103), (0.020, 0.110), (0.008, 0.112), (0.008, 0.118), (0.013, 0.126), (0.009, 0.133), (0, 0.135)], 4), 32).xf(p), 'ceramic', glaze, lm=0.6)
    b.add(tube(smooth_path([(-0.062, 0.0, 0.052), (-0.088, 0.0, 0.066), (-0.102, 0.0, 0.092)], 5), [0.016] * 4 + [0.013] * 4 + [0.011, 0.0105, 0.010], 14).xf(p), 'ceramic', glaze, lm=0.5)
    b.add(tube([(0, -0.066, 0.058), (0, -0.108, 0.072), (0, -0.142, 0.084)], [0.0110, 0.0125, 0.0150], 16).xf(p), 'ceramic', glaze, lm=0.5)
    for x, y in ((0.030, -0.075), (0.052, 0.082)):
        q = Matrix.Translation((x, y, h))
        b.add(lathe(_curve([(0, 0.0), (0.022, 0.0), (0.027, 0.006), (0.034, 0.030), (0.036, 0.060), (0.034, 0.061), (0.031, 0.034), (0.022, 0.012), (0, 0.010)], 4), 36).xf(q), 'ceramic', (0.92, 0.89, 0.80), lm=0.7)
        b.add(lathe([(0, 0), (0.0325, 0)], 28).facing((0, 0, 1)).xf(q).at(z=0.046), 'tea_green', lm=0.4)
    # a plate with dumplings: rose, white, green
    q = Matrix.Translation((0.178, -0.010, h))
    b.add(pad(0.120, 0.200, 0.012, 0.005, 5, 0, (), 0.004).xf(q), 'ceramic', dark)
    for i, c in enumerate(((0.92, 0.62, 0.64), (0.95, 0.92, 0.84), (0.58, 0.70, 0.40))):
        for x, dx in ((-0.026, 0.0), (0.026, 0.010)):
            b.add(ellipsoid(0.0205, 0.0200, 0.0185, 20, 14).at(x, -0.030 + 0.040 * i + dx, 0.0285).xf(q), 'ceramic', c, lm=0.6)
    for x, dx in ((-0.026, 0.0), (0.026, 0.010)):
        b.add(tube([(x, -0.098 + dx, 0.024), (x, 0.074 + dx, 0.030)], 0.0024, 6).xf(q), 'pencil_wood', lm=0.3)
    return b


def cat():
    """A stuffed cat asleep in a round bed."""
    b = Builder('Pouf_Cat', AT, yaw=-30, lm=1.0)
    bed, f, soft = 'cat_bed', 'plush_cat', 'plush_light'
    n = 72
    ring = [_turn(0.232 * (1 + 0.010 * math.sin(5 * a)), a, 0.082 - (0.022 if abs(a - 4.71) < 0.55 else 0) * math.cos((a - 4.71) / 0.55 * math.pi / 2)) for a in [TAU * i / n for i in range(n)]]
    b.add(boxmap(tube(ring, [0.080 * (1 + 0.05 * math.sin(i * TAU / 9)) for i in range(n)], 24, closed=True)), bed)
    b.add(boxmap(ellipsoid(0.215, 0.215, 0.052, 48, 16).at(z=0.052)), 'pouf_cream')
    put = lambda c, m, **k: b.add(boxmap(c), m, **k)

    def lump(c, seed, much=0.03):
        return c.warp(lambda p: tuple(p * 1.0 + Vector((p.x, p.y, 0)) * much * fbm((p.x * 9 + seed, p.y * 9, p.z * 9), 2)))
    # the body goes round in a curl, broad at the haunch
    curl = [_turn(0.098, a) for a in [math.radians(250 - 15 * i) for i in range(19)]]
    rad = [0.030, 0.052, 0.064, 0.071, 0.076, 0.080, 0.083, 0.086, 0.089, 0.092, 0.094, 0.095, 0.093, 0.088, 0.080, 0.067, 0.050, 0.028, 0.006]
    put(lump(tube([p + Vector((0, 0, 0.100 + r * 0.55)) for p, r in zip(curl, rad)], rad, 26), 1), f)
    head = Matrix.Translation((-0.040, -0.168, 0.186)) @ Matrix.Rotation(math.radians(-16), 4, 'Z') @ Matrix.Rotation(math.radians(8), 4, 'Y')
    put(lump(ellipsoid(0.076, 0.068, 0.062, 36, 26), 2).xf(head), f)
    for s in (-1, 1):
        ear = lathe(_curve([(0.030, 0), (0.024, 0.018), (0.010, 0.040), (0, 0.046)], 4), 20).xf(Matrix.Diagonal((1, 0.42, 1, 1)))
        put(ear.at(rx=14, ry=s * 20).at(s * 0.046, 0.008, 0.046).xf(head), f)
        put(ellipsoid(0.016, 0.006, 0.022, 14, 10).at(rx=14, ry=s * 20).at(s * 0.050, -0.006, 0.062).xf(head), 'pouf_macaron', lm=0.4)
        b.add(tube(smooth_path([(s * 0.020, -0.0650, 0.008), (s * 0.031, -0.0660, 0.001), (s * 0.043, -0.0590, 0.008)], 5), 0.0026, 6).xf(head), 'wood_dark', lm=0.3)
        put(ellipsoid(0.018, 0.014, 0.012, 16, 12).at(s * 0.012, -0.062, -0.016).xf(head), soft, lm=0.6)
        for q in (-1, 1):
            b.add(tube([(s * 0.026, -0.068, -0.014 + 0.003 * q), (s * 0.066, -0.072, -0.012 + 0.010 * q)], 0.0009, 4).xf(head), 'pillow', lm=0.2)
    b.add(ellipsoid(0.0075, 0.0050, 0.0055, 12, 8).at(0, -0.0735, -0.006).xf(head), 'pouf_macaron', lm=0.3)
    put(ellipsoid(0.040, 0.026, 0.020, 20, 14).at(rz=20).at(0.056, -0.186, 0.140), soft)
    tail = smooth_path([(0.020, 0.150, 0.140), (0.105, 0.120, 0.150), (0.150, 0.030, 0.140), (0.130, -0.062, 0.126), (0.078, -0.118, 0.122)], 6)
    put(tube(tail, [0.026 - 0.006 * i / (len(tail) - 1) for i in range(len(tail))], 14), f)
    put(ellipsoid(0.021, 0.021, 0.021, 14, 10).at(0.078, -0.118, 0.122), f, lm=0.5)
    return b


ALL = dict(leather=leather, beans=beans, ottoman=ottoman, straw=straw, mushroom=mushroom, macaron=macaron, toys=toys, books=books, tea=tea, cat=cat)
