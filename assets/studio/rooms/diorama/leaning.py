"""Pieces for the place at the foot of the bed: things that lean on a stand of their own, within 0.50 by 0.42, up to 1.10 high.
A piece is what stays there, what is taken away to be played, and the same as it is played (None: nothing of the kind).
An instrument has its neck along +x and its strings towards -y until it is put on the stand; so it goes into the player's hands,
with the middle of its body at the origin."""
import math

from mathutils import Matrix, Vector

from kit.geo import Builder, box, ellipsoid, extrude, grid, lathe, pad, round_profile, smooth_path, tube
from . import cozy
from .shell import floor_shade

AT = (1.70, 0.455, 0)


def _upright(lift, back=-14, tip=4):
    """From the frame of an instrument to standing on its end, leant to the rear."""
    turn = lambda a, axis: Matrix.Rotation(math.radians(a), 4, axis)
    return Matrix.Translation((0, 0, lift)) @ turn(back, 'X') @ turn(tip, 'Y') @ turn(-90, 'Y')


def stand(b, k=1.0, wide=0.100):
    """The guitar's stand, k times as large, its cradle `wide` to either side."""
    w, soft = 'wood_dark', 'plastic_black'
    hub = Vector((0.0, 0.118, 0.300)) * k
    p = lambda x, y, z: Vector((x, y * k, z * k))
    for s in (-1, 1):
        b.add(tube(smooth_path([hub, p(s * wide * 0.75, 0.070, 0.155), p(s * wide * 1.35, -0.055, 0.010 / k)], 5), 0.0085, 10), w, lm=0.6)
        b.add(tube(smooth_path([p(s * wide, 0.016, 0.082), p(s * wide, -0.030, 0.062), p(s * wide, -0.072, 0.058), p(s * wide, -0.084, 0.082)], 4), 0.0065, 10), w, lm=0.4)
        b.add(tube([p(s * wide, -0.020, 0.0665), p(s * wide, -0.066, 0.0600)], 0.0098, 10), soft, lm=0.3)
    b.add(tube(smooth_path([hub, p(0, 0.140, 0.170), p(0, 0.190, 0.010 / k)], 5), 0.0085, 10), w, lm=0.6)
    b.add(tube([hub, p(0, 0.128, 0.42)], 0.0075, 10), w, lm=0.6)
    b.add(tube([p(-0.055, 0.112, 0.42), p(0.055, 0.112, 0.42)], 0.0105, 10), soft, lm=0.4)


def _put(b, m):
    return lambda c, mat, col=None, **k: b.add(c.xf(m), mat, col, **k)


def _curve(pts, n=5):
    return [(p.x, p.y) for p in smooth_path([(x, z, 0) for x, z in pts], n, True)]


def _neck(put, x0, x1, w0, w1, y, deep, mat, seg=16):
    """The rounded back of a neck, its flat side at y towards -y."""
    def f(s, t):
        w, a = w0 + (w1 - w0) * s, math.pi * t
        return x0 + (x1 - x0) * s, y + math.sin(a) * deep, -w * math.cos(a)
    put(grid(f, seg, 10).outward(), mat, lm=0.8)


# ---- electric guitar ------------------------------------------------------------------------------

STRAT = [(0.118, -0.036), (0.112, 0.000), (0.118, 0.036), (0.140, 0.070), (0.198, 0.098), (0.206, 0.126), (0.168, 0.144), (0.096, 0.140), (0.022, 0.116), (-0.052, 0.128),
         (-0.126, 0.152), (-0.186, 0.132), (-0.216, 0.060), (-0.216, -0.030), (-0.190, -0.112), (-0.128, -0.152), (-0.050, -0.134), (0.020, -0.112), (0.082, -0.128),
         (0.136, -0.140), (0.162, -0.120), (0.146, -0.076)]
GUARD = [(0.112, -0.030), (0.112, 0.030), (0.128, 0.070), (0.150, 0.094), (0.100, 0.104), (0.030, 0.070), (-0.060, 0.058), (-0.078, 0.020), (-0.072, -0.040), (-0.118, -0.092),
         (-0.108, -0.118), (-0.050, -0.106), (0.020, -0.088), (0.080, -0.104), (0.122, -0.108), (0.126, -0.076)]


