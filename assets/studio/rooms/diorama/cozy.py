"""Things for an evening in: the guitar, the wool blanket and the notebook. Each has a place where it
rests in the room, and a version that is out while it is used."""
import importlib
import math
import random

import numpy as np
from mathutils import Matrix, Vector

from kit import cloth, sdf
from kit.figure import Figure, smooth
from kit.geo import Builder, box, disc_uv, ellipsoid, extrude, fbm, grid, lathe, pad, smooth_path, tube
from .shell import floor_shade

WEARS = importlib.import_module('figures.jolly').spec()        # whose shoulders the blanket goes round
# half the width of the guitar's body along its length, from the end pin to the neck
BODY = [(-0.190, 0.0), (-0.188, 0.040), (-0.178, 0.078), (-0.150, 0.118), (-0.105, 0.138), (-0.060, 0.133), (-0.018, 0.108), (0.022, 0.092), (0.062, 0.095), (0.100, 0.106),
        (0.138, 0.101), (0.164, 0.078), (0.176, 0.046), (0.178, 0.0)]


GUITAR = 1.30


def _sheet(pts, y, front):
    """A flat face over a symmetric outline, uv along the grain."""
    n = len(pts) - 1

    def f(s, t):
        i = min(int(s * n), n - 1); q = s * n - i
        x = pts[i][0] * (1 - q) + pts[i + 1][0] * q
        w = pts[i][1] * (1 - q) + pts[i + 1][1] * q
        return x, y, w * (2 * t - 1)
    return grid(f, n, 10).facing((0, -1 if front else 1, 0)).uvmap(lambda u: u)


