"""Things a figure wears for a time."""
import math

import numpy as np

from kit import face, sdf
from kit.figure import Piece, mesh_normals, oriented, quad_grid, unit


def tube(pts, radius, nv=10, squash=1.0, closed=False, up=(0, 0, 1)):
    """radius: a number or one per point. squash flattens it along the second axis."""
    p = np.asarray(pts, float); n = len(p)
    r = np.broadcast_to(np.asarray(radius, float), (n,))
    T = unit(np.roll(p, -1, 0) - np.roll(p, 1, 0)) if closed else unit(np.gradient(p, axis=0))
    A = unit(np.cross(T, np.tile(np.array(up, float), (n, 1)))); B = np.cross(T, A)
    a = np.arange(nv + 1) * 2 * np.pi / nv
    d = [A * math.cos(q) + B * math.sin(q) * squash for q in a]
    v = np.stack([p + x * r[:, None] for x in d]).reshape(-1, 3)
    m = unit(np.stack([A * math.cos(q) + B * math.sin(q) / squash for q in a]).reshape(-1, 3))
    f = []
    for j in range(nv):
        for i in range(n if closed else n - 1):
            k = (i + 1) % n
            f.append([j * n + i, j * n + k, (j + 1) * n + k, (j + 1) * n + i])
    if not closed:
        for e, s in ((0, -1), (n - 1, 1)):
            b = len(v)
            v = np.concatenate([v, p[e:e + 1] + T[e] * r[e] * 0.35 * s]); m = np.concatenate([m, T[e:e + 1] * s])
            f += [[j * n + e, (j + 1) * n + e, b] for j in range(nv)]
    return v, oriented(v, f, m), m


def sunglasses(fig):
    X, Y, R = fig.s['face']['eye']
    out = []
    lift = 0.030
    Y += 0.020                                                       # high enough to leave the smile its own place
    front = float(face.surface(fig, 0.0, Y)[0][0, 2]) + lift
    wrap = lambda x: front - 0.42 * np.abs(x) ** 2.0                 # the front follows the face round
    hw, hh = 0.095, 0.055

    def outline(sg, k, n=56):
        a = np.arange(n) * 2 * np.pi / n
        c, s = np.cos(a), np.sin(a)
        q = (np.abs(c) ** 2.9 + np.abs(s) ** 2.9) ** (-1 / 2.9)
        x, y = q * c * hw * k, q * s * hh * k
        x = x * (1 + 0.13 * y / hh) + 0.012 * (y / hh)               # wider and swept out at the brow
        y = np.where(y > 0, y * 0.90, y)
        X0 = 0.118
        return np.stack([(X0 + x) * sg, Y + 0.004 + y - 0.10 * x * (y > 0) * 0, wrap(X0 + x)], 1)
    for k, sg in (('L', 1), ('R', -1)):
        ring = outline(sg, 1.0)
        v, f, m = tube(ring, 0.0100, 10, 1.25, True)
        out.append(Piece(f'Sunglasses_Rim_{k}', 'frame', v, f, m, v[:, :2]))
        n = len(ring)
        rows = [outline(sg, r, n) for r in np.linspace(1, 0.001, 9)]
        v = np.concatenate(rows); v[:, 2] += np.repeat(0.006 * (1 - np.linspace(1, 0, 9) ** 2), n)
        f = [[j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i] for j in range(8) for i in range(n)]
        m = mesh_normals(v, f); m = np.where(m[:, 2:3] < 0, -m, m)
        out.append(Piece(f'Sunglasses_Lens_{k}', 'lens', v, oriented(v, f, m), m, v[:, :2]))
        # temple: over the rim of the hood and back along the side of the head, sinking into the pile
        x0, y0 = 0.118 + hw * 1.07, Y + 0.024
        z = np.linspace(0.205, 0.02, 9)
        o = np.stack([z * 0, z * 0 + y0, z], 1)
        q = np.stack([sdf.cast(fig.skin, o, np.tile([1.0, 0, 0], (len(z), 1)), far=0.6, n=70), o[:, 1], z], 1)
        q += sdf.normals(fig.skin, q) * np.linspace(0.026, 0.004, len(z))[:, None]
        p = np.concatenate([[[x0, y0, float(wrap(np.array([x0]))[0])]], q])
        at = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
        s = np.linspace(0, at[-1], 26)
        p = np.stack([sdf.pchip(at, p[:, 0], s) * sg, sdf.pchip(at, p[:, 1], s), sdf.pchip(at, p[:, 2], s)], 1)
        v, f, m = tube(p, np.linspace(0.0085, 0.007, 26), 8, 1.4)
        out.append(Piece(f'Sunglasses_Temple_{k}', 'frame', v, f, m, v[:, :2]))
    x = np.linspace(-0.030, 0.030, 12)
    p = np.stack([x, Y + 0.014 + 0.007 * np.cos(x / 0.030 * math.pi / 2), np.full(12, front + 0.001)], 1)
    v, f, m = tube(p, 0.0075, 8, 1.2)
    out.append(Piece('Sunglasses_Bridge', 'frame', v, f, m, v[:, :2]))
    return out


def turned(profile, centre, axis, nu=40):
    """A lathe round axis: profile of (radius, height along it), the outside to the right of its way up."""
    ax = unit(np.array(axis, float)); s = unit(np.cross(ax, [0.0, 0, 1])); t = np.cross(ax, s)
    pr = np.array(profile, float)
    a = np.linspace(0, 2 * np.pi, nu + 1)
    v = np.concatenate([np.array(centre) + ax * h + (s * np.cos(a)[:, None] + t * np.sin(a)[:, None]) * r for r, h in pr])
    f = quad_grid(nu, len(pr) - 1)
    g = np.gradient(pr, axis=0)
    m = np.concatenate([unit(s * np.cos(a)[:, None] * dh + t * np.sin(a)[:, None] * dh - ax * dr) for dr, dh in g])
    return v, oriented(v, f, m), m


