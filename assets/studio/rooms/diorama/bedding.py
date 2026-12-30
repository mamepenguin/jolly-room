"""What lies on the bed: the quilt on the made bed, the quilt over a sleeper, the wool throw. All of it is
simulated cloth; the stuffing, the piping and the folds of the throw are put on what the solver gives."""
import importlib
import math

import numpy as np
from mathutils import Vector

from kit import cloth, sdf
from kit.figure import Figure
from kit.geo import Builder, Chunk, aside, fbm, tube
from . import furniture as F
from .cozy import fringe

SLEEPS = importlib.import_module('figures.jolly').spec()       # whose body the quilt falls over
STITCH = 0.115                       # the quilt's squares; the texture holds four by four of them
TOP = 0.540                          # of the mattress
# where the sleeper's own origin comes to lie in the bed's frame, its scale and how it holds its arms; and of the quilt
# over it, where it is turned back and how high its held end starts
SLEEPER = dict(x=-0.005, y=0.320, z=0.791, scale=0.65, arms=(0.0, -0.24), turn=0.480, chin=1.06)
# The one that the light maps and the layout are made over. The quilt and the sheet take their charts from it: laid out over
# SLEEPER, the room and all its furniture would have to be baked again.
MARKED = dict(x=-0.005, y=0.050, z=0.884, scale=0.95, arms=(0.0, -0.24), turn=0.285, chin=1.30)


def _bed():
    return cloth.solid([c for c, *_ in F.bed().items + F.bed_sheet('', True).items])


def _start(W, L, nu, nv, wall, foot, turn, z, rise=0.0):
    """The quilt held flat above the bed, its top end already turned back at y = turn, its foot on the
    mattress and climbing to the rest within `rise` metres."""
    P = np.zeros((nv + 1, nu + 1, 3))
    r = 0.030
    low = TOP + 0.022
    slope = math.hypot(rise, z - low) if rise else 0.0
    for j in range(nv + 1):
        v = L * j / nv - slope
        if v < 0:
            q = 1 + v / slope
            for i in range(nu + 1):
                P[j, i] = (wall - W * i / nu, foot + rise * q, low + (z - low) * q)
            continue
        foot2 = foot + rise
        flat = turn - foot2
        if v < flat:
            y, h = foot2 + v, 0.0
        elif v < flat + math.pi * r:
            a = (v - flat) / r
            y, h = turn + r * math.sin(a), r * (1 - math.cos(a))
        else:
            y, h = turn - (v - flat - math.pi * r), 2 * r
        for i in range(nu + 1):
            u = W * i / nu
            P[j, i] = (wall - u, y, z + h + 0.006 * fbm((u * 6, v * 6, 4), 2))
    return P