def eguitar(b, m, k=1.22):
    """A solid body with two horns, three pickups and a lever."""
    put = _put(b, m @ Matrix.Diagonal((k, k, k, 1)))
    d = 0.021
    put(extrude(_curve(STRAT), 2 * d, 0.0065, 3).at(y=-d), 'eguitar_body')
    put(extrude(_curve(GUARD), 0.0022, 0.0006, 1).at(y=-d - 0.0022), 'plastic_white', (0.93, 0.91, 0.86), lm=0.7)
    top = -d - 0.0022
    for x, a in ((0.076, 0), (0.022, 0), (-0.034, 11)):
        put(pad(0.018, 0.008, 0.074, 0.0038, 4).at(0, -0.004, -0.037).at(ry=a).at(x, top, 0), 'plastic_white', lm=0.4)
        for i in range(6):
            put(ellipsoid(0.0024, 0.0012, 0.0024, 8, 4).at(0, -0.0085, -0.0255 + 0.0102 * i).at(ry=a).at(x, top, 0), 'steel', lm=0.2)
    # bridge, lever, knobs, socket
    put(box(0.040, 0.004, 0.082, 0.0012).at(-0.092, -d - 0.002, -0.041), 'steel', lm=0.5)
    for i in range(6):
        put(box(0.022, 0.006, 0.0085, 0.0015).at(-0.092, -d - 0.007, -0.0298 + 0.0102 * i), 'steel', lm=0.3)
    put(tube(smooth_path([(-0.080, -d - 0.006, -0.034), (-0.076, -d - 0.024, -0.040), (-0.030, -d - 0.030, -0.066), (0.020, -d - 0.032, -0.086)], 5), 0.0026, 8), 'steel', lm=0.3)
    put(ellipsoid(0.013, 0.0050, 0.0050, 12, 8).at(0.026, -d - 0.032, -0.088), 'plastic_white', lm=0.3)
    for x, z in ((-0.046, -0.076), (-0.076, -0.092), (-0.106, -0.106)):
        put(lathe(round_profile(0.0115, 0, 0.012, 0.002, 2), 20).at(rx=90).at(x, top, z), 'plastic_white', lm=0.3)
    put(ellipsoid(0.017, 0.0035, 0.010, 18, 8).at(ry=-20).at(-0.156, -d, -0.092), 'steel', lm=0.3)
    # a bolted neck, its board, the head with six pegs in a row
    y = -d - 0.004
    _neck(put, 0.098, 0.478, 0.0275, 0.0212, y, 0.018, 'guitar_top')
    put(box(0.392, 0.0055, 0.0505, 0.0015).at(0.282, y - 0.0027, -0.02525), 'guitar_dark')
    put(box(0.004, 0.0075, 0.043, 0.0008).at(0.479, y - 0.0040, -0.0215), 'guitar_binding', lm=0.3)
    nut, bridge = 0.478, -0.092
    for f in range(1, 21):
        x = nut - (nut - bridge) * (1 - 2 ** (-f / 12))
        put(box(0.0016, 0.002, 0.050, 0.0).at(x, y - 0.0063, -0.025), 'guitar_fret', lm=0.2)
        if f in (3, 5, 7, 9, 12, 15):
            for z in ((-0.012, 0.012) if f == 12 else (0,)):
                put(ellipsoid(0.0034, 0.0008, 0.0034, 10, 4).at(x + 0.012, y - 0.0057, z), 'guitar_binding', lm=0.2)
    tilt = Matrix.Translation((nut, y, 0)) @ Matrix.Rotation(math.radians(5), 4, 'Z') @ Matrix.Translation((-nut, -y, 0))
    head = _curve([(0.474, -0.021), (0.500, -0.034), (0.545, -0.034), (0.585, -0.036), (0.622, -0.052), (0.652, -0.040), (0.654, -0.008), (0.634, 0.012), (0.600, 0.022), (0.540, 0.026), (0.492, 0.024), (0.474, 0.021)], 4)
    put(extrude(head, 0.013, 0.002).at(y=y + 0.002).xf(tilt), 'guitar_top')
    pegs = []
    for i in range(6):
        x, z = 0.505 + 0.0235 * i, 0.012 - 0.0022 * i
        put(tube([(x, y - 0.006, z), (x, y + 0.004, z)], 0.0034, 8).xf(tilt), 'steel', lm=0.2)
        put(tube([(x, y + 0.010, 0.020), (x, y + 0.010, 0.040)], 0.0022, 6).xf(tilt), 'steel', lm=0.2)
        put(ellipsoid(0.0070, 0.0038, 0.0085, 10, 6).at(x, y + 0.010, 0.045).xf(tilt), 'steel', lm=0.2)
        pegs.append(tilt @ Vector((x, y - 0.004, z)))
    for i in range(6):
        z = 0.0185 - 0.0074 * i
        put(tube([Vector((bridge, -d - 0.0145, 0.0255 - 0.0102 * i)), Vector((nut, y - 0.0085, z)), pegs[i]], 0.0011 - 0.0001 * i, 4, cap=False), 'guitar_string', lm=0.2)


