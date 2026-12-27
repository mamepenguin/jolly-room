"""Pieces for the hobby place, at the open corner of the floor. Each stands within 0.95 by 0.50 with its working side towards +y, where
the character comes to it, and is finished all round: the room is mostly seen from behind it."""
import math

from mathutils import Matrix, Vector

from kit.geo import Builder, box, boxmap, cushion, ellipsoid, extrude, fbm, grid, lathe, pad, round_profile, smooth_path, tube

AT = (-1.72, -2.34, 0)


def _ring(r, z=0.0, n=48):
    return [(r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n), z) for i in range(n)]


def _disc(r, z0, z1, b=0.004, seg=32):
    return lathe([*round_profile(r, z0, z1, b, 3), (0, z1)], seg)


def _mid(c):
    """Moved along y so that its middle lies at 0."""
    y = [v.y for v in c.v]
    return c.at(0, -(min(y) + max(y)) / 2, 0)


def globe():
    b = Builder('Hobby_Globe', AT, lm=1.0)
    w, h = 'wood_table', 0.70
    b.add(lathe([(0, 0.055), (0.045, 0.055), (0.052, 0.075), (0.030, 0.10), (0.024, 0.16), (0.036, 0.22), (0.040, 0.25), (0.022, 0.29), (0.020, 0.36), (0.034, 0.39), (0.034, 0.41), (0, 0.42)], 32), w)
    for i in range(3):
        a = math.radians(30 + 120 * i)
        c, s = math.cos(a), math.sin(a)
        b.add(tube(smooth_path([(c * r, s * r, z) for r, z in ((0.02, 0.115), (0.10, 0.105), (0.17, 0.045), (0.215, 0.020))], 6), [0.019] * 13 + [0.016, 0.014, 0.014, 0.017, 0.020, 0.020], 14), w)
    for i in range(4):
        a = math.radians(90 * i + 45)
        b.add(tube(smooth_path([(math.cos(a) * r, math.sin(a) * r, z) for r, z in ((0.018, 0.40), (0.15, 0.43), (0.255, 0.54), (0.268, h - 0.012))], 6), 0.011, 12), w)
    b.add(lathe([(0.238, h - 0.012), (0.292, h - 0.012), (0.297, h - 0.006), (0.297, h + 0.006), (0.292, h + 0.012), (0.238, h + 0.012), (0.238, h - 0.012)], 72), w)

    def ground(v):
        p = Vector((v.x, v.y, v.z)).normalized()
        k = fbm(p * 1.55 + Vector((4.1, 1.7, 8.3)), 5)
        if abs(p.z) > 0.93:
            return 0.80, 0.84, 0.86
        if k > 0.06:
            g = min(1, (k - 0.06) * 3)
            return 0.22 + 0.34 * g, 0.36 + 0.06 * g, 0.13 + 0.09 * g
        return (0.10, 0.30, 0.42) if k > 0.0 else (0.045, 0.17, 0.31)
    ball = ellipsoid(0.218, 0.218, 0.218, 144, 96)
    tilt = Matrix.Translation((0, 0, h)) @ Matrix.Rotation(math.radians(23), 4, 'Y')
    b.add(ball.xf(tilt), 'plastic_white', lambda v: ground(tilt.inverted() @ v))
    b.add(tube([(0.229 * math.cos(math.radians(a)), 0, 0.229 * math.sin(math.radians(a))) for a in range(0, 360, 5)], 0.0065, 10, closed=True).xf(tilt), 'brass')
    for s in (-1, 1):
        b.add(lathe([(0, 0), (0.012, 0), (0.012, 0.012), (0.006, 0.026), (0, 0.030)], 16).at(rx=0 if s > 0 else 180).at(z=s * 0.222).xf(tilt), 'brass')
    return b


def easel():
    """A painting on the side of the painter, a chalkboard on the other."""
    b = Builder('Hobby_Easel', AT, yaw=-14, lm=1.0)
    w = 'wood_oak'
    top = 1.10
    for s in (-1, 1):
        for x in (-1, 1):
            b.add(tube([(x * 0.325, s * 0.235, 0.0), (x * 0.309, s * 0.020, top)], [0.017, 0.015], 12), w)
        b.add(box(0.630, 0.022, 0.034, 0.005).at(0, s * 0.195, 0.190), w)
    b.add(tube([(-0.325, 0, top - 0.012), (0.325, 0, top - 0.012)], 0.019, 16), w)
    for x in (-1, 1):
        b.add(ellipsoid(0.026, 0.026, 0.026, 18, 12).at(x * 0.335, 0, top - 0.012), 'velvet_mustard')
    lean = lambda s: Matrix.Translation((0, s * 0.139, 0.415)) @ Matrix.Rotation(math.radians(s * 11.1), 4, 'X')
    # the chalkboard
    m = lean(-1)
    b.add(box(0.560, 0.016, 0.520, 0.004).at(0, -0.012, 0.02).xf(m), 'plastic_white', (0.045, 0.085, 0.070))
    for x in (-1, 1):
        b.add(box(0.034, 0.028, 0.580, 0.005).at(x * 0.277, -0.014, -0.010).xf(m), w)
    for z in (-0.010, 0.535):
        b.add(box(0.588, 0.028, 0.035, 0.005).at(0, -0.014, z).xf(m), w)
    chalk = lambda pts, c, closed=False: b.add(tube([(x, -0.0215, z) for x, z in pts], 0.0042, 6, closed=closed, flat=1).xf(m), 'plastic_white', c, lm=0.4)
    white, rose, sun = (0.80, 0.79, 0.74), (0.75, 0.32, 0.30), (0.82, 0.62, 0.20)
    chalk([(-0.16, 0.12), (-0.16, 0.26), (-0.075, 0.345), (0.01, 0.26), (0.01, 0.12), (-0.16, 0.12)], white)
    chalk([(-0.185, 0.24), (-0.075, 0.352), (0.035, 0.24)], rose)
    chalk([(-0.10, 0.12), (-0.10, 0.195), (-0.05, 0.195), (-0.05, 0.12)], white)
    chalk([(0.155 + 0.042 * math.cos(a * 0.4488), 0.415 + 0.042 * math.sin(a * 0.4488)) for a in range(14)], sun, True)
    for i in range(8):
        a = i * math.pi / 4
        chalk([(0.155 + r * math.cos(a), 0.415 + r * math.sin(a)) for r in (0.058, 0.080)], sun)
    for x, c in ((0.085, rose), (0.135, sun), (0.185, rose)):
        chalk([(x, 0.115), (x, 0.17)], (0.38, 0.62, 0.36))
        chalk([(x + 0.016 * math.cos(a * 0.7854), 0.186 + 0.016 * math.sin(a * 0.7854)) for a in range(8)], c, True)
    chalk([(-0.23, 0.112), (0.23, 0.112)], (0.38, 0.62, 0.36))
    # the canvas on its ledge
    m = lean(1)
    b.add(box(0.500, 0.026, 0.440, 0.004).at(0, 0.030, 0.045).xf(m), 'linen_sage')

    def scene(v):
        q = m.inverted() @ v
        x, z = q.x / 0.24, (q.z - 0.265) / 0.21
        n = fbm((x * 3, z * 3, 1), 3) * 0.10
        if (x - 0.35) ** 2 + (z - 0.45) ** 2 < 0.035:
            return 0.85, 0.50, 0.20
        if z > 0.05 + 0.22 * math.sin(x * 2.3 + 1) + n:
            return 0.72 + n, 0.62 + n - 0.12 * z, 0.55 + 0.12 * z
        if z > -0.38 + 0.16 * math.sin(x * 3.1) + n:
            return 0.24 + n, 0.42 + n, 0.33 + n
        return 0.48 + n * 2, 0.52 + n, 0.20
    b.add(grid(lambda s, t: ((s - 0.5) * 0.488, 0.0445, 0.052 + t * 0.426), 72, 60).facing((0, 1, 0)).xf(m), 'ceramic', scene)
    b.add(box(0.600, 0.075, 0.022, 0.005).at(0, 0.052, 0.018).xf(m), w)
    for i, c in enumerate(((0.62, 0.10, 0.09), (0.80, 0.55, 0.10), (0.10, 0.27, 0.52), (0.18, 0.42, 0.20))):
        x = -0.215 + 0.075 * i
        b.add(_disc(0.024, 0, 0.040, 0.004, 20).at(x, 0.055, 0.041).xf(m), 'plastic_white', (0.80, 0.78, 0.72), lm=0.6)
        b.add(_disc(0.020, 0, 0.004, 0.001, 20).at(x, 0.055, 0.0795).xf(m), 'plastic_white', c, lm=0.6)
    b.add(_disc(0.030, 0, 0.075, 0.004, 24).at(0.17, 0.055, 0.041).xf(m), 'tin')
    for i, (dx, dy) in enumerate(((-0.018, 0.012), (0.012, 0.020), (0.024, -0.006), (-0.004, -0.014))):
        p, q = Vector((0.17 + dx * 0.4, 0.055 + dy * 0.4, 0.10)), Vector((0.17 + dx * 1.6, 0.055 + dy * 1.6, 0.225 + 0.012 * i))
        b.add(tube([p, q], 0.0042, 8).xf(m), 'pencil', lm=0.5)
        d = (q - p).normalized()
        b.add(tube([q, q + d * 0.012, q + d * 0.024, q + d * 0.040], [0.0055, 0.0075, 0.0065, 0.001], 10).xf(m), 'plastic_white', ((0.62, 0.10, 0.09), (0.10, 0.27, 0.52), (0.80, 0.55, 0.10), (0.25, 0.15, 0.08))[i], lm=0.5)
    return b


