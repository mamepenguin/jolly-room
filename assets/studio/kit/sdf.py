"""Bodies as implicit surfaces: a stack of cross-sections, limbs and ears blended into one skin.

Axes are the character's own and glTF's: x to its left, y up, z to its front. Every function takes
points (n, 3) and returns about the distance to the surface, negative inside.
"""
import numpy as np


def pchip(x, y, q):
    """Monotone cubic through (x, y), x increasing: no bumps between the given sections."""
    x, y, q = np.asarray(x, float), np.asarray(y, float), np.clip(q, x[0], x[-1])
    h, d = np.diff(x), np.diff(y) / np.diff(x)
    m = np.zeros_like(y)
    w1, w2 = 2 * h[1:] + h[:-1], h[1:] + 2 * h[:-1]
    ok = d[:-1] * d[1:] > 0
    with np.errstate(divide='ignore', invalid='ignore'):
        m[1:-1] = np.where(ok, (w1 + w2) / (w1 / d[:-1] + w2 / d[1:]), 0)
    m[0], m[-1] = d[0], d[-1]
    i = np.clip(np.searchsorted(x, q) - 1, 0, len(h) - 1)
    t = (q - x[i]) / h[i]
    return ((2 * t ** 3 - 3 * t ** 2 + 1) * y[i] + (t ** 3 - 2 * t ** 2 + t) * h[i] * m[i]
            + (-2 * t ** 3 + 3 * t ** 2) * y[i + 1] + (t ** 3 - t ** 2) * h[i] * m[i + 1])


def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def smax(a, b, k):
    return -smin(-a, -b, k)


def stack(p, rows, square=2.0, x=0.0):
    """rows: (y, half width, half depth, z of the middle), top to bottom; the ends close to a point."""
    r = np.array(rows, float)[::-1]
    w, d, z = (pchip(r[:, 0], r[:, i], p[:, 1]) for i in (1, 2, 3))
    w, d = np.maximum(w, 1e-3), np.maximum(d, 1e-3)
    q = (np.abs((p[:, 0] - x) / w) ** square + np.abs((p[:, 2] - z) / d) ** square) ** (1 / square)
    f = (q - 1) * np.minimum(w, d)
    return np.maximum(f, np.maximum(p[:, 1] - r[-1, 0], r[0, 0] - p[:, 1]))


def round_cone(p, a, b, ra, rb):
    a, b = np.array(a, float), np.array(b, float)
    ba, pa = b - a, p - a
    l2 = ba @ ba
    t = np.clip(pa @ ba / l2, 0, 1)
    return np.linalg.norm(pa - t[:, None] * ba, axis=1) - (ra + (rb - ra) * t)


def chain(p, balls, k=0.02):
    """balls: (x, y, z, radius) joined by cones."""
    f = None
    for a, b in zip(balls, balls[1:]):
        g = round_cone(p, a[:3], b[:3], a[3], b[3])
        f = g if f is None else smin(f, g, k)
    return f


def ellipsoid(p, c, r):
    q = (p - np.array(c, float)) / np.array(r, float)
    n = np.linalg.norm(q, axis=1)
    return (n - 1) * min(r)


class Ear:
    """A pointed ear: base and tip in space, half width and thickness at the base, hollow to the front.
    mouth: the share of the width that is hollow; without it a rim of 24 mm is left.
    root: by what share the ear draws in at its foot, so that it stands on the head and does not run down its side."""

    def __init__(self, base, tip, width, thick, hollow=0.0, turn=0.0, mouth=None, root=0.0):
        self.o, self.width, self.thick, self.hollow, self.mouth, self.root = np.array(base, float), width, thick, hollow, mouth, root
        ax = np.array(tip, float) - self.o
        self.h = np.linalg.norm(ax)
        self.y = ax / self.h
        f = np.array([np.sin(turn), 0, np.cos(turn)])
        self.z = f - self.y * (f @ self.y); self.z /= np.linalg.norm(self.z)
        self.x = np.cross(self.y, self.z)

    def local(self, p):
        q = p - self.o
        return q @ self.x, q @ self.y, q @ self.z

    def depth(self, p):
        """How far a point lies below the front the ear would have without its hollow, as a share of the hollow."""
        x, y, z = self.local(p)
        a = np.clip(y / self.h, 0, 1)
        w, t = self.width * (1 - a) ** 0.86 * (1 + 0.30 * a) + 0.012, self.thick * (1 - a) ** 0.95 + 0.012
        front = t * np.sqrt(np.maximum(1 - np.abs(x / w) ** 2.3, 0))
        return np.clip((front - z) / max(self.hollow, 1e-3), 0, 1) * (y > 0) * (y < self.h)

    def __call__(self, p):
        x, y, z = self.local(p)
        a = np.clip(y / self.h, -0.6, 1.0)
        # sides bow out a little; the tip is round
        w = self.width * np.where(a < 0, 1.0, np.maximum(1 - a, 0) ** 0.86 * (1 + 0.30 * np.maximum(a, 0))) + 0.012
        t = self.thick * np.where(a < 0, 1.0, np.maximum(1 - a, 0) ** 0.95) + 0.012
        if self.root:
            s = np.clip((0.075 - y) / 0.125, 0, 1); s = 1 - self.root * s * s * (3 - 2 * s)
            w, t = w * s, t * s
        q = (np.abs(x / w) ** 2.3 + np.abs(z / t) ** 2.0) ** (1 / 2.15)
        f = np.maximum((q - 1) * t * 0.9, np.maximum(y - self.h - 0.004, -0.09 - y))
        if self.hollow:
            # an oval scoop out of the front, shallower towards the tip
            wi = w * self.mouth if self.mouth else np.maximum(w - 0.024, 1e-3)
            cup = (np.sqrt((x / wi) ** 2 + ((y - self.h * 0.40) / (self.h * 0.53)) ** 2 + ((z - t * 1.05) / (self.hollow * (1 - 0.50 * np.clip(a, 0, 1)) + t * 0.10)) ** 2) - 1) * self.hollow
            f = smax(f, -cup, 0.016)
        return f