def headphones(fig):
    """Big soft cups over the fur at the sides of the head; the band leans forward to clear a pair of ears."""
    out = []
    y, z = 0.375, 0.006
    x = float(np.interp(y, *zip(*[(r[0], r[1]) for r in fig.s['body'][::-1]]))) + 0.034
    top = fig.s['body'][0][0] + 0.058
    lean = 0.082 if fig.s['ears'] else 0.0
    a = np.linspace(0, math.pi, 72)
    c, s = np.cos(a), np.sin(a)
    q = (np.abs(c) ** 2.25 + np.abs(s) ** 2.25) ** (-1 / 2.25)
    arc = np.stack([q * c * (x + 0.046), y + 0.02 + q * s * (top - y - 0.02), z + lean * s ** 0.8], 1)
    v, f, m = tube(arc, 0.027, 14, 0.42, up=(0, 0, 1))
    out.append(Piece('Headphones_Band', 'headband', v, f, m, v[:, :2]))
    # the pad swells out of the band and runs out in it again
    n = 60
    at = np.linspace(9, 62, n)
    line = np.stack([np.interp(at, np.arange(72), arc[:, i]) for i in range(3)], 1)
    swell = np.sin(np.linspace(0, math.pi, n)) ** 0.45
    inner = line * np.stack([1 - 0.030 * swell, np.ones(n), np.ones(n)], 1) - np.stack([np.zeros(n), 0.013 * swell, np.zeros(n)], 1)
    v, f, m = tube(inner, 0.016 + 0.0155 * swell, 14, 0.55)
    out.append(Piece('Headphones_Pad', 'cushion', v, f, m, v[:, :2]))
    k0 = 1.18
    for k, sg in (('L', 1), ('R', -1)):
        o = (sg * x, y, z)
        ring = lambda pr: turned([(r * k0, h * k0) for r, h in pr], o, (sg, 0, 0), 48)
        v, f, m = ring([(0.0, 0.064), (0.040, 0.064), (0.052, 0.061), (0.060, 0.054), (0.067, 0.043), (0.076, 0.035), (0.080, 0.026), (0.080, 0.016)][::-1])
        out.append(Piece(f'Headphones_Cup_{k}', 'headshell', v, f, m, v[:, 1:]))
        v, f, m = ring([(0.0580, 0.0580), (0.0565, 0.0625), (0.0520, 0.0655), (0.0470, 0.0660), (0.0440, 0.0640)])
        out.append(Piece(f'Headphones_Ring_{k}', 'headring', v, f, m, v[:, 1:]))
        v, f, m = ring([(0.074, 0.022), (0.086, 0.018), (0.093, 0.008), (0.094, -0.006), (0.088, -0.020), (0.074, -0.028), (0.050, -0.022)][::-1])
        out.append(Piece(f'Headphones_Cushion_{k}', 'cushion', v, f, m, v[:, 1:]))
    return out


def glasses(fig):
    """Round wire frames without glass, their temples running back into the fur or a hood.
    spec['glasses'] = (the middle of a rim, its radius); without it they sit round the eyes."""
    X, Y, R = fig.s['face']['eye']
    out = []
    cx, ring = fig.s.get('glasses', (X + 0.016, 0.087))
    front = float(face.surface(fig, 0.0, Y)[0][0, 2]) + 0.040
    wrap = lambda x: front - 0.55 * np.maximum(np.abs(x) - 0.04, 0) ** 2.0
    a = np.arange(56) * 2 * np.pi / 56
    for k, sg in (('L', 1), ('R', -1)):
        x, y = cx + ring * np.cos(a), Y - 0.004 + ring * np.sin(a)
        v, f, m = tube(np.stack([x * sg, y, wrap(x)], 1), 0.0072, 10, 1.0, True)
        out.append(Piece(f'Glasses_Rim_{k}', 'frame', v, f, m, v[:, :2]))
        x0, y0 = cx + ring - 0.004, Y + 0.012
        x1 = fig.s['face']['hx'] * (fig.s.get('plush', {}).get('hood') or 1.1) + 0.012
        z0 = float(wrap(np.array([x0]))[0])
        z1 = float(sdf.cast(fig.skin, np.array([[x1 * sg, y0, 0.0]]), np.array([[0.0, 0, 1]]), far=0.6)[0])
        s = np.linspace(0, 1, 20)
        p = np.stack([(x0 + (x1 - x0) * np.sin(s * np.pi / 2)) * sg, y0 + 0.004 * s, z0 + (z1 - 0.01 - z0) * s ** 1.6], 1)
        v, f, m = tube(p, 0.0068, 8, 1.3)
        out.append(Piece(f'Glasses_Temple_{k}', 'frame', v, f, m, v[:, :2]))
    x = np.linspace(-(cx - ring) - 0.004, cx - ring + 0.004, 16)
    p = np.stack([x, Y + 0.012 + 0.016 * np.cos(x / x[-1] * math.pi / 2), np.full(16, front + 0.001)], 1)
    v, f, m = tube(p, 0.0062, 8, 1.0)
    out.append(Piece('Glasses_Bridge', 'frame', v, f, m, v[:, :2]))
    return out