def sewing():
    """An old machine on a treadle table, with a cloth under the needle."""
    b = Builder('Hobby_Sewing', AT, lm=1.0)
    k, w, H = 'iron_black', 'wood_table', 0.640
    b.add(box(0.90, 0.44, 0.030, 0.009, 3).at(0, 0, H - 0.030), w, lm=1.3)
    b.add(box(0.72, 0.36, 0.055, 0.005).at(0, 0, H - 0.085), w)
    for s in (-1, 1):
        b.add(box(0.150, 0.30, 0.125, 0.006).at(s * 0.345, 0, H - 0.155), w)
        b.add(box(0.128, 0.012, 0.100, 0.004).at(s * 0.345, 0.153, H - 0.143), w)
        b.add(ellipsoid(0.010, 0.010, 0.010, 14, 10).at(s * 0.345, 0.168, H - 0.092), 'brass')
        x = s * 0.30
        for y in (-1, 1):
            b.add(tube(smooth_path([(x, y * 0.135, H - 0.155), (x, y * 0.150, 0.36), (x, y * 0.095, 0.24), (x, y * 0.150, 0.10), (x, y * 0.205, 0.012)], 6), [0.012] * 20 + [0.014, 0.016, 0.018, 0.018, 0.016], 12), k)
            b.add(tube([(x + 0.0, y * (0.058 + 0.036 * math.cos(a)), 0.36 + 0.036 * math.sin(a)) for a in [i * math.pi / 8 for i in range(16)]], 0.007, 8, closed=True), k)
        b.add(tube([(x, -0.115, 0.24), (x, 0.115, 0.24)], 0.009, 10), k)
        b.add(tube([(x, -0.160, 0.085), (x, 0.160, 0.085)], 0.009, 10), k)
    b.add(tube([(-0.30, -0.095, 0.24), (0.30, -0.095, 0.24)], 0.009, 10), k)
    b.add(tube([(-0.30, 0, 0.085), (0.30, 0, 0.085)], 0.010, 10), k)
    b.add(box(0.27, 0.21, 0.012, 0.004).at(rx=-9).at(-0.02, 0.01, 0.090), k)
    for i in range(7):
        b.add(box(0.010, 0.19, 0.006, 0.002).at(-0.115 + i * 0.032, 0, 0.012).at(rx=-9).at(-0.02, 0.01, 0.090), k, lm=0.5)
    # the wheel under the table and its belt
    b.add(tube([(0.245, 0.125 * math.cos(a), 0.265 + 0.125 * math.sin(a)) for a in [i * math.pi / 20 for i in range(40)]], 0.011, 10, closed=True), k)
    for i in range(6):
        a = i * math.pi / 3
        b.add(tube([(0.245, 0, 0.265), (0.245, 0.120 * math.cos(a), 0.265 + 0.120 * math.sin(a))], 0.006, 8), k)
    # the machine: bed, pillar, arm, head
    z = H
    m = lambda c: c.at(0, -0.045, z)
    b.add(m(box(0.400, 0.170, 0.034, 0.010, 3).at(0.01, 0, 0)), 'wood_dark')
    b.add(m(box(0.370, 0.140, 0.020, 0.008, 3).at(0.01, 0, 0.034)), k)
    arm = smooth_path([(0.150, 0, 0.050), (0.148, 0, 0.120), (0.130, 0, 0.190), (0.075, 0, 0.222), (-0.020, 0, 0.222), (-0.115, 0, 0.220), (-0.150, 0, 0.205)], 7)
    n = len(arm)
    b.add(m(tube(arm, [0.044 - 0.012 * min(1, i / (n * 0.45)) + 0.004 * max(0, i / n - 0.7) for i in range(n)], 24)), k)
    b.add(m(lathe([(0, 0), (0.020, 0), (0.027, 0.010), (0.029, 0.12), (0.022, 0.138), (0, 0.142)], 24).at(-0.140, 0, 0.110)), k)
    b.add(m(tube([(-0.140, 0, 0.115), (-0.140, 0, 0.062)], 0.0045, 10)), 'steel')
    b.add(m(box(0.022, 0.030, 0.005, 0.002).at(-0.140, 0, 0.0575)), 'steel')
    b.add(m(tube([(0.172, 0, 0.170), (0.215, 0, 0.170)], 0.014, 14)), 'steel')
    b.add(m(tube([(0.212, 0.060 * math.cos(a), 0.170 + 0.060 * math.sin(a)) for a in [i * math.pi / 18 for i in range(36)]], 0.010, 12, closed=True)), 'brass')
    for i in range(5):
        a = i * 2 * math.pi / 5
        b.add(m(tube([(0.212, 0, 0.170), (0.212, 0.055 * math.cos(a), 0.170 + 0.055 * math.sin(a))], 0.006, 8)), 'brass')
    for s in (-1, 1):
        b.add(m(tube([(x, s * 0.0335, 0.222 + 0.008 * math.sin((x + 0.09) * 60)) for x in [-0.09 + 0.008 * i for i in range(22)]], 0.0022, 6)), 'brass', lm=0.5)
    b.add(m(tube([(0.030, 0, 0.250), (0.030, 0, 0.305)], 0.003, 8)), 'steel')
    b.add(m(lathe([(0.004, 0), (0.017, 0), (0.017, 0.005), (0.013, 0.008), (0.013, 0.036), (0.017, 0.039), (0.017, 0.044), (0.004, 0.044)], 20).at(0.030, 0, 0.255)), 'throw_yarn')

    def cloth_at(s, t):
        x, y = -0.31 + 0.255 * s, 0.13 - 0.52 * t
        fall = max(0, -0.205 - y)
        step = lambda lo, hi, q: (lambda k: k * k * (3 - 2 * k))(max(0, min(1, (q - lo) / (hi - lo))))
        if y < -0.205:
            y, h = -0.236 - 0.010 * math.sin(s * 9) * min(1, fall / 0.05), z + 0.006 - fall
        else:
            h = z + 0.006 + 0.054 * step(-0.250, -0.205, x) * step(-0.185, -0.140, y) * (1 - step(0.048, 0.090, y)) + 0.003 * math.sin(x * 60 + y * 20)
            y -= 0.031 * step(-0.17, -0.205, y)
        return x, y, h
    b.add(grid(cloth_at, 40, 64).facing((0, 0, 1)), 'duvet_light')
    for x, y, mat, h in ((0.300, 0.110, 'velvet_mustard', 0.046), (0.345, 0.085, 'velvet_teal', 0.046), (0.330, 0.140, 'felt_red', 0.040)):
        b.add(lathe([(0, 0), (0.019, 0), (0.019, 0.005), (0.015, 0.008), (0.015, h - 0.008), (0.019, h - 0.005), (0.019, h), (0, h)], 20).at(x, y, z), mat, lm=0.6)
    b.add(ellipsoid(0.034, 0.034, 0.024, 24, 14).at(-0.375, 0.120, z + 0.022), 'felt_red')
    for i in range(5):
        a = i * 1.3
        p = Vector((-0.375 + 0.016 * math.cos(a), 0.120 + 0.016 * math.sin(a), z + 0.040))
        b.add(tube([p, p + Vector((0.006 * math.cos(a), 0.006 * math.sin(a), 0.020))], 0.001, 5), 'steel', lm=0.3)
        b.add(ellipsoid(0.004, 0.004, 0.004, 8, 6).at(*(p + Vector((0.006 * math.cos(a), 0.006 * math.sin(a), 0.022)))), 'pencil', lm=0.3)
    return b