def guitar(b, m):
    """Adds a steel-string guitar: neck along +x of m, strings towards -y."""
    m = m @ Matrix.Diagonal((GUITAR, GUITAR * 0.86, GUITAR, 1))

    def put(c, mat, col=None, **k):
        b.add(c.xf(m), mat, col, **k)
    half = [(p.x, p.y) for p in smooth_path([(x, w, 0) for x, w in BODY], 5)]
    half = [(x, max(w, 0.0)) for x, w in half]
    d = 0.040
    ring = [Vector((x, 0, w)) for x, w in half] + [Vector((x, 0, -w)) for x, w in half[-2:0:-1]]
    n = len(ring)
    # sides, then the two boards let into them with a pale binding round the edge
    put(grid(lambda s, t: ring[int(round(s * n)) % n] + Vector((0, d * (2 * t - 1), 0)), n, 2).outward(), 'guitar_side', lm=0.5)
    put(_sheet(half, -d - 0.0004, True), 'guitar_top')
    put(_sheet(half, d + 0.0004, False), 'guitar_side')
    for y in (-d, d):
        put(tube([p + Vector((0, y, 0)) for p in ring], 0.0030, 6, closed=True), 'guitar_binding', lm=0.3)
    hole = 0.055
    for r0, r1, y, mat in ((0.0, 0.037, 0.0012, 'guitar_dark'), (0.0365, 0.0400, 0.0018, 'guitar_binding'), (0.0400, 0.0470, 0.0016, 'guitar_side'), (0.0470, 0.0495, 0.0018, 'guitar_binding')):
        put(grid(lambda s, t, r0=r0, r1=r1, y=y: (hole + (r0 + (r1 - r0) * t) * math.cos(6.2832 * s), -d - y, (r0 + (r1 - r0) * t) * math.sin(6.2832 * s)), 40, 1).facing((0, -1, 0)), mat, lm=0.4)
    # pick guard under the hole
    pg = [(0.060, -0.040), (0.020, -0.034), (-0.004, -0.020), (-0.030, -0.052), (-0.022, -0.082), (0.010, -0.088), (0.044, -0.070)]
    put(extrude([(p.x, p.y) for p in smooth_path([(x, z, 0) for x, z in pg], 4, True)], 0.0012, 0.0).at(y=-d - 0.0014), 'guitar_dark', lm=0.4)
    # bridge, saddle, pins
    put(pad(0.022, 0.010, 0.112, 0.004, 4).at(-0.088, -d - 0.004, -0.056), 'guitar_neck', lm=0.5)
    put(box(0.003, 0.006, 0.070, 0.001).at(-0.082, -d - 0.010, -0.035), 'guitar_binding', lm=0.3)
    # neck, fingerboard, frets, head
    neck = [(0.150, 0.0275), (0.30, 0.0245), (0.462, 0.0215)]

    def profile(s, t):
        x = 0.150 + 0.316 * s
        w = 0.0275 - 0.006 * s
        a = math.pi * t
        heel = max(0, 1 - (x - 0.150) / 0.055) ** 2
        return x, -d + 0.004 + math.sin(a) * (0.017 + 0.045 * heel), -w * math.cos(a)
    put(grid(profile, 16, 10).outward(), 'guitar_neck')
    put(box(0.385, 0.007, 0.051, 0.0015).at(0.274, -d - 0.0035, -0.0255), 'guitar_dark')
    for k in range(1, 15):
        x = 0.464 - 0.555 * (1 - 2 ** (-k / 12))
        put(box(0.0016, 0.002, 0.050, 0.0).at(x, -d - 0.0078, -0.025), 'guitar_fret', lm=0.2)
        if k in (3, 5, 7, 9, 12):
            put(ellipsoid(0.0032, 0.0008, 0.0032, 10, 4).at(x + 0.012, -d - 0.0072, 0), 'guitar_binding', lm=0.2)
    head = [(0.462, -0.022), (0.480, -0.032), (0.560, -0.036), (0.578, -0.028), (0.574, 0.0), (0.578, 0.028), (0.560, 0.036), (0.480, 0.032), (0.462, 0.022)]
    tilt = Matrix.Translation((0.462, -d, 0)) @ Matrix.Rotation(math.radians(13), 4, 'Z') @ Matrix.Translation((-0.462, d, 0))
    put(extrude(head, 0.014, 0.002).at(y=-d + 0.006).xf(tilt), 'guitar_neck')
    pegs = []
    for i in range(3):
        for s in (-1, 1):
            x, z = 0.492 + 0.027 * i, 0.021 * s
            put(tube([(x, -d - 0.004, z), (x, -d + 0.008, z)], 0.0032, 8).xf(tilt), 'steel', lm=0.2)
            put(tube([(x, -d + 0.006, z * 1.4), (x, -d + 0.006, z * 2.15)], 0.0022, 6).xf(tilt), 'steel', lm=0.2)
            put(ellipsoid(0.0075, 0.0040, 0.0055, 10, 6).at(x, -d + 0.006, z * 2.35).xf(tilt), 'guitar_binding', lm=0.2)
            pegs.append(tilt @ Vector((x, -d - 0.0015, z)))
    order = [0, 2, 4, 5, 3, 1]
    for k in range(6):
        z = -0.0185 + 0.0074 * k
        z2 = -0.026 + 0.0104 * k
        put(tube([Vector((-0.084, -d - 0.0130, z2)), Vector((0.463, -d - 0.0095, z)), pegs[order[k]]], 0.0007 + 0.00012 * k, 4, cap=False), 'guitar_string', lm=0.2)


def guitar_rest():
    """In its stand at the foot of the bed."""
    b = Builder('Prop_Guitar_Rest', (1.70, 0.455, 0), lm=0.8, default_visible=True)
    lean = Matrix.Translation((0, 0, 0.192 * GUITAR)) @ Matrix.Rotation(math.radians(-14), 4, 'X') @ Matrix.Rotation(math.radians(4), 4, 'Y') @ Matrix.Rotation(math.radians(-90), 4, 'Y')
    guitar(b, lean)
    floor_shade(b, 0.50)
    # the stand: a post behind the back, two feet to the front with a cradle, one to the rear
    w = 'wood_dark'
    hub = Vector((0.0, 0.118, 0.300))
    for s in (-1, 1):
        b.add(tube(smooth_path([hub, (s * 0.075, 0.070, 0.155), (s * 0.135, -0.055, 0.010)], 5), 0.0085, 10), w, lm=0.6)
        b.add(tube(smooth_path([(s * 0.100, 0.016, 0.082), (s * 0.100, -0.030, 0.062), (s * 0.100, -0.072, 0.058), (s * 0.100, -0.084, 0.082)], 4), 0.0065, 10), w, lm=0.4)
        b.add(tube([(s * 0.100, -0.020, 0.0665), (s * 0.100, -0.066, 0.0600)], 0.0098, 10), 'plastic_black', lm=0.3)
    b.add(tube(smooth_path([hub, (0, 0.140, 0.170), (0, 0.190, 0.010)], 5), 0.0085, 10), w, lm=0.6)
    b.add(tube([hub, (0, 0.128, 0.42)], 0.0075, 10), w, lm=0.6)
    b.add(tube([(-0.055, 0.112, 0.42), (0.055, 0.112, 0.42)], 0.0105, 10), 'plastic_black', lm=0.4)
    return b


