"""The face: a soft plate in the opening of the hood, bead eyes and an embroidered mouth."""
import math

import numpy as np

from kit.figure import Piece, mesh_normals, oriented, quad_grid, revolve_patch, unit


BEAD = 0.42                             # how far an eye stands out, as a share of its radius: more shows past the cheek from aside


def plate(fig):
    def fn(r, a):
        x, y = fig.on_rim(a, r * 1.22)
        return np.stack([x, y, fig.face_z(x, y)], 1)
    v, f = revolve_patch(fn, 28, 88)
    n = mesh_normals(v, f)
    n = np.where(n[:, 2:3] < 0, -n, n)
    return Piece('Face', 'face', v, oriented(v, f, n), n, v[:, :2], np.zeros((len(v), 3)))


def lining(fig):
    """The turned-in hem of the hood: from its edge back under it and down to the plate, so that a look
    from aside finds cloth between hood and face and not the room, and one from the front no line."""
    nu, nv = 120, 4
    a = np.linspace(0, 2 * np.pi, nu + 1)
    rows = []
    for t in np.linspace(0, 1, nv + 1):
        x, y = fig.on_rim(a, 0.964 + 0.048 * t)
        z = fig.skin_z(x, y) + 0.008
        rows.append(np.stack([x, y, z + (fig.face_z(x, y) - 0.004 - z) * t], 1))
    v = np.concatenate(rows)
    f = quad_grid(nu, nv)
    n = mesh_normals(v, f)
    n = np.where((n[:, :1] * v[:, :1] + n[:, 1:2] * (v[:, 1:2] - fig.s['face']['y'])) > 0, -n, n)
    return Piece('Hood_Hem', 'hem', v, oriented(v, f, n), n, v[:, :2], np.zeros((len(v), 3)))


def surface(fig, x, y):
    """Point and outward normal of the plate."""
    e = 0.004
    x, y = np.atleast_1d(np.asarray(x, float)), np.atleast_1d(np.asarray(y, float))
    z = fig.face_z(x, y)
    n = unit(np.stack([-(fig.face_z(x + e, y) - fig.face_z(x - e, y)) / (2 * e), -(fig.face_z(x, y + e) - fig.face_z(x, y - e)) / (2 * e), np.ones_like(x)], 1))
    return np.stack([x, y, z], 1), n


def eyes(fig):
    X, Y, R = fig.s['face']['eye']
    out = []
    for k, sg in (('L', 1), ('R', -1)):
        p, n = surface(fig, X * sg, Y)
        p, n = p[0], n[0]
        t = unit(np.cross([0.0, 1, 0], n)); b = np.cross(n, t)

        def dome(r, a, lift=0.0, top=1.0):
            q = r * math.pi / 2 * top
            s = np.sin(q)
            return p + (t * (np.cos(a) * s)[:, None] + b * (np.sin(a) * s * 1.05)[:, None]) * R + n * (np.cos(q) * R * BEAD + lift - 0.002)[:, None]
        v, f = revolve_patch(dome, 12, 36)
        m = mesh_normals(v, f)
        out.append(Piece(f'Eye_{k}', 'eye', v, oriented(v, f, m * np.sign((m @ n))[:, None]), m * np.sign(m @ n)[:, None], v[:, :2]))
        # the window it reflects, up and to the light's side on both
        def spark(r, a):
            x, y = 0.30 + 0.24 * r * np.cos(a), 0.36 + 0.27 * r * np.sin(a)
            h = np.sqrt(np.maximum(1 - x * x - (y / 1.05) ** 2, 0.05)) * BEAD
            return p + (t * x[:, None] + b * y[:, None]) * R + n * (h * R - 0.002 + 0.0008)[:, None]
        v, f = revolve_patch(spark, 3, 20)
        m = np.tile(n, (len(v), 1))
        rr = np.concatenate([[0.0], np.repeat(np.arange(1, 4) / 3, 20)])
        out.append(Piece(f'Eye_{k}_Highlight', 'eye_highlight', v, oriented(v, f, m), m, np.stack([rr, rr * 0], 1)))
    return out


def mouth(fig):
    Y, W, sag = fig.s['face']['mouth']
    nu, nv = 40, 10
    u = np.linspace(-1, 1, nu + 1)
    x, y = u * W / 2, Y + sag * (np.abs(u) ** 2.2 - 0.5)
    p, n = surface(fig, x, y)
    T = unit(np.gradient(p, axis=0)); B = np.cross(n, T)
    r = 0.0040 * np.sqrt(np.maximum(1 - np.abs(u) ** 12, 0.02))
    a = np.linspace(0, 2 * np.pi, nv + 1)
    v = np.concatenate([p + n * (0.0012 + np.sin(q) * r * 0.8)[:, None] + B * (np.cos(q) * r)[:, None] for q in a])
    f = quad_grid(nu, nv)
    m = unit(np.concatenate([n * np.sin(q) + B * np.cos(q) for q in a]))
    return [Piece('Mouth', 'mouth', v, oriented(v, f, m), m, v[:, :2])]