def _quilt(name, P, W, L, turned, visible, loft=0.013, ease=2):
    """Outer cloth, lining where it is turned back, piping round the rim. P: the grid at rest."""
    nv, nu = P.shape[0] - 1, P.shape[1] - 1
    P = cloth.relax(P, ease)
    # where it hangs the filling sinks and the cloth is drawn smooth
    flat = np.clip((np.abs(cloth.normals(cloth.relax(P, 10))[..., 2]) - 0.25) / 0.45, 0, 1)[..., None]
    P = P * flat + cloth.relax(P, 7) * (1 - flat)
    # what is turned back lies on the quilt, not in it
    row = lambda m: int(nv * (1 - m * turned / L))
    if not visible:
        P = cloth.settle(P, np.s_[row(2.6):row(1.12)], np.s_[row(0.98):], 0.022, k=0.95)
    P = cloth.apart(P, np.s_[row(2.6):row(1.12)], np.s_[row(0.88):], 0.026 if turned and visible else 0.0)
    N = cloth.normals(P)
    if N[nv // 3, nu // 3, 2] < 0:
        N = -N
    U, V = np.meshgrid(np.linspace(0, W, nu + 1), np.linspace(0, L, nv + 1))
    puff = (np.abs(np.sin(math.pi * U / STITCH)) * np.abs(np.sin(math.pi * V / STITCH))) ** 0.45 * (0.45 + 0.55 * flat[..., 0])
    rim = np.clip(np.minimum(np.minimum(U, W - U), np.minimum(V, L - V)) / 0.035, 0, 1) ** 0.5
    # under the part that is turned back the filling is pressed flat
    puff = puff * (1 - 0.8 * np.clip((V - (L - 2 * turned - 0.10)) / 0.05, 0, 1))
    out = P + N * ((0.004 + loft * puff) * rim + 0.007)[..., None]
    lin = P - N * ((0.002 + 0.009 * puff) * rim + 0.004)[..., None]
    b = Builder(name, (F.BED['x'], F.BED['y'], 0), lm=1.2, default_visible=visible)

    def face(A, j0, j1):
        f, uv = [], []
        for j in range(j0, j1):
            for i in range(nu):
                a = (j - j0) * (nu + 1) + i
                f.append([a, a + 1, a + nu + 2, a + nu + 1])
                uv.append([(U[q, p], V[q, p]) for q, p in ((j, i), (j, i + 1), (j + 1, i + 1), (j + 1, i))])
        return Chunk([Vector(p) for p in A[j0:j1 + 1].reshape(-1, 3)], f, uv)
    up = face(out, 0, nv)
    b.add((up if up._area(up.f[nu * (nv // 3) + nu // 3]).z > 0 else up.flipped()).as_sheet(), 'duvet_blue')
    j0 = max(0, int(nv * (1 - (turned + 0.10) / L)))
    lo = face(lin, j0, nv)
    b.add((lo if lo._area(lo.f[(nv - j0 - 4) * nu + nu // 3]).z > 0 else lo.flipped()).as_sheet(), 'duvet_light')
    ring = [P[0, i] for i in range(0, nu + 1)] + [P[j, nu] for j in range(1, nv + 1)] + [P[nv, i] for i in range(nu - 1, -1, -1)] + [P[j, 0] for j in range(nv - 1, 0, -1)]
    b.add(tube([Vector(p) for p in ring], 0.0088, 8, closed=True), 'duvet_light', lm=0.35)
    return b


HOW = dict(mass=0.5, stiffness=14, bending=6.0, quality=7, dist=0.011)


def _tucked(P, nu):
    """The foot of the quilt is held where it lies on the mattress."""
    return [(j * (nu + 1) + i, 1.0) for j in (0, 1) for i in range(nu + 1) if P[0, i, 0] > -0.56]


def duvet_day():
    """A made bed: turned back at the pillow, hanging on the open side."""
    W, L, nu, nv = 1.66, 1.74, 92, 96
    P = _start(W, L, nu, nv, 0.600, -0.948, 0.440, TOP + 0.024)
    pins = [(j * (nu + 1) + i, 1.0) for j in range(nv + 1) for i in (0, 1)] + _tucked(P, nu)
    return _quilt('Prop_Duvet_Day', cloth.drape('day', P, [_bed()], pins, frames=70, **HOW), W, L, 0.25, True, ease=4)


def _parts(fig):
    """Points all over the solid parts the figure always wears: a beak, feet."""
    at = [np.zeros((0, 3))]
    for path in fig.s['extras']:
        module, name = path.split(':')
        for piece in getattr(importlib.import_module(module), name)(fig):
            a, b, c = np.moveaxis(piece.v[piece.triangles()], 1, 0)
            at += [a, b, c, (a + b) / 2, (b + c) / 2, (c + a) / 2, (a + b + c) / 3]
    return np.concatenate(at)


def _sleeper(S):
    """The figure on its back as a height over the mattress, a grid of quads."""
    fig = Figure(SLEEPS)
    d = 0.02
    xs, ys = np.arange(-0.60, 0.601, d), np.arange(-0.80, 0.901, d)
    X, Y = np.meshgrid(xs, ys)
    o = np.stack([(X.ravel() - S['x']) / S['scale'], (Y.ravel() - S['y']) / S['scale'], np.full(X.size, -0.2)], 1)
    z = sdf.cast(fig.posed(*S['arms']), o, np.tile([0.0, 0, 1], (len(o), 1)), far=0.75, n=60).reshape(X.shape)
    # room for the pile, for clothes, and for a breath
    Z = np.where(z > 0, S['z'] + S['scale'] * (z - 0.2) + 0.050, TOP - 0.03)
    n, m = Z.shape
    p = _parts(fig) * S['scale'] + [S['x'], S['y'], S['z']]
    i, j = np.rint((p[:, 0] - xs[0]) / d).astype(int), np.rint((p[:, 1] - ys[0]) / d).astype(int)
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            np.maximum.at(Z, (np.clip(j + a, 0, n - 1), np.clip(i + b, 0, m - 1)), p[:, 2] + 0.030)
    return np.stack([X, Y, Z], -1).reshape(-1, 3), [[j * m + i, j * m + i + 1, (j + 1) * m + i + 1, (j + 1) * m + i] for j in range(n - 1) for i in range(m - 1)]


def back(x, y, S=SLEEPER):
    """How high over the bed's frame the sleeper's back is at (x, y); inf beside it."""
    Y = (y - S['y']) / S['scale']
    rows = sorted((p[0], p[1], p[2]) for p in SLEEPS['body'])
    if not rows[0][0] < Y < rows[-1][0]:
        return math.inf
    lo, hi = next((a, b) for a, b in zip(rows, rows[1:]) if a[0] <= Y <= b[0])
    t = (Y - lo[0]) / (hi[0] - lo[0])
    # half the pile is pressed flat
    w, d = ((lo[i] + (hi[i] - lo[i]) * t) * S['scale'] + 0.016 for i in (1, 2))
    q = abs(x - S['x']) / w
    return S['z'] - d * math.sqrt(1 - q * q) if q < 1 else math.inf


def _quilt_over(S):
    W, L, nu, nv = 1.88, 1.97, 102, 106
    P = _start(W, L, nu, nv, 0.800, -0.948, S['turn'], S['chin'], 0.42)
    return _quilt('Prop_Duvet_Sleep', cloth.drape('sleep', P, [_bed(), _sleeper(S)], _tucked(P, nu), frames=100, **{**HOW, 'bending': 14.0}), W, L, 0.24, False, 0.021, 7)


def duvet_sleep():
    """The quilt over a sleeper, from the feet to the chin."""
    with aside():
        marked = _quilt_over(MARKED)
    # the piping's picture says how far along the rim each of its points is, and studio/quilt.js ties it there by that
    return marked.reshaped(_quilt_over(SLEEPER), uv_too=lambda c: not c.sheet)


def sheet_sleep():
    """The mattress and the pillow of the night, pressed in by the sleeper's head."""
    with aside():
        marked = F.bed_sheet('Prop_Sheet_Sleep', False, lambda x, y: back(x, y, MARKED))
    return marked.reshaped(F.bed_sheet('Prop_Sheet_Sleep', False, back))


def throw():
    """Folded in three over the foot of the bed."""
    W, L, nu, nv = 0.92, 0.88, 36, 40
    P = np.zeros((nv + 1, nu + 1, 3))
    for j in range(nv + 1):
        for i in range(nu + 1):
            u, v = W * i / nu, L * j / nv
            P[j, i] = (W / 2 - u + 0.03 * v, -0.60 - v + 0.02 * u, TOP + 0.050 + 0.004 * fbm((u * 7, v * 7, 2), 2))
    day = duvet_day()
    quilt = cloth.solid([day.items[0][0]])
    pins = [(j * (nu + 1) + i, 1.0) for j in (0, 1) for i in range(nu + 1)]
    R = cloth.relax(cloth.drape('throw', P, [_bed(), quilt], pins, frames=70, mass=0.6, stiffness=14, bending=5.0, quality=7, dist=0.008), 2)
    N = cloth.normals(R)
    if N[4, nu // 2, 2] < 0:
        N = -N
    b = Builder('Prop_Blanket_Folded', (F.BED['x'], F.BED['y'], 0), lm=0.8, default_visible=True)
    th = 0.0135
    # one strip, folded back on itself at either side
    path = []                                        # (position across 0..1, height in layers, metres along)
    n = 18
    for k in range(3):
        xs = [i / n for i in range(n + 1)] if k % 2 else [1 - i / n for i in range(n + 1)]
        path += [(x, k + 0.5) for x in xs]
        if k < 2:
            e, s = (0.0, -1) if k % 2 == 0 else (1.0, 1)
            path += [(e + s * 0.55 * th / W * math.sin(a), k + 1 - 0.5 * math.cos(a)) for a in (math.pi * q / 5 for q in range(1, 5))]
    m = len(path)

    def at(q, j, half):
        x, h = q
        i = min(max(x, 0), 1) * nu
        i0 = min(int(i), nu - 1); p = i - i0
        c, nn = R[j, i0] * (1 - p) + R[j, i0 + 1] * p, N[j, i0] * (1 - p) + N[j, i0 + 1] * p
        side = (R[j, 1] - R[j, 0]) / np.linalg.norm(R[j, 1] - R[j, 0])
        return Vector(c + nn * (h * th + half) + side * (x - min(max(x, 0), 1)) * W)
    run = [0.0]
    for a, c in zip(path, path[1:]):
        run.append(run[-1] + math.hypot((c[0] - a[0]) * W, (c[1] - a[1]) * th))
    v, f, uv = [], [], []
    for j in range(nv + 1):
        for k in range(m):
            v.append(at(path[k], j, 0.0))
    for j in range(nv):
        for k in range(m - 1):
            a = j * m + k
            f.append([a, a + 1, a + m + 1, a + m]); uv.append([(run[k], L * j / nv), (run[k + 1], L * j / nv), (run[k + 1], L * (j + 1) / nv), (run[k], L * (j + 1) / nv)])
    g = Chunk(v, f, uv)
    top = g.f[(m - 1) * 3 + (m - 1) - n // 2]
    up = g._area(top).z > 0
    # the strip turns over at each fold: up to the end of the first, the side to be seen is the other one
    for under in (True, False):
        keep = [i for i in range(len(f)) if (i % (m - 1) < n + 5) == under]
        c = Chunk(v, [f[i] for i in keep], [uv[i] for i in keep]).only(lambda _: True)
        b.add((c if up != under else c.flipped()).as_sheet(), 'throw')
    for j in (0, nv):
        b.add(tube([v[j * m + k] + Vector((0, 0, 0)) for k in range(m)], 0.0062, 6), 'throw', lm=0.5)
    end = [v[nv * m + k] for k in range(m)]
    fine = [end[k].lerp(end[k + 1], q / 4) for k in range(m - 1) for q in range(4)]
    fringe(b, fine, lambda i: Vector((0, -0.12, -1)), 0.055, 'throw_yarn', 3)
    return b