# ---- ukulele --------------------------------------------------------------------------------------

UKE = [(-0.150, 0.0), (-0.148, 0.040), (-0.136, 0.072), (-0.106, 0.096), (-0.066, 0.102), (-0.026, 0.090), (0.006, 0.074), (0.036, 0.070), (0.066, 0.078), (0.096, 0.078), (0.122, 0.060), (0.133, 0.032), (0.134, 0.0)]


def ukulele(b, m, k=1.34):
    """Painted, with a pale board in front and four strings."""
    put = _put(b, m @ Matrix.Diagonal((k, k, k, 1)))
    half = [(p.x, max(p.y, 0.0)) for p in smooth_path([(x, w, 0) for x, w in UKE], 5)]
    ring = [Vector((x, 0, w)) for x, w in half] + [Vector((x, 0, -w)) for x, w in half[-2:0:-1]]
    n, d = len(ring), 0.031
    put(grid(lambda s, t: ring[int(round(s * n)) % n] + Vector((0, d * (2 * t - 1), 0)), n, 2).outward(), 'uke_body', lm=0.6)
    put(cozy._sheet(half, -d - 0.0004, True), 'uke_body')
    put(cozy._sheet(half, d + 0.0004, False), 'uke_body')
    for y in (-d, d):
        put(tube([p + Vector((0, y, 0)) for p in ring], 0.0032, 6, closed=True), 'guitar_binding', lm=0.3)
    for r0, r1, y, mat in ((0.0, 0.026, 0.0012, 'guitar_dark'), (0.0255, 0.0330, 0.0018, 'guitar_binding')):
        put(grid(lambda s, t, r0=r0, r1=r1, y=y: (0.040 + (r0 + (r1 - r0) * t) * math.cos(6.2832 * s), -d - y, (r0 + (r1 - r0) * t) * math.sin(6.2832 * s)), 36, 1).facing((0, -1, 0)), mat, lm=0.4)
    # a flower on the board, as such ones have
    for i in range(5):
        a = math.radians(72 * i + 20)
        put(ellipsoid(0.0135, 0.0012, 0.0085, 14, 6).at(ry=-math.degrees(a)).at(-0.048 + 0.014 * math.cos(a), -d - 0.0010, -0.060 + 0.014 * math.sin(a)), 'plastic_white', lm=0.3)
    put(ellipsoid(0.0062, 0.0022, 0.0062, 12, 6).at(-0.048, -d - 0.0014, -0.060), 'plastic_white', (0.90, 0.62, 0.14), lm=0.3)
    put(pad(0.016, 0.009, 0.066, 0.004, 4).at(-0.074, -d - 0.004, -0.033), 'guitar_neck', lm=0.5)
    y = -d + 0.001
    _neck(put, 0.118, 0.306, 0.0205, 0.0180, y, 0.015, 'guitar_neck', 10)
    put(box(0.216, 0.0055, 0.0385, 0.0012).at(0.198, y - 0.0030, -0.01925), 'guitar_dark')
    nut, bridge = 0.306, -0.074
    for f in range(1, 12):
        x = nut - (nut - bridge) * (1 - 2 ** (-f / 12))
        put(box(0.0014, 0.002, 0.038, 0.0).at(x, y - 0.0064, -0.019), 'guitar_fret', lm=0.2)
        if f in (5, 7, 10):
            put(ellipsoid(0.0030, 0.0008, 0.0030, 10, 4).at(x + 0.010, y - 0.0060, 0), 'guitar_binding', lm=0.2)
    tilt = Matrix.Translation((nut, y, 0)) @ Matrix.Rotation(math.radians(10), 4, 'Z') @ Matrix.Translation((-nut, -y, 0))
    head = _curve([(0.300, -0.018), (0.322, -0.030), (0.372, -0.035), (0.396, -0.024), (0.390, 0.0), (0.396, 0.024), (0.372, 0.035), (0.322, 0.030), (0.300, 0.018)], 4)
    put(extrude(head, 0.012, 0.002).at(y=y + 0.001).xf(tilt), 'uke_body')
    pegs = []
    for x in (0.336, 0.368):
        for s in (-1, 1):
            put(tube([(x, y - 0.004, s * 0.018), (x, y + 0.004, s * 0.018)], 0.0030, 8).xf(tilt), 'steel', lm=0.2)
            put(ellipsoid(0.0072, 0.0040, 0.0060, 10, 6).at(x, y + 0.007, s * 0.044).xf(tilt), 'plastic_white', lm=0.2)
            put(tube([(x, y + 0.007, s * 0.026), (x, y + 0.007, s * 0.042)], 0.0020, 6).xf(tilt), 'steel', lm=0.2)
            pegs.append(tilt @ Vector((x, y - 0.002, s * 0.018)))
    for i, o in enumerate((0, 2, 3, 1)):
        z = -0.0135 + 0.0090 * i
        put(tube([Vector((bridge, -d - 0.0130, z * 1.25)), Vector((nut, y - 0.0085, z)), pegs[o]], 0.0011, 4, cap=False), 'plastic_white', lm=0.2)