def workbench():
    """A joiner's bench with a birdhouse half done."""
    b = Builder('Hobby_Workbench', AT, lm=1.0)
    w, d, H = 'wood_oak', 'wood_dark', 0.640
    b.add(box(0.92, 0.46, 0.055, 0.007, 3).at(0, 0, H - 0.055), w, lm=1.3)
    for x in (-1, 1):
        for y in (-1, 1):
            b.add(box(0.062, 0.062, H - 0.055, 0.006).at(x * 0.375, y * 0.170, 0), w)
        b.add(box(0.040, 0.30, 0.060, 0.005).at(x * 0.375, 0, 0.110), w)
    for y in (-1, 1):
        b.add(box(0.70, 0.026, 0.070, 0.005).at(0, y * 0.170, H - 0.130), w)
        b.add(box(0.70, 0.026, 0.050, 0.005).at(0, y * 0.170, 0.115), w)
    for i in range(5):
        b.add(box(0.735, 0.058, 0.014, 0.003).at(0, -0.128 + i * 0.064, 0.165), w)
    # below: planks, a tool box
    for i, (l, c, dy) in enumerate(((0.50, 'wood_table', 0.0), (0.46, 'wood_oak', 0.01), (0.52, 'wood_table', -0.008), (0.44, 'wood_oak', 0.004))):
        b.add(box(l, 0.085, 0.018, 0.003).at(rz=1.5 - i).at(-0.075, 0.070 + dy, 0.180 + 0.019 * i), c, lm=0.7)
    b.add(box(0.27, 0.13, 0.11, 0.006, 3).at(0.185, -0.075, 0.180), 'lacquer_blue')
    b.add(box(0.276, 0.136, 0.030, 0.006, 3).at(0.185, -0.075, 0.272), 'lacquer_blue')
    b.add(tube(smooth_path([(0.115, -0.075, 0.300), (0.120, -0.075, 0.326), (0.185, -0.075, 0.330), (0.250, -0.075, 0.326), (0.255, -0.075, 0.300)], 5), 0.006, 10), 'steel')
    # the vise at the end
    b.add(box(0.036, 0.21, 0.105, 0.006, 3).at(-0.515, 0.0, H - 0.110), d)
    b.add(box(0.026, 0.21, 0.100, 0.005, 3).at(-0.468, 0.0, H - 0.108), d)
    b.add(tube([(-0.46, 0, H - 0.075), (-0.565, 0, H - 0.075)], 0.013, 14), 'steel')
    b.add(tube([(-0.562, -0.075, H - 0.075 - 0.02), (-0.562, 0.075, H - 0.075 + 0.02)], 0.0065, 10), 'steel')
    for s in (-1, 1):
        b.add(ellipsoid(0.010, 0.010, 0.010, 12, 8).at(-0.562, s * 0.076, H - 0.075 + s * 0.02), 'steel')
    # the birdhouse
    m = Matrix.Translation((0.215, -0.030, H)) @ Matrix.Rotation(math.radians(-24), 4, 'Z')
    gable = [(-0.075, 0), (0.075, 0), (0.075, 0.125), (0, 0.200), (-0.075, 0.125)]
    b.add(_mid(extrude(gable, 0.130, 0.002)).xf(m), 'wood_oak')
    b.add(tube([(0, -0.0935, 0.2125), (0, 0.0935, 0.2125)], 0.0095, 12).xf(m), 'chair_blue')
    for s in (-1, 1):
        r = math.radians(45)
        b.add(box(0.135, 0.185, 0.013, 0.003).at(ry=s * 45).at(s * 0.0480, 0, 0.1585).xf(m), 'chair_blue')
    for s in (-1, 1):
        b.add(lathe([(0, 0), (0.0235, 0), (0.0235, 0.002), (0, 0.002)], 24).at(rx=90).at(0, s * 0.0665 + 0.001, 0.110).xf(m), 'plastic_dark', lm=0.6)
        b.add(tube([(0, s * 0.064, 0.062), (0, s * 0.095, 0.062)], 0.0055, 10).xf(m), 'wood_dark', lm=0.6)
    # tools on the top: a plane, a hammer, shavings, a pot of brushes
    m = Matrix.Translation((-0.205, 0.075, H)) @ Matrix.Rotation(math.radians(14), 4, 'Z')
    b.add(pad(0.215, 0.058, 0.040, 0.010, 5).xf(m), d)
    b.add(lathe([(0, 0), (0.012, 0), (0.010, 0.012), (0.017, 0.030), (0.012, 0.042), (0, 0.045)], 20).at(-0.075, 0, 0.038).xf(m), 'wood_table')
    b.add(tube(smooth_path([(0.070, 0, 0.036), (0.078, 0, 0.065), (0.092, 0, 0.088), (0.080, 0, 0.100)], 5), 0.011, 12).xf(m), 'wood_table')
    b.add(box(0.006, 0.046, 0.080, 0.001).at(ry=35).at(0.0, 0, 0.034).xf(m), 'steel')
    m = Matrix.Translation((-0.110, -0.130, H + 0.013)) @ Matrix.Rotation(math.radians(-18), 4, 'Z')
    b.add(tube([(-0.150, 0, 0), (-0.06, 0, 0), (0.105, 0, 0)], [0.012, 0.010, 0.009], 14).xf(m), 'wood_table')
    b.add(tube([(0.105, -0.045, 0.002), (0.105, -0.020, 0.002), (0.105, -0.015, 0.002), (0.105, 0.020, 0.002), (0.105, 0.048, 0.002)], [0.016, 0.016, 0.012, 0.012, 0.005], 16).xf(m), 'steel')
    for i in range(6):
        x, y, r, a0 = -0.33 + 0.035 * (i % 3) + 0.010 * i, 0.150 - 0.030 * (i // 3) - 0.012 * i, 0.011 + 0.002 * (i % 3), i * 1.7
        b.add(tube([(x + 0.010 * t, y + r * math.cos(a0 + t * 0.7), H + r + 0.003 + r * math.sin(a0 + t * 0.7)) for t in range(9)], 0.0055, 6, flat=0.2), 'linen_curtain', lm=0.4)
    # a saw on a peg at the end
    b.add(extrude([(-0.17, 0.030), (0.12, 0.0), (0.12, 0.085), (-0.17, 0.062)], 0.003, 0.0).at(0.02, -0.194, H - 0.150), 'steel')
    b.add(extrude([(0.115, -0.010), (0.185, 0.0), (0.200, 0.045), (0.185, 0.095), (0.115, 0.092)], 0.018, 0.005).at(0.02, -0.203, H - 0.150), 'wood_table')
    b.add(tube([(0.175, -0.180, H - 0.092), (0.175, -0.222, H - 0.088)], 0.007, 10), 'wood_dark')
    return b


def record():
    """A gramophone with a brass horn on a cabinet of records."""
    b = Builder('Hobby_Record', AT, lm=1.0)
    w, H, W, D = 'wood_table', 0.520, 0.74, 0.40
    for s in (-1, 1):
        for y in (-1, 1):
            b.add(tube([(s * (W / 2 - 0.055), y * (D / 2 - 0.055), 0.115), (s * (W / 2 - 0.030), y * (D / 2 - 0.030), 0)], [0.019, 0.012], 14), 'wood_dark')
        b.add(box(0.022, D, H - 0.115, 0.004).at(s * (W / 2 - 0.011), 0, 0.110), w)
    for z in (0.110, H - 0.024):
        b.add(box(W + (0.012 if z > 0.2 else 0), D + (0.012 if z > 0.2 else 0), 0.024, 0.006, 3).at(0, 0, z), w)
    b.add(box(0.020, D - 0.01, H - 0.155, 0.003).at(-0.02, 0, 0.133), w)
    b.add(box(W - 0.05, 0.010, H - 0.155, 0.0).at(0, 0.0, 0.133), 'wood_dark')
    # sleeves, seen from either side
    cols = ((0.55, 0.14, 0.11), (0.12, 0.26, 0.38), (0.78, 0.62, 0.32), (0.16, 0.34, 0.24), (0.70, 0.68, 0.62), (0.42, 0.20, 0.32), (0.75, 0.38, 0.16), (0.10, 0.12, 0.16))
    for side in (-1, 1):
        for x0, x1 in ((-0.340, -0.036), (-0.004, 0.340)):
            x, i = x0 + 0.004, 0
            while x < x1 - (0.075 if x0 < -0.1 else 0.03):
                t = 0.0085 + 0.0045 * ((i * 7 + side) % 3)
                h = 0.315 - 0.010 * ((i * 5) % 3)
                lean = 9 if x > x1 - 0.105 and x0 < -0.1 else 0
                b.add(box(t, 0.172, h, 0.001).at(ry=lean).at(x + t / 2, side * (0.098 - 0.004 * (i % 2)), 0.135), 'paper', cols[(i * 3 + (side + 1) + (0 if x0 < -0.1 else 5)) % 8], lm=0.45)
                x += t + 0.0012; i += 1
    # the gramophone
    b.add(box(0.330, 0.330, 0.018, 0.006, 3).at(0.075, 0, H), 'wood_dark')
    b.add(box(0.300, 0.300, 0.085, 0.006, 3).at(0.075, 0, H + 0.018), 'wood_dark')
    b.add(box(0.325, 0.325, 0.014, 0.005, 3).at(0.075, 0, H + 0.103), 'wood_dark')
    z = H + 0.117
    b.add(_disc(0.142, 0.004, 0.014, 0.003, 56).at(0.075, 0, z), 'steel')

    b.add(lathe([(0, 0.0165), (0.046, 0.0165), *[(0.048 + 0.0028 * i, 0.0168 + (0.0009 if i % 2 else 0)) for i in range(33)], (0.1395, 0.0145), (0, 0.0145)][::-1], 64).outward().at(0.075, 0, z), 'plastic_black')
    b.add(_disc(0.046, 0.0160, 0.0178, 0.0005, 32).at(0.075, 0, z), 'felt_red')
    b.add(ellipsoid(0.005, 0.005, 0.010, 10, 8).at(0.075, 0, z + 0.020), 'steel')
    b.add(tube([(0.240, 0.06, H + 0.062), (0.285, 0.06, H + 0.062), (0.290, 0.06, H + 0.020)], 0.006, 10), 'steel')
    b.add(tube([(0.290, 0.06, H + 0.022), (0.325, 0.06, H + 0.022)], 0.011, 14), 'wood_table')
    # the arm and the horn, which opens to the room
    foot = Vector((-0.100, -0.100, z))
    b.add(tube(smooth_path([foot, foot + Vector((-0.005, -0.005, 0.06)), foot + Vector((0.02, 0.015, 0.115)), foot + Vector((0.07, 0.05, 0.085)), foot + Vector((0.115, 0.080, 0.045))], 6), 0.0095, 14), 'brass')
    b.add(_disc(0.028, -0.008, 0.008, 0.003, 28).at(rx=78, rz=35).at(*(foot + Vector((0.122, 0.085, 0.040)))), 'brass')
    b.add(_disc(0.024, 0, 0.012, 0.003, 24).at(*foot), 'brass')
    path = smooth_path([foot + Vector((0.0, 0.0, 0.03)), foot + Vector((-0.045, -0.040, 0.075)), foot + Vector((-0.050, -0.050, 0.145)), foot + Vector((-0.010, -0.015, 0.210)), foot + Vector((0.045, 0.030, 0.235))], 8)
    n = len(path)
    b.add(tube(path, [0.010 + 0.020 * (i / (n - 1)) ** 1.5 for i in range(n)], 20), 'brass')
    end, ax = path[-1], (path[-1] - path[-2]).normalized()
    ax = (ax + Vector((0.35, 0.10, 0.0))).normalized()
    fr = Matrix.Translation(end - ax * 0.006) @ ax.to_track_quat('Z', 'Y').to_matrix().to_4x4()

    def bell(s, t):
        a = 2 * math.pi * s
        u = t / 0.5 if t <= 0.5 else (1 - t) / 0.5
        petal = 1 + 0.055 * abs(math.cos(a * 4)) * u ** 3
        r = (0.029 + 0.128 * u ** 2.6) * petal - (0 if t <= 0.5 else 0.0025)
        return fr @ Vector((r * math.cos(a), r * math.sin(a), 0.180 * u ** 0.9 - 0.03 * max(0, u - 0.85) + (0 if t <= 0.5 else 0.002)))
    g = grid(bell, 96, 40)
    b.add(g.outward(), 'brass', lm=1.3)
    return b


def piano():
    b = Builder('Hobby_Piano', AT, lm=1.0)
    w, body, H, W = 'wood_oak', 'paint_white', 0.600, 0.940
    for s in (-1, 1):
        b.add(tube([(s * 0.375, 0.185, 0.010), (s * 0.375, 0.010, H)], [0.017, 0.020], 14), w)
        b.add(tube([(s * 0.375, -0.185, 0.010), (s * 0.375, -0.010, H)], [0.017, 0.020], 14), w)
        b.add(box(0.034, 0.200, 0.026, 0.005).at(s * 0.375, 0, 0.210), w)
    b.add(box(0.75, 0.026, 0.060, 0.006).at(0, -0.045, 0.440), w)
    b.add(box(0.75, 0.026, 0.026, 0.006).at(0, 0, 0.210), w)
    b.add(box(W, 0.285, 0.062, 0.012, 4).at(0, 0, H), body, lm=1.2)
    b.add(box(W, 0.150, 0.026, 0.010, 4).at(0, -0.0675, H + 0.056), body, lm=1.2)
    for s in (-1, 1):
        b.add(box(0.034, 0.285, 0.036, 0.010, 4).at(s * (W / 2 - 0.017), 0, H + 0.052), body)
    x0, n = -W / 2 + 0.036, 42
    kw = (W - 0.072) / n
    b.add(box(W - 0.070, 0.008, 0.004, 0.0).at(0, 0.012, H + 0.072), 'felt_red', lm=0.4)
    for i in range(n):
        b.add(box(kw - 0.0010, 0.128, 0.013, 0.0018).at(x0 + kw * (i + 0.5), 0.076, H + 0.059), 'plastic_white', lm=0.35)
        # seen from the front, where the low notes lie at +x
        if (n - 1 - i) % 7 in (1, 2, 4, 5, 6) and i < n - 1:
            b.add(box(kw * 0.56, 0.078, 0.011, 0.002).at(x0 + kw * (i + 1), 0.050, H + 0.071), 'plastic_black', lm=0.35)
    for i in range(6):
        b.add(_disc(0.0085, 0, 0.009, 0.002, 16).at(0.170 + i * 0.030, -0.045, H + 0.081), 'plastic_dark' if i % 3 else 'velvet_mustard', lm=0.4)
    for s in (-1, 1):
        for i in range(9):
            b.add(box(0.095, 0.0032, 0.0025, 0.0).at(s * 0.365, -0.105 + i * 0.009, H + 0.0815), 'plastic_dark', lm=0.3)
    # the rest and an open score
    m = Matrix.Translation((-0.055, -0.075, H + 0.080)) @ Matrix.Rotation(math.radians(16), 4, 'X')
    b.add(box(0.340, 0.008, 0.165, 0.003).xf(m), w)
    b.add(box(0.340, 0.030, 0.007, 0.002).at(0, 0.014, 0).xf(m), w)
    for s in (-1, 1):
        b.add(grid(lambda u, v, s=s: (s * (0.002 + 0.142 * u), 0.012 + 0.012 * math.sin(u * math.pi) * (1 - 0.3 * u), 0.008 + 0.195 * v), 12, 4).facing((0, 1, 0)).xf(m), 'paper')
        b.add(grid(lambda u, v, s=s: (s * (0.002 + 0.142 * u), 0.010 + 0.012 * math.sin(u * math.pi) * (1 - 0.3 * u), 0.008 + 0.195 * v), 12, 4).facing((0, -1, 0)).xf(m), 'paper', (0.80, 0.72, 0.60))
        for j in range(5):
            for q in range(3):
                b.add(tube([(s * (0.018 + 0.011 * i), 0.0135 + 0.012 * math.sin((0.018 + 0.011 * i - 0.002) / 0.142 * math.pi) * (1 - 0.3 * (0.018 + 0.011 * i) / 0.142), 0.032 + 0.033 * j + 0.006 * q) for i in range(11)], 0.0006, 4).xf(m), 'ink', lm=0.2)
    b.add(box(0.050, 0.095, 0.012, 0.004).at(0.02, 0.105, 0.0), 'plastic_dark')
    b.add(pad(0.040, 0.070, 0.010, 0.004, 4).at(rx=7).at(0.02, 0.112, 0.014), 'steel')
    b.add(tube(smooth_path([(0.02, 0.058, 0.008), (0.03, -0.02, 0.006), (0.12, -0.05, 0.006), (0.20, -0.04, 0.10), (0.21, -0.03, 0.35), (0.20, -0.02, H)], 8), 0.0035, 8), 'plastic_black', lm=0.4)
    return b


def aquarium():
    b = Builder('Hobby_Aquarium', AT, lm=1.0)
    w, H, W, D = 'wood_oak', 0.400, 0.82, 0.40
    b.add(box(W, D, 0.024, 0.006, 3).at(0, 0, H - 0.024), w)
    b.add(box(W - 0.02, D - 0.02, H - 0.074, 0.006).at(0, 0, 0.050), w)
    b.add(box(W - 0.07, D - 0.07, 0.052, 0.0).at(0, 0, 0), 'wood_dark')
    for side in (-1, 1):
        for s in (-1, 1):
            b.add(box(0.375, 0.016, 0.290, 0.006).at(s * 0.194, side * (D / 2 - 0.007), 0.068), w)
            for i in range(9):
                b.add(box(0.012, 0.008, 0.240, 0.002).at(s * 0.194 - 0.140 + i * 0.035, side * (D / 2 + 0.002), 0.093), w, lm=0.5)
            b.add(ellipsoid(0.010, 0.010, 0.010, 14, 10).at(s * 0.024, side * (D / 2 + 0.014), 0.230), 'brass')
    z, tw, td, th = H, 0.74, 0.34, 0.400
    b.add(box(tw + 0.012, td + 0.012, 0.016, 0.003).at(0, 0, z), 'plastic_black')
    for s in (-1, 1):
        b.add(box(tw, 0.005, th, 0.0).at(0, s * (td / 2 - 0.0025), z + 0.012), 'glass')
        b.add(box(0.005, td, th, 0.0).at(s * (tw / 2 - 0.0025), 0, z + 0.012), 'glass')
        b.add(box(tw + 0.012, 0.012, 0.016, 0.003).at(0, s * td / 2, z + th), 'plastic_black')
        b.add(box(0.012, td + 0.012, 0.016, 0.003).at(s * tw / 2, 0, z + th), 'plastic_black')
        for y in (-1, 1):
            b.add(box(0.008, 0.008, th, 0.001).at(s * (tw / 2 - 0.003), y * (td / 2 - 0.003), z + 0.012), 'plastic_black', lm=0.5)

    def bed_at(s, t):
        x, y = (s - 0.5) * (tw - 0.012), (t - 0.5) * (td - 0.012)
        return x, y, z + 0.058 + 0.020 * math.sin(x * 6 + 1) + 0.010 * fbm((x * 9, y * 9, 2), 2)
    b.add(grid(bed_at, 48, 24).facing((0, 0, 1)), 'food', (0.80, 0.66, 0.44))
    for s in (-1, 1):
        b.add(grid(lambda u, v, s=s: ((u - 0.5) * (tw - 0.012), s * (td / 2 - 0.006), z + 0.014 + v * (bed_at(u, 0 if s < 0 else 1)[2] - z - 0.014)), 48, 2).facing((0, s, 0)), 'food', (0.72, 0.58, 0.38))
        b.add(grid(lambda u, v, s=s: (s * (tw / 2 - 0.006), (u - 0.5) * (td - 0.012), z + 0.014 + v * (bed_at(0 if s < 0 else 1, u)[2] - z - 0.014)), 24, 2).facing((s, 0, 0)), 'food', (0.72, 0.58, 0.38))
    from kit.geo import rock
    floor = lambda x, y: bed_at(x / (tw - 0.012) + 0.5, y / (td - 0.012) + 0.5)[2]
    for x, y, r, k in ((0.20, -0.02, 0.085, 1), (0.285, 0.05, 0.055, 2), (0.125, 0.055, 0.045, 3), (-0.05, -0.06, 0.030, 4)):
        b.add(rock(r, k, 3, 0.28, (1, 0.85, 0.95)).at(x, y, floor(x, y) + r * 0.45), 'stone')
    arch = smooth_path([(-0.115, 0.03, floor(-0.115, 0.03) - 0.01), (-0.112, 0.03, z + 0.135), (-0.060, 0.03, z + 0.180), (-0.008, 0.03, z + 0.135), (-0.005, 0.03, floor(-0.005, 0.03) - 0.01)], 7)
    b.add(tube(arch, 0.021, 14), 'terracotta')
    # weed: ribbons that sway
    k = 0
    for cx, cy, n, h in ((-0.285, -0.03, 11, 0.26), (-0.215, 0.075, 8, 0.20), (0.315, -0.075, 8, 0.22), (0.045, 0.10, 6, 0.15)):
        for i in range(n):
            a, r = i * 2.4, 0.010 + 0.0095 * math.sqrt(i) * 1.5
            x, y, hh = cx + r * math.cos(a), cy + r * math.sin(a), h * (0.70 + 0.30 * ((i * 37) % 10) / 10)
            f0 = floor(x, y) - 0.004
            pts = [(x + 0.018 * math.sin(t * 5 + a) * t, y + 0.012 * math.cos(t * 4 + a) * t, f0 + hh * t) for t in [j / 10 for j in range(11)]]
            b.add(tube(pts, [0.0075 * (1 - 0.85 * (j / 10) ** 2) for j in range(11)], 8, flat=0.25), 'blade', ((0.85, 1.0, 0.7), (0.6, 0.9, 0.5), (1.1, 1.0, 0.6))[k % 3], lm=0.45); k += 1
    # fish
    for x, y, h, yaw, r, c in ((-0.13, -0.075, 0.275, 12, 1.0, (0.86, 0.27, 0.05)), (0.055, -0.045, 0.215, 170, 0.85, (0.86, 0.27, 0.05)), (0.17, 0.02, 0.300, 25, 0.8, (0.85, 0.60, 0.10)),
                                (-0.245, 0.055, 0.330, -15, 0.7, (0.10, 0.32, 0.62)), (-0.02, 0.08, 0.320, 195, 0.7, (0.10, 0.32, 0.62)), (0.27, -0.06, 0.205, 200, 0.75, (0.85, 0.60, 0.10))):
        m = Matrix.Translation((x, y, z + h)) @ Matrix.Rotation(math.radians(yaw), 4, 'Z') @ Matrix.Scale(r, 4)
        belly = lambda v, m=m, c=c: tuple(q + (0.80 - q) * 0.75 * max(0, min(1, -(m.inverted() @ v).z / 0.014)) for q in c)
        b.add(ellipsoid(0.040, 0.0135, 0.024, 24, 16).xf(m), 'plastic_white', belly)
        for zz in (-1, 1):
            b.add(_mid(extrude([(-0.034, 0), (-0.066, zz * 0.030), (-0.058, zz * 0.004)][::1 if zz < 0 else -1], 0.004, 0.001)).xf(m), 'plastic_white', c, lm=0.5)
        b.add(_mid(extrude([(-0.018, 0.018), (0.010, 0.020), (-0.014, 0.038)], 0.004, 0.001)).xf(m), 'plastic_white', c, lm=0.5)
        for s in (-1, 1):
            b.add(ellipsoid(0.0040, 0.0025, 0.0040, 10, 8).at(0.026, s * 0.0088, 0.006).xf(m), 'plastic_black', lm=0.4)
    b.add(box(tw - 0.012, td - 0.012, 0.003, 0.0).at(0, 0, z + 0.365), 'glass')
    # the light bar over the water
    b.add(box(0.56, 0.085, 0.024, 0.006, 3).at(0, 0, z + th + 0.022), 'plastic_black')
    for s in (-1, 1):
        b.add(box(0.016, td + 0.006, 0.008, 0.002).at(s * 0.23, 0, z + th + 0.015), 'plastic_black')
    return b


def coffee():
    """A coffee cart: a machine with a lever, a grinder, cups and a kettle."""
    b = Builder('Hobby_Coffee', AT, lm=1.0)
    w, H, W, D = 'wood_oak', 0.620, 0.84, 0.42
    for x in (-1, 1):
        for y in (-1, 1):
            b.add(box(0.036, 0.036, H - 0.075, 0.005).at(x * (W / 2 - 0.030), y * (D / 2 - 0.030), 0.060), w)
            q = (x * (W / 2 - 0.030), y * (D / 2 - 0.030))
            b.add(_disc(0.031, -0.010, 0.010, 0.004, 28).at(rx=90).at(q[0], q[1], 0.031), 'plastic_dark')
            b.add(box(0.026, 0.030, 0.034, 0.004).at(q[0], q[1], 0.034), 'brass')
    b.add(box(W, D, 0.028, 0.008, 3).at(0, 0, H - 0.028), w, lm=1.3)
    b.add(box(W - 0.02, D - 0.02, 0.020, 0.005).at(0, 0, 0.190), w)
    b.add(tube(smooth_path([(-W / 2 + 0.01, -0.14, H - 0.020), (-W / 2 - 0.055, -0.13, H + 0.010), (-W / 2 - 0.062, 0, H + 0.012), (-W / 2 - 0.055, 0.13, H + 0.010), (-W / 2 + 0.01, 0.14, H - 0.020)], 7), 0.011, 12), 'brass')
    # the machine
    m = Matrix.Translation((0.165, -0.015, H))
    body = 'lacquer_blue'
    b.add(pad(0.290, 0.260, 0.050, 0.014, 6).at(0, 0, 0.012).xf(m), body)
    b.add(pad(0.290, 0.125, 0.215, 0.018, 8).at(0, -0.066, 0.055).xf(m), body)
    b.add(pad(0.290, 0.260, 0.080, 0.020, 8).at(0, 0, 0.215).xf(m), body)
    b.add(box(0.245, 0.115, 0.008, 0.002).at(0, 0.058, 0.062).xf(m), 'steel')
    for i in range(9):
        b.add(box(0.006, 0.100, 0.004, 0.001).at(-0.104 + 0.026 * i, 0.058, 0.070).xf(m), 'plastic_black', lm=0.3)
    b.add(_disc(0.034, 0, 0.040, 0.004, 28).at(-0.045, 0.060, 0.178).xf(m), 'steel')
    b.add(_disc(0.031, 0, 0.022, 0.004, 28).at(-0.045, 0.060, 0.157).xf(m), 'steel')
    b.add(tube([(-0.045, 0.088, 0.168), (-0.045, 0.175, 0.160)], [0.010, 0.014], 14).xf(m), 'wood_dark')
    b.add(tube(smooth_path([(0.095, 0.095, 0.225), (0.100, 0.130, 0.200), (0.100, 0.135, 0.130), (0.105, 0.130, 0.100)], 6), 0.005, 10).xf(m), 'steel')
    b.add(tube([(0.070, 0.128, 0.255), (0.070, 0.150, 0.255)], 0.014, 14).xf(m), 'wood_dark')
    for s, y in ((1, 0.131), (-1, -0.129)):
        b.add(lathe([(0, 0), (0.021, 0), (0.021, 0.007), (0, 0.007)], 28).at(rx=-90 * s).at(-0.090 if s > 0 else 0, y, 0.262).xf(m), 'brass')
        b.add(lathe([(0, 0), (0.017, 0), (0.017, 0.002), (0, 0.002)], 28).at(rx=-90 * s).at(-0.090 if s > 0 else 0, y + s * 0.006, 0.262).xf(m), 'plastic_white', lm=0.5)
    for s in (-1, 1):
        b.add(tube([(s * 0.128, -0.100, 0.297), (s * 0.128, -0.100, 0.318), (s * 0.128, 0.100, 0.318), (s * 0.128, 0.100, 0.297)], 0.0045, 8).xf(m), 'brass', lm=0.6)
    b.add(tube([(-0.128, -0.100, 0.318), (0.128, -0.100, 0.318)], 0.0045, 8).xf(m), 'brass', lm=0.6)

    def cup(x, y, z, c=(0.94, 0.90, 0.82), s=1.0, yaw=0.0):
        q = Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(yaw), 4, 'Z') @ Matrix.Scale(s, 4)
        b.add(lathe([(0, 0), (0.019, 0), (0.021, 0.003), (0.031, 0.025), (0.034, 0.050), (0.0325, 0.051), (0.029, 0.026), (0.018, 0.008), (0, 0.007)], 28).xf(q), 'ceramic', c, lm=0.6)
        b.add(tube(smooth_path([(0.031, 0, 0.040), (0.050, 0, 0.042), (0.050, 0, 0.020), (0.027, 0, 0.015)], 5), 0.0042, 8).xf(q), 'ceramic', c, lm=0.5)
    for x, y, c in ((0.085, -0.040, 0), (0.165, -0.050, 1), (0.245, -0.035, 2), (0.120, 0.045, 1), (0.210, 0.040, 0)):
        cup(x, y - 0.015, H + 0.295, ((0.94, 0.90, 0.82), (0.55, 0.68, 0.70), (0.86, 0.50, 0.38))[c], yaw=60 * c + 200)
    cup(0.120, 0.045, H + 0.072)
    # the grinder
    m = Matrix.Translation((-0.105, -0.045, H))
    b.add(box(0.125, 0.125, 0.012, 0.004).xf(m), 'wood_dark')
    b.add(box(0.110, 0.110, 0.090, 0.005, 3).at(0, 0, 0.012).xf(m), 'wood_dark')
    for s in (-1, 1):
        b.add(box(0.080, 0.006, 0.046, 0.003).at(0, s * 0.057, 0.026).xf(m), 'wood_table')
        b.add(ellipsoid(0.007, 0.007, 0.007, 12, 8).at(0, s * 0.064, 0.049).xf(m), 'brass')
    b.add(lathe([(0, 0.100), (0.050, 0.100), (0.054, 0.106), (0.050, 0.130), (0.030, 0.160), (0.012, 0.172), (0, 0.174)], 32).xf(m), 'brass')
    b.add(tube([(0, 0, 0.170), (0, 0, 0.192), (0.010, -0.004, 0.198), (0.085, -0.040, 0.205)], 0.0055, 10).xf(m), 'steel')
    b.add(lathe([(0, 0), (0.008, 0), (0.013, 0.018), (0.009, 0.034), (0, 0.037)], 16).at(0.085, -0.040, 0.203).xf(m), 'wood_table')
    # the kettle with a long neck
    m = Matrix.Translation((-0.300, 0.030, H)) @ Matrix.Rotation(math.radians(200), 4, 'Z')
    b.add(lathe([(0, 0), (0.066, 0), (0.070, 0.006), (0.060, 0.070), (0.043, 0.110), (0.043, 0.116), (0.030, 0.124), (0.008, 0.128), (0.008, 0.136), (0.014, 0.146), (0.008, 0.155), (0, 0.156)], 40).xf(m), 'steel')
    b.add(tube(smooth_path([(0.058, 0, 0.022), (0.092, 0, 0.030), (0.098, 0, 0.075), (0.108, 0, 0.125), (0.135, 0, 0.130)], 7), [0.011 - 0.006 * i / 28 for i in range(29)], 12).xf(m), 'steel')
    b.add(tube(smooth_path([(-0.043, 0, 0.108), (-0.090, 0, 0.118), (-0.104, 0, 0.080), (-0.098, 0, 0.040)], 6), 0.008, 12).xf(m), 'wood_dark')
    # below: jars of beans, a sack, a crate
    for x, y, h in ((-0.300, 0.040, 0.165), (-0.195, 0.060, 0.135)):
        b.add(lathe([(0, 0), (0.043, 0), (0.046, 0.005), (0.046, h * 0.8), (0, h * 0.8)], 28).at(x, y, 0.211), 'drink')
        b.add(lathe([(0.0475, 0), (0.048, 0.004), (0.048, h - 0.012), (0.040, h)], 28).at(x, y, 0.211), 'glass')
        b.add(_disc(0.045, 0, 0.022, 0.004, 28).at(x, y, 0.211 + h), 'cork')
    b.add(lathe([(0, 0), (0.075, 0), (0.095, 0.025), (0.098, 0.090), (0.080, 0.150), (0.046, 0.182), (0.050, 0.198), (0.066, 0.218), (0.058, 0.220), (0.035, 0.200), (0, 0.195)], 36).warp(lambda p: (p.x * (1 + 0.05 * math.sin(p.z * 40 + math.atan2(p.y, p.x) * 3)), p.y * (0.86 + 0.05 * math.cos(p.z * 30)), p.z)).at(0.015, 0.0, 0.208), 'hessian')
    b.add(tube(_ring(0.046, 0, 28), 0.005, 8, closed=True).at(s=(1, 0.88, 1)).at(0.015, 0, 0.392), 'linen_curtain')
    for i in range(3):
        for s in (-1, 1):
            b.add(box(0.250, 0.010, 0.046, 0.002).at(0.255, s * 0.120, 0.213 + 0.055 * i), 'crate', lm=0.7)
            b.add(box(0.010, 0.230, 0.046, 0.002).at(0.255 + s * 0.120, 0, 0.213 + 0.055 * i), 'crate', lm=0.7)
    for x, y in ((0.195, -0.055), (0.258, -0.050), (0.318, -0.058), (0.200, 0.040), (0.262, 0.045), (0.316, 0.036)):
        b.add(lathe([(0, 0), (0.026, 0), (0.028, 0.004), (0.028, 0.105), (0.014, 0.140), (0.014, 0.165), (0, 0.165)], 22).at(x, y, 0.212), 'ceramic', (1.0, 0.98, 0.93), lm=0.5)
        b.add(_disc(0.0165, 0, 0.014, 0.003, 18).at(x, y, 0.374), 'slipper', lm=0.4)
    return b