def guitar_played():
    """In the player's frame: origin at the middle of the body, neck to the player's left."""
    b = Builder('Prop_Guitar', lm=0, default_visible=False)
    guitar(b, Matrix.Identity(4))
    return b


def fringe(b, pts, out, length, mat, seed=1, gap=0.026):
    """Knotted tassels along pts; out(i) is the way they leave the cloth."""
    rnd = random.Random(seed)
    run, last = gap / 2, pts[0]
    for i, p in enumerate(pts):
        run += (p - last).length; last = p
        if run < gap:
            continue
        run = 0.0
        d = (out(i) + Vector((rnd.uniform(-0.18, 0.18), rnd.uniform(-0.18, 0.18), 0))).normalized()
        b.add(tube([p - d * 0.004, p + d * 0.006, p + d * 0.013, p + d * 0.018], [0.0036, 0.0052, 0.0056, 0.0030], 6), mat, lm=0)
        a, c = d.orthogonal().normalized(), d.cross(d.orthogonal().normalized())
        turn = rnd.uniform(0, 6.28)
        for k in range(4):
            w = turn + k * math.pi / 2 + rnd.uniform(-0.4, 0.4)
            o = a * math.cos(w) + c * math.sin(w)
            l = length * rnd.uniform(0.82, 1.1)
            q = p + d * 0.015
            fall = Vector((0, 0, -0.10 * l))
            b.add(tube([q + o * 0.0015, q + d * l * 0.40 + o * 0.0052 + fall * 0.3, q + d * l + o * rnd.uniform(0.003, 0.009) + fall], [0.0022, 0.0027, 0.0013], 4), mat, lm=0)


# where the wearer sits, in the plan of the room (x, z of the browser's axes) and the way it faces; the
# blanket's own middle is AHEAD of that and UP over the seat
SEAT = dict(at=(1.05, -1.45), yaw=-56, ahead=0.05, up=0.5)