# ---- shamisen -------------------------------------------------------------------------------------

def shamisen(b, m, k=1.06):
    """A square drum of skin on a long thin neck, three long pegs, a cloth over the edge the arm rests on."""
    put = _put(b, m @ Matrix.Diagonal((k, k, k, 1)))
    d, hx, hz = 0.046, 0.102, 0.092
    ring = [Vector((x * hx, 0, z * hz)) for x, z in ((math.copysign(abs(math.cos(a)) ** 0.34, math.cos(a)), math.copysign(abs(math.sin(a)) ** 0.34, math.sin(a))) for a in [2 * math.pi * i / 72 for i in range(72)])]
    n = len(ring)
    put(grid(lambda s, t: ring[int(round(s * n)) % n] * (1 + 0.035 * math.sin(math.pi * t)) + Vector((0, d * (2 * t - 1), 0)), n, 6).outward(), 'shamisen_wood', lm=0.7)
    for y, f in ((-d - 0.001, -1), (d + 0.001, 1)):
        put(grid(lambda s, t, y=y: ring[int(round(s * n)) % n] * (t * 1.004) + Vector((0, y, 0)), n, 6).facing((0, f, 0)).uvmap(lambda u: (u[0] * 0.3, u[1])), 'shamisen_skin')
        put(tube([p * 1.004 + Vector((0, y - f * 0.002, 0)) for p in ring], 0.0030, 6, closed=True), 'shamisen_skin', lm=0.3)
    # the cloth
    put(pad(0.150, 2 * d + 0.020, 0.026, 0.010, 6).at(-0.004, 0, hz - 0.012), 'shamisen_cloth')
    # neck, right through the drum
    y = -d + 0.006
    w = 0.0135
    put(pad(0.560, 0.030, 2 * w, 0.007, 5).at(0.376, y + 0.004, -w), 'shamisen_wood')
    put(pad(0.034, 0.022, 0.022, 0.006, 4).at(-hx - 0.012, 0, -0.011), 'shamisen_wood', lm=0.4)
    # the head bends back in a hook
    path = smooth_path([(0.640, y + 0.004, 0), (0.700, y + 0.006, 0), (0.760, y + 0.020, 0), (0.800, y + 0.050, 0), (0.806, y + 0.074, 0)], 6)
    put(tube(path, [0.0150 - 0.0022 * i / (len(path) - 1) for i in range(len(path))], 14), 'shamisen_wood')
    put(box(0.004, 0.006, 0.024, 0.001).at(0.654, y - 0.012, -0.012), 'guitar_binding', lm=0.3)
    ends = []
    for x, s in ((0.690, 1), (0.722, -1), (0.754, 1)):
        yy = y + 0.006 + 0.012 * max(0, (x - 0.700) / 0.054)
        put(lathe([(0, -0.024), (0.0042, -0.024), (0.0050, 0.020), (0.0085, 0.030), (0.0100, 0.052), (0.0088, 0.082), (0.0050, 0.090), (0, 0.091)], 12).at(rx=0 if s > 0 else 180).at(x, yy, 0), 'guitar_binding', lm=0.4)
        ends.append(Vector((x, yy - 0.014, 0)))
    # bridge, tailpiece of orange cord, strings
    put(pad(0.007, 0.012, 0.040, 0.003, 3).at(-0.046, -d - 0.007, -0.020), 'guitar_binding', lm=0.3)
    put(pad(0.050, 0.008, 0.026, 0.004, 4).at(-hx + 0.012, -d - 0.005, -0.013), 'shamisen_cord', lm=0.4)
    for i, r in enumerate((0.0014, 0.0011, 0.0009)):
        z = (0.0085, 0.0, -0.0085)[i]
        put(tube([Vector((-hx + 0.030, -d - 0.009, z)), Vector((-0.046, -d - 0.014, z * 1.2)), Vector((0.654, y - 0.016, z * 0.8)), ends[i]], r, 4, cap=False), 'shamisen_string', lm=0.2)