def plush():
    """A big stuffed bear to lean on: pile all over, patches sewn on, a cloth ribbon."""
    b = Builder('Hobby_Plush', (-1.76, -2.30, 0), yaw=-38, lm=1.1)
    f, soft, felt = 'plush', 'plush_light', 'felt_red'

    def stuffed(rx, ry, rz, seg, rings, seed, lump=0.030):
        """A ball that was filled by hand: a little uneven all round."""
        q = Vector((seed * 3.7, seed * 1.3, seed * 2.1))
        return ellipsoid(rx, ry, rz, seg, rings).warp(lambda p: tuple(Vector(p) * (1 + lump * fbm(Vector((p.x / rx, p.y / ry, p.z / rz)) * 1.5 + q, 3))))

    def sag(p):
        # it sits: wide and flat below, narrow at the neck
        k = 1 + 0.10 * math.exp(-((p.z + 0.17) / 0.10) ** 2) - 0.35 * max(0, p.z)
        return p.x * k, p.y * k - (0.030 * math.exp(-((p.z + 0.08) / 0.12) ** 2) if p.y < 0 else 0), max(p.z, -0.255)
    put = lambda c, m: b.add(boxmap(c), m)
    # it looks along -y
    put(stuffed(0.255, 0.230, 0.300, 48, 34, 1).warp(sag).at(0, 0, 0.262), f)
    put(stuffed(0.150, 0.045, 0.170, 30, 22, 2).at(rx=-9).at(0, -0.222, 0.250), soft)
    put(stuffed(0.225, 0.195, 0.185, 46, 32, 3).at(0, -0.015, 0.660), f)
    for s in (-1, 1):
        put(stuffed(0.080, 0.075, 0.070, 24, 18, 4 + s).at(s * 0.085, -0.105, 0.605), f)
    put(stuffed(0.094, 0.078, 0.070, 28, 20, 5).at(0, -0.188, 0.618), soft)
    b.add(ellipsoid(0.030, 0.020, 0.020, 22, 14).at(0, -0.272, 0.655), 'plastic_black')
    b.add(tube([(0, -0.281, 0.640), (0, -0.281, 0.612)], 0.0040, 8), 'wood_dark', lm=0.3)
    b.add(tube(smooth_path([(-0.036, -0.260, 0.602), (-0.019, -0.272, 0.592), (0, -0.280, 0.611), (0.019, -0.272, 0.592), (0.036, -0.260, 0.602)], 5), 0.0040, 8), 'wood_dark', lm=0.3)
    for s in (-1, 1):
        b.add(ellipsoid(0.0185, 0.014, 0.0205, 20, 14).at(s * 0.083, -0.207, 0.702), 'plastic_black')
        put(stuffed(0.074, 0.036, 0.074, 26, 18, 6 + s).at(rz=s * 14).at(s * 0.172, 0.000, 0.818), f)
        put(ellipsoid(0.048, 0.016, 0.048, 22, 14).at(rz=s * 14).at(s * 0.166, -0.030, 0.812), soft)
        put(stuffed(0.076, 0.076, 0.165, 28, 22, 8 + s).at(rx=-28, ry=s * -32).at(s * 0.232, -0.085, 0.385), f)
        put(stuffed(0.108, 0.185, 0.100, 30, 22, 10 + s).at(rz=s * 20).at(s * 0.185, -0.235, 0.098), f)
        put(stuffed(0.100, 0.056, 0.110, 30, 22, 12 + s).at(rz=s * 20).at(s * 0.240, -0.390, 0.110), f)
        # the sole: a patch of woven cloth, sewn on with big stitches
        sole = lambda c, s=s: c.at(rz=s * 20).at(s * 0.256, -0.436, 0.108)
        b.add(sole(boxmap(ellipsoid(0.074, 0.024, 0.082, 30, 20))), 'zabuton_plain')
        for i in range(18):
            a = i * math.pi / 9
            m = Matrix.Translation((0.069 * math.cos(a), -0.0085, 0.077 * math.sin(a))) @ Matrix.Rotation(-a, 4, 'Y')
            b.add(sole(tube([(-0.0095, 0.003, 0), (0, -0.0035, 0), (0.0095, 0.004, 0)], 0.0024, 6).xf(m)), 'wood_dark', lm=0.3)
    put(stuffed(0.055, 0.055, 0.055, 22, 16, 14).at(0, 0.245, 0.120), f)
    # the ribbon: a band of felt with creased loops and tails
    b.add(tube([(0.157 * math.cos(a), -0.016 + 0.146 * math.sin(a), 0.508 - 0.012 * math.sin(a + math.pi)) for a in [i * math.pi / 24 for i in range(48)]], 0.026, 12, closed=True, flat=0.55), felt)
    for s in (-1, 1):
        def loop(p, s=s):
            out = abs(p.x + s * 0.066) / 0.132
            return p.x, p.y + 0.005 * math.sin(p.z * 210) * (1.15 - out), p.z * (0.42 + 1.05 * out)
        b.add(boxmap(ellipsoid(0.066, 0.022, 0.044, 34, 26).warp(loop)).at(ry=s * -10).at(s * 0.066, -0.196, 0.500), felt)

        def tail(u, t, s=s):
            x, z = (u - 0.5) * (0.030 + 0.030 * t), -0.125 * t + (0.018 * abs(u - 0.5) * 2 if t > 0.95 else 0)
            return s * (0.012 + 0.050 * t) + x, -0.206 - 0.046 * t + 0.006 * math.sin(u * 9 + t * 5) * t, 0.492 + z
        for back in (0, 1):
            b.add(grid(lambda u, t: Vector(tail(u, t)) + Vector((0, 0.004 * back, 0)), 10, 16).facing((0, 2 * back - 1, 0)), felt)
    b.add(boxmap(ellipsoid(0.024, 0.021, 0.026, 20, 14)).at(0, -0.212, 0.500), felt)
    return b