def gradient(f, p, e=1e-3):
    g = np.stack([f(p + np.eye(3)[i] * e) - f(p - np.eye(3)[i] * e) for i in range(3)], 1) / (2 * e)
    return g


def normals(f, p, e=1.5e-3):
    g = gradient(f, p, e)
    return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)


def project(f, p, level=0.0, steps=6, limit=0.02):
    """Moves points onto the surface f = level along its gradient."""
    p = np.array(p, float)
    for _ in range(steps):
        g = gradient(f, p)
        n2 = np.maximum((g * g).sum(1), 0.05)
        d = ((f(p) - level) / n2)[:, None] * g
        l = np.linalg.norm(d, axis=1, keepdims=True)
        p -= d * np.minimum(1, limit / np.maximum(l, 1e-9))
    return p


def cast(f, o, d, level=0.0, far=0.9, n=90):
    """From outside back towards o along -d: the distance of the outermost crossing of f = level."""
    t = np.linspace(far, 0.0, n)
    F = np.stack([f(o + d * s) - level for s in t])                  # n, points
    inside = F < 0
    k = np.argmax(inside, 0)
    hit = inside.any(0)
    k = np.maximum(k, 1)
    i = np.arange(len(o))
    hi, lo = t[k - 1], t[k]
    for _ in range(18):
        m = (hi + lo) / 2
        ins = f(o + d * m[:, None]) - level < 0
        lo, hi = np.where(ins, m, lo), np.where(ins, hi, m)
    return np.where(hit, (hi + lo) / 2, 0.0)


def nets(f, lo, hi, step):
    """Surface nets: quads of about one step over f = 0 in the box."""
    ax = [np.arange(lo[i], hi[i] + step, step) for i in range(3)]
    n = [len(a) for a in ax]
    P = np.stack(np.meshgrid(*ax, indexing='ij'), -1).reshape(-1, 3)
    F = np.concatenate([f(c) for c in np.array_split(P, max(1, len(P) // 400000))]).reshape(n)
    s = F < 0
    corner = np.stack([s[i:n[0] - 1 + i, j:n[1] - 1 + j, k:n[2] - 1 + k] for i in (0, 1) for j in (0, 1) for k in (0, 1)])
    c = corner.sum(0)
    cell = (c > 0) & (c < 8)
    ids = -np.ones(cell.shape, int); ids[cell] = np.arange(cell.sum())
    ix = np.argwhere(cell)
    acc, cnt = np.zeros((len(ix), 3)), np.zeros(len(ix))
    E = [(a, b) for a in range(8) for b in range(8) if a < b and bin(a ^ b).count('1') == 1]
    off = np.array([[i, j, k] for i in (0, 1) for j in (0, 1) for k in (0, 1)])
    for a, b in E:
        A, B = ix + off[a], ix + off[b]
        fa, fb = F[A[:, 0], A[:, 1], A[:, 2]], F[B[:, 0], B[:, 1], B[:, 2]]
        x = (fa < 0) != (fb < 0)
        t = np.where(x, fa / np.where(x, fa - fb, 1), 0)[:, None]
        acc += np.where(x[:, None], A + (B - A) * t, 0); cnt += x
    v = np.array(lo) + acc / cnt[:, None] * step
    faces = []
    for d in range(3):
        u, w = (d + 1) % 3, (d + 2) % 3
        e = np.eye(3, dtype=int)
        sl = [slice(0, -1)] * 3; sh = list(sl); sh[d] = slice(1, None); sl[d] = slice(0, -1)
        full = [slice(None)] * 3; a = list(full); b = list(full); a[d] = slice(0, -1); b[d] = slice(1, None)
        cross = s[tuple(a)] != s[tuple(b)]
        q = np.argwhere(cross)
        q = q[(q[:, u] > 0) & (q[:, w] > 0) & (q[:, u] < n[u] - 1) & (q[:, w] < n[w] - 1)]
        c0 = q - e[u] - e[w]; c1 = q - e[w]; c2 = q; c3 = q - e[u]
        t = np.stack([ids[tuple(k.T)] for k in (c0, c1, c2, c3)], 1)
        flip = ~s[tuple(q.T)]
        t[flip] = t[flip][:, ::-1]
        faces.append(t)
    return v, np.concatenate(faces)