# ---- what is not played ---------------------------------------------------------------------------

def skateboard():
    """On its tail in a wooden rest, the painted side out."""
    b = Builder('Lean_Skateboard', AT, yaw=-10, lm=0.9)
    long, wide, up = 0.86, 0.225, 0.075
    m = Matrix.Translation((0, 0.020, 0.040)) @ Matrix.Rotation(math.radians(-9), 4, 'X')

    def rise(z):
        """How far the two ends turn up, away from the wheels."""
        e = max(0.0, abs(z - long / 2) - 0.255) / (long / 2 - 0.255)
        return up * e ** 1.55

    def half(z):
        e = max(0.0, abs(z - long / 2) - 0.310) / (long / 2 - 0.310)
        return wide / 2 * math.sqrt(max(0.0, 1 - e * e))

    def face(off):
        def f(s, t):
            z = long * (0.5 - 0.5 * math.cos(math.pi * t))
            x = 2 * s - 1
            return x * half(z), rise(z) + off - 0.006 * x * x, z
        return f

    def on(x, z, off):
        x = max(-1.0, min(1.0, x))
        return x * half(z), rise(z) + off - 0.006 * x * x, z

    # painted in bands, each a piece of its own, so that their edges stay clean
    wave = lambda x, k: long * (k - 0.030 * math.sin(x * 3.4 + 0.6 + 5 * k))
    bands = [(None, 0.20, (0.10, 0.20, 0.42)), (0.20, 0.29, (0.13, 0.42, 0.56)), (0.29, 0.38, (0.55, 0.76, 0.74)), (0.38, 0.47, (0.93, 0.88, 0.76)), (0.47, None, (0.86, 0.36, 0.27))]
    for lo, hi, c in bands:
        def band(s, t, lo=lo, hi=hi):
            x = 2 * s - 1
            z0, z1 = 0.0 if lo is None else wave(x, lo), long if hi is None else wave(x, hi)
            t = 1 - math.cos(math.pi / 2 * t) if lo is None else math.sin(math.pi / 2 * t) if hi is None else t
            return on(x, z0 + (z1 - z0) * t, -0.0055)
        b.add(grid(band, 28, 8 if lo and hi else 30).facing((0, -1, 0)).xf(m), 'plastic_white', c)
    b.add(grid(lambda s, t: on(0.66 * t * math.cos(2 * math.pi * s), long * 0.61 + 0.66 * t * wide / 2 * math.sin(2 * math.pi * s), -0.0062), 48, 6).facing((0, -1, 0)).xf(m), 'plastic_white', (0.96, 0.74, 0.26), lm=0.8)
    b.add(grid(face(0.0055), 14, 60).facing((0, 1, 0)).xf(m), 'plastic_black')
    rim = [(half(z), z) for z in [long * (0.5 - 0.5 * math.cos(math.pi * i / 60)) for i in range(61)]]
    b.add(tube([Vector((s * x, rise(z) - 0.006 * (x / (wide / 2)) ** 2, z)) for s, seq in ((1, rim), (-1, rim[-2:0:-1])) for x, z in seq], 0.0058, 8, closed=True).xf(m), 'guitar_top', lm=0.5)
    for z, s in ((0.205, 1), (0.655, -1)):
        b.add(box(0.054, 0.005, 0.080, 0.002).at(0, -0.009, z - 0.040).xf(m), 'steel', lm=0.4)
        b.add(tube([(0, -0.010, z - 0.018 * s), (0, -0.052, z)], [0.018, 0.013], 12).xf(m), 'steel', lm=0.4)
        b.add(tube([(-0.098, -0.056, z), (0.098, -0.056, z)], 0.0072, 10).xf(m), 'steel', lm=0.4)
        for e in (-1, 1):
            b.add(lathe(round_profile(0.0285, 0, 0.036, 0.008, 3), 28).at(ry=90).at(e * 0.092 - 0.018, -0.056, z).xf(m), 'skate_wheel', lm=0.7)
            b.add(lathe(round_profile(0.0110, 0, 0.0385, 0.002, 2), 14).at(ry=90).at(e * 0.092 - 0.01925, -0.056, z).xf(m), 'steel', lm=0.3)
    # the rest: a foot with a groove, and a back
    w = 'wood_oak'
    b.add(box(0.30, 0.30, 0.026, 0.006).at(0, 0.060, 0), w)
    b.add(box(0.26, 0.024, 0.040, 0.005).at(0, -0.048, 0.026), w)
    for s in (-1, 1):
        b.add(box(0.026, 0.030, 0.420, 0.005).at(rx=-9).at(s * 0.070, 0.118, 0.022), w)
    b.add(box(0.190, 0.026, 0.036, 0.005).at(rx=-9).at(0, 0.166, 0.400), w)
    return b