# ---- shades alone: stand-ins that darken the floor for a thing its owner makes, and are never shown ----------------------

def shade_thin():
    """For what stands on a small foot or on legs: a globe, a lamp, an easel."""
    b = Builder('Hobby_Shade_Thin', AT, lm=0)
    b.add(ellipsoid(0.15, 0.15, 0.05, 32, 16).at(z=0.075), 'wood_dark')
    b.add(ellipsoid(0.17, 0.17, 0.36, 32, 20).at(z=0.47), 'wood_dark')
    return b


def shade_wide():
    """For what sits on the floor with all its width: a big toy, a chest, a pot."""
    b = Builder('Hobby_Shade_Wide', AT, lm=0)
    b.add(ellipsoid(0.27, 0.27, 0.33, 40, 24).at(z=0.36), 'wood_dark')
    return b


def shade_long():
    """For what is much wider than deep: a table, a keyboard, a tank on its stand."""
    b = Builder('Hobby_Shade_Long', AT, lm=0)
    b.add(pad(0.90, 0.40, 0.66, 0.06, 6).at(z=0.05), 'wood_dark')
    return b


ALL = dict(globe=globe, easel=easel, sewing=sewing, workbench=workbench, record=record, piano=piano, aquarium=aquarium, coffee=coffee, plush=plush)
SHADES = dict(thin=shade_thin, wide=shade_wide, long=shade_long)