def _wearer(skin):
    """What the blanket falls on, as (vertices, faces): the body in its pile and cardigan, the legs, the bed."""
    na, nt = 96, 40
    an, hs = np.linspace(-math.pi, math.pi, na + 1), np.linspace(0.34, -0.60, nt)
    AA, HH = np.meshgrid(an, hs)
    d = np.stack([np.sin(AA).ravel(), np.zeros(AA.size), -np.cos(AA).ravel()], 1)
    R = sdf.cast(skin, np.stack([np.zeros(AA.size), HH.ravel(), np.zeros(AA.size)], 1), d, far=0.9, n=70).reshape(AA.shape)
    bare = R.copy()
    for _ in range(2):
        q = np.concatenate([R[:, -2:-1], R, R[:, 1:2]], 1); q = np.concatenate([q[:1], q, q[-1:]], 0)
        R = np.maximum(R, (q[1:-1, 1:-1] * 2 + q[:-2, 1:-1] + q[2:, 1:-1] + q[1:-1, :-2] + q[1:-1, 2:]) / 6)
    clothes = (0.022 + 0.044 * np.clip((0.20 - HH) / 0.12, 0, 1))      # snug at the neck, over the folds of the sleeves below
    body = grid(lambda s, t: ((lambda i, j: (math.sin(an[i]) * (R[j, i] + clothes[j, i]), math.cos(an[i]) * (R[j, i] + clothes[j, i]), hs[j]))(int(round(s * na)), int(round(t * (nt - 1))))), na, nt - 1).outward()
    legs = [tube([(x, -0.04, -0.46), (x, -0.14, -0.49), (x, -0.36, -0.575), (x, -0.40, -0.585)], [0.10, 0.155, 0.150, 0.09], 16) for x in (-0.184, 0.184)]
    y = math.radians(SEAT['yaw'])
    f, r = (math.sin(y), math.cos(y)), (math.cos(y), -math.sin(y))

    def plan(x, z):
        x, z = x - SEAT['at'][0], z - SEAT['at'][1]
        return x * r[0] + z * r[1], -(x * f[0] + z * f[1] - SEAT['ahead'])
    ring = [plan(x, z) for x, z in ((0.955, -2.80), (2.20, -2.80), (2.20, -0.93), (0.955, -0.93))]
    top = -SEAT['up']
    bed = ([(x, q, z) for z in (top - 0.40, top) for x, q in ring], [[4, 5, 6, 7], [0, 3, 2, 1]] + [[i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i] for i in range(4)])
    c = sum((Vector(p) for p in bed[0]), Vector()) / 8
    v = [Vector(p) for p in bed[0]]
    faces = [q if (v[q[1]] - v[q[0]]).cross(v[q[2]] - v[q[0]]).dot(v[q[0]] - c) > 0 else q[::-1] for q in bed[1]]
    return [cloth.solid([body]), cloth.solid([l.outward() for l in legs]), (np.array(bed[0], float), faces)], (an, hs, R + clothes, bare)