def umbrellas():
    """Two rolled umbrellas and a stick in a glazed pot."""
    b = Builder('Lean_Umbrellas', AT, yaw=20, lm=0.95)
    b.add(lathe([(p.x, p.y) for p in smooth_path([(0.0, 0.0, 0), (0.084, 0.0, 0), (0.094, 0.010, 0), (0.104, 0.080, 0), (0.108, 0.180, 0), (0.101, 0.280, 0), (0.096, 0.330, 0), (0.104, 0.352, 0), (0.106, 0.360, 0), (0.098, 0.362, 0),
                                                     (0.089, 0.330, 0), (0.094, 0.200, 0), (0.084, 0.050, 0), (0.0, 0.045, 0)], 5) if p.x >= 0], 64), 'umbrella_pot')

    def rolled(x, y, away, lean, mat, long=0.90):
        m = Matrix.Translation((x, y, 0.052)) @ Matrix.Rotation(math.radians(away), 4, 'Z') @ Matrix.Rotation(math.radians(lean), 4, 'Y')
        b.add(tube([(0, 0, 0.0), (0, 0, 0.060)], [0.0045, 0.0065], 10).xf(m), 'steel', lm=0.4)

        def cloth(s, t):
            a, z = 2 * math.pi * s, 0.050 + (long - 0.290) * t
            r = 0.012 + 0.026 * math.sin(math.pi * min(1, 0.10 + 0.62 * t)) ** 0.8
            fold = 1 + 0.17 * math.sin(8 * a + 7 * t) * min(1, t * 5) + 0.05 * math.sin(16 * a)
            pinch = 1 - 0.22 * math.exp(-((t - 0.62) / 0.05) ** 2)
            return r * fold * pinch * math.cos(a), r * fold * pinch * math.sin(a), z
        b.add(grid(cloth, 64, 36).outward().xf(m), mat)
        z = 0.050 + (long - 0.290) * 0.62
        b.add(tube([(0.0325 * math.cos(a), 0.0325 * math.sin(a), z) for a in [2 * math.pi * i / 24 for i in range(24)]], 0.0058, 6, closed=True, flat=0.5).xf(m), mat, lm=0.4)
        b.add(tube([(0, 0, long - 0.250), (0, 0, long - 0.120)], 0.0058, 10).xf(m), 'steel', lm=0.4)
        b.add(tube(smooth_path([(0, 0, long - 0.170), (0, 0, long - 0.060), (0.012, 0, long - 0.012), (0.048, 0, long + 0.006), (0.084, 0, long - 0.014), (0.092, 0, long - 0.052)], 6), 0.0120, 14).xf(m), 'wood_table')
    rolled(-0.024, -0.022, 150, 8, 'umbrella_a', 0.94)
    rolled(0.030, 0.024, 35, 7, 'umbrella_b', 0.86)
    return b


# ---- on the stand, and in the hands ---------------------------------------------------------------

def _played(name, make, lift, k=1.0, wide=0.100, **m):
    def rack():
        b = Builder(f'Lean_{name}', AT, lm=0.9)
        stand(b, k, wide)
        return b

    def rest():
        b = Builder(f'Lean_{name}_Rest', AT, lm=0.9, default_visible=True)
        make(b, _upright(lift, **m))
        floor_shade(b, 0.40, lm=0.7)
        return b

    def hands():
        b = Builder(f'Lean_{name}_Played', lm=0, default_visible=False)
        make(b, Matrix.Identity(4))
        return b
    return rack, rest, hands


PLAYED = dict(guitar=_played('Guitar', cozy.guitar, 0.192 * cozy.GUITAR), eguitar=_played('Eguitar', eguitar, 0.328),
              ukulele=_played('Ukulele', ukulele, 0.246, 0.80, 0.066), shamisen=_played('Shamisen', shamisen, 0.196, 0.90, 0.062))
ALL = {**PLAYED, 'skateboard': (skateboard, None, None), 'umbrellas': (umbrellas, None, None)}
TAKEN = [f'Lean_{p.capitalize()}_Rest' for p in PLAYED]


def _held(at, rot, solid, left, right=None, beat=3.2):
    """(`worn` of the pack: how it lies in the hands of the one on the bed, the arms that bring the hands to its neck and strings).
    left, right: lift, out, bend, in; without `right` it strums as the clip does. The necks point forward past the post of the canopy bed."""
    worn = {'anchor': 'Seat', 'at': at, 'rot': rot, 'solid': [{'at': a, 'half': h} for a, h in solid], 'armsOver': [0, 0.08]}
    arms = {'armL.lift': left[0], 'armL.out': {'base': left[1], 'waves': [[0.03, 1.1, 0.4]]}, 'elbowL.bend': left[2], 'elbowL.in': {'base': left[3], 'waves': [[0.05, 1.1, 0.4]]}}
    if right:
        arms = {**arms, 'armR.lift': {'base': right[0], 'waves': [[0.04, beat, 0]]}, 'armR.out': right[1],
                'elbowR.bend': {'base': right[2], 'waves': [[0.12, beat, 0.3]]}, 'elbowR.in': right[3]}
    return worn, arms


_BODY = [([0, 0, 0], [0.24, 0.165, 0.045]), ([0.4, 0, 0.038], [0.21, 0.036, 0.016])]
HELD = {
    'guitar': _held([-0.06, 0.289, 0.466], [-6, -3, 19], _BODY, (0.93, -0.29, 0.62, -0.11)),
    'eguitar': _held([-0.06, 0.289, 0.466], [-6, -4, 19], _BODY, (0.97, -0.29, 0.54, -0.12)),
    'ukulele': _held([-0.03, 0.32, 0.462], [-6, 2, 24], [([0, 0, 0], [0.2, 0.13, 0.04]), ([0.33, 0, 0.03], [0.16, 0.03, 0.016])], (0.83, -0.25, 0.79, 0.43), (1.04, -0.57, 0.0, 0.32)),
    'shamisen': _held([-0.1, 0.285, 0.462], [-6, -4, 34], [([0, 0, 0], [0.12, 0.105, 0.05]), ([0.45, 0, 0.03], [0.36, 0.02, 0.02])], (1.01, -0.38, 0.96, 0.15), (0.97, -0.47, 0.0, 0.31), 2.4),
}