def blanket_worn():
    """In the wearer's frame: drawn up round the neck, its two edges held together before the chest from inside."""
    b = Builder('Prop_Blanket', lm=0, default_visible=False)
    skin = Figure(WEARS).posed(0.82, -0.42)
    under, (an, hs, R, bare) = _wearer(skin)

    def reach(a, y, R=R):
        a = (a + math.pi) % (2 * math.pi) - math.pi
        i, j = (a + math.pi) / (2 * math.pi) * (len(an) - 1), min(max((hs[0] - y) / (hs[0] - hs[-1]) * (len(hs) - 1), 0), len(hs) - 1.001)
        i0, j0 = min(int(i), len(an) - 2), int(j); p, q = i - i0, j - j0
        return float((R[j0, i0] * (1 - p) + R[j0, i0 + 1] * p) * (1 - q) + (R[j0 + 1, i0] * (1 - p) + R[j0 + 1, i0 + 1] * p) * q)
    A, L, nu, nv = math.radians(195), 0.78, 180, 48
    P = np.zeros((nv + 1, nu + 1, 3))
    slope = math.radians(63)
    held = 7                                                         # the row of the edge that the paw holds
    for i in range(nu + 1):
        a = whole = A * (2 * i / nu - 1)
        front = max(0.0, (abs(a) - math.radians(105)) / (A - math.radians(105)))
        turn = 0.5 - 0.5 * math.cos(math.pi * min(max((abs(a) - 1.2) / (math.pi - 1.2), 0), 1))
        lap = 0.026 * min(1, front * 2.5) * (1 if a > 0 else 0)
        # high at the nape, under the chin in front
        y0 = 0.262 - 0.060 * turn - 0.080 * front ** 1.3 + 0.007 * math.sin(a * 5 + 0.6)
        r0 = reach(a, y0, bare) + 0.018 - 0.026 * math.sin(min(abs(a), math.pi)) ** 2 + lap + 0.005 * math.sin(a * 8 + 1.1) + 0.004 * math.sin(a * 13 + 0.4)
        # a few deep folds from the shoulders and small ones between them, uneven as a gathered cloth falls
        full = 1.0 * math.sin(a * 7 + 0.8) + 0.55 * math.sin(a * 11.4 + 2.0) + 0.35 * math.sin(a * 18.3)
        for j in range(nv + 1):
            l = L * j / nv
            y = y0 - l * math.sin(slope)
            # one side is thrown over the other: the edge runs aslant from the chin, and below the paw the two part
            a = whole + front ** 1.3 * (0.10 + 0.42 * j / nv) - math.copysign(0.26 * front ** 1.5 * smooth(0.30, 0.95, j / nv), whole)
            r = max(r0 + l * math.cos(slope), reach(a, y) + 0.026 + lap) + 0.050 * smooth(0.04, 0.8, j / nv) * full
            P[j, i] = (math.sin(a) * r, math.cos(a) * r, y)
        if front > 0.55:
            # gathered towards the paw
            k = smooth(0.55, 1.0, front)
            for j in range(3, held + 6):
                w = k * math.exp(-((j - held) / 2.6) ** 2)
                P[j, i] += (np.array([-0.055, -(0.405 + lap), P[held, i][2]]) - P[j, i]) * np.array([0.5, 0.75, 0.25]) * w
    edge = lambda n: [*range(n), *range(nu + 1 - n, nu + 1)]
    pins = [(j * (nu + 1) + i, 1.0) for j in (0, 1) for i in range(nu + 1)] + [(j * (nu + 1) + i, 1.0) for j in range(held - 1, held + 2) for i in edge(5)]
    P = cloth.relax(cloth.drape('worn', P, under, pins, frames=130, mass=0.42, stiffness=14, bending=0.35, quality=10, dist=0.009), 2)
    # below the paw the two edges hang free: what the solver crumpled there is let fall
    ends = np.minimum(np.arange(nu + 1), np.arange(nu, -1, -1))
    free = np.clip((np.arange(nv + 1) - held - 5) / 12, 0, 1)[:, None] * np.clip((34 - ends) / 18, 0, 1)[None]
    P = P + (cloth.relax(P, 60) - P) * free[..., None]
    # where the two edges overlap, the outer one keeps its distance from the inner one all the way down
    m = 2 * (int(nu * (A - math.pi) / (2 * A)) + 16)
    inner, outer = P[:, :m].reshape(-1, 3), P[:, -m:].reshape(-1, 3)
    near = np.linalg.norm(outer[:, None] - inner[None], axis=2) < 0.045
    away = lambda q: np.hypot(q[:, 0], q[:, 1])
    push = np.maximum(np.where(near, away(inner)[None], 0).max(1) + 0.018 - away(outer), 0) * near.any(1)
    push = push.reshape(nv + 1, m)

    def blurred(q):
        q = np.pad(q, 1, mode='edge')
        return (q[:-2, 1:-1] + q[2:, 1:-1] + q[1:-1, :-2] + q[1:-1, 2:] + 2 * q[1:-1, 1:-1]) / 6
    for _ in range(14):
        push = np.maximum(push, blurred(push))
    for _ in range(10):
        push = blurred(push)
    push *= np.clip((np.arange(nv + 1) - 1) / 4, 0, 1)[:, None] * np.clip(np.arange(m) / 8, 0, 1)[None]
    P[:, -m:, :2] *= (1 + push / np.maximum(away(outer).reshape(nv + 1, m), 0.05))[..., None]
    P = cloth.relax(P, 1)
    N = cloth.normals(P)
    if N[2, nu // 2] @ np.array([0, 1, 0]) < 0:
        N = -N
    W = float(np.linalg.norm(np.diff(P[nv // 2], axis=0), axis=1).sum())
    side = lambda k: grid(lambda s, t: P[int(round(t * nv)), int(round(s * nu))] + N[int(round(t * nv)), int(round(s * nu))] * k, nu, nv, (W, L))
    out = side(0.0065)
    f = out.f[nu * 2 + nu // 2]
    out = out if out._area(f).y > 0 else out.flipped()
    back = side(-0.0065)
    back = back.flipped() if back._area(f).y > 0 else back
    b.add(out, 'throw'); b.add(back, 'throw')
    p = lambda j, i: Vector(P[j, i])
    # the upper edge is turned over into a soft collar that lies on the shoulders
    top, fold = (P[0] - P[2]) / np.linalg.norm(P[0] - P[2], axis=1, keepdims=True), 0.0135

    def collar(s, t):
        i = int(round(s * nu)); a = A * (2 * s - 1)
        end = 0.105 + 0.016 * math.sin(a * 3.1 + 0.5) + 0.008 * math.sin(a * 7.7)
        q = t * (end + math.pi * fold)
        if q < math.pi * fold:
            w = q / fold
            # from the inner cloth, so that no slit is left between the two
            return P[0, i] + N[1, i] * (fold * (1 - math.cos(w)) - 0.0075 * max(0.0, 1 - w / 0.7)) + top[i] * fold * math.sin(w)
        l = (q - math.pi * fold) / L * nv
        j = int(l); e = l - j
        c, n = P[j, i] * (1 - e) + P[j + 1, i] * e, N[j, i] * (1 - e) + N[j + 1, i] * e
        k = l / (end / L * nv)
        return c + n * (2 * fold + 0.007 * k + 0.009 * k * math.sin(a * 6.3 + 1.0) + 0.006 * k * math.sin(a * 13.0))
    roll = grid(collar, nu, 14, (W * 0.8, 0.105 + math.pi * fold))
    b.add(roll if roll._area(roll.f[nu * 11 + nu // 2]).y > 0 else roll.flipped(), 'throw')
    b.add(tube([Vector(collar(i / nu, 1.0)) for i in range(nu + 1)], 0.0075, 8), 'throw')
    for i in (0, nu):
        b.add(tube([p(j, i) for j in range(nv + 1)], 0.0085, 8), 'throw')
    b.add(tube([p(nv, i) for i in range(nu + 1)], 0.0085, 8), 'throw')
    hem = [p(nv, i).lerp(p(nv, i + 1), q / 3) for i in range(nu) for q in range(3)]
    down = [(p(nv, i) - p(nv - 1, i)).normalized() for i in range(nu + 1)]
    fringe(b, hem, lambda i: down[i // 3] * 0.8 + Vector((0, 0, -0.35)), 0.052, 'throw_yarn')
    return b


def notebook():
    """Open on the desk, a pencil in the fold."""
    b = Builder('Prop_Notebook', (1.600, -1.49, 0.0), -90, lm=0.7, default_visible=False)
    z = 0.74
    b.add(pad(0.262, 0.182, 0.007, 0.003, 4).at(0, 0, z), 'notebook_cover')
    for s in (-1, 1):
        def page(u, v, s=s):
            x = u * 0.122
            return s * (x + 0.001), (v - 0.5) * 0.170, z + 0.007 + 0.010 * math.sin(min(1, u * 1.35) * math.pi) ** 0.8 * (1 - 0.35 * u) + 0.004 * (1 - u)
        b.add(grid(page, 14, 6, (1, 1)).facing((0, 0, 1)), 'notebook_page', lm=1.0)
        b.add(box(0.120, 0.168, 0.0045, 0.001).at(s * 0.062, 0, z + 0.0068), 'paper', lm=0.4)
    for k in range(9):
        for s in (-1, 1):
            if s > 0 and k > 4:
                continue
            rnd = random.Random(k * 7 + s)
            l = rnd.uniform(0.055, 0.092)
            y = 0.062 - 0.0145 * k
            b.add(tube([(s * 0.062 - 0.048 + l * q / 12, y + 0.0016 * math.sin(q * 2.7 + k), z + 0.0172 - 0.0002 * q) for q in range(13)], 0.0007, 4), 'ink', lm=0.1)
    b.add(tube([(0.004, 0.088, z + 0.010), (0.003, 0.02, z + 0.0125), (0.006, -0.085, z + 0.0115), (0.012, -0.112, z + 0.0015)], 0.0016, 5), 'ribbon_red', lm=0.2)
    m = Matrix.Translation((0.070, -0.022, z + 0.0225)) @ Matrix.Rotation(math.radians(38), 4, 'Z') @ Matrix.Rotation(math.radians(90), 4, 'Y')
    b.add(tube([(0, 0, -0.062), (0, 0, 0.050)], 0.0036, 6).xf(m), 'pencil', lm=0.3)
    b.add(lathe([(0.0036, 0.0), (0.0009, 0.013), (0, 0.016)], 8).at(z=0.050).xf(m), 'guitar_top', lm=0.2)
    return b
