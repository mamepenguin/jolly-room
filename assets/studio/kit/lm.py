"""Light-map charts: cuts every chunk into nearly flat islands and packs them all into one square."""
import math

import numpy as np

VIEW = np.array([-0.55, -0.68, 0.48]) / np.linalg.norm([-0.55, -0.68, 0.48])


def charts(verts, faces, lm, sheet=None):
    """Returns (uv per corner in metres × density, island index per face, island sizes). sheet: uv per corner in
    metres of a chunk that lies flat as it is, a cloth say, and is not to be cut."""
    if sheet is not None:
        q = np.array([p for face in sheet for p in face], dtype=np.float64)
        q = (q - q.min(0)) * math.sqrt(lm)
        if np.ptp(q[:, 1]) > np.ptp(q[:, 0]):
            q = q[:, ::-1]
        it = iter(q.tolist())
        return [[next(it) for _ in face] for face in sheet], np.zeros(len(faces), dtype=int), [tuple(q.max(0))]
    v = np.array([tuple(p) for p in verts], dtype=np.float64)
    nf = len(faces)
    n = np.zeros((nf, 3)); area = np.zeros(nf)
    for i, f in enumerate(faces):
        p = v[f]
        c = np.zeros(3)
        for k in range(1, len(f) - 1):
            c += np.cross(p[k] - p[0], p[k + 1] - p[0])
        l = np.linalg.norm(c)
        area[i] = l / 2
        n[i] = c / l if l > 1e-14 else (0, 0, 1)
    label = np.full(nf, -1)
    seeds = []
    if lm < 0.5:                         # small things: one chart towards the viewer, one away
        label = np.where(n @ VIEW >= -0.05, 0, 1)
        seeds = [VIEW, -VIEW]
    else:
        edge = {}
        for i, f in enumerate(faces):
            for a, b in zip(f, f[1:] + f[:1]):
                edge.setdefault((min(a, b), max(a, b)), []).append(i)
        nb = [[] for _ in range(nf)]
        for fs in edge.values():
            for a in fs:
                nb[a] += [b for b in fs if b != a]
        order = np.argsort(-area)
        cos = math.cos(math.radians(52))
        for s in order:
            if label[s] >= 0:
                continue
            k = len(seeds)
            mean = n[s].copy(); label[s] = k
            stack = [s]
            while stack:
                a = stack.pop()
                for b in nb[a]:
                    if label[b] < 0 and n[b] @ mean > cos:
                        label[b] = k; stack.append(b)
            seeds.append(mean)
        # a face or two on their own would have no more of the map than its margins
        size = np.bincount(label, minlength=len(seeds))
        for i in np.nonzero(size[label] <= 3)[0]:
            on = [label[b] for b in nb[i] if size[label[b]] > 3 and n[i] @ seeds[label[b]] > 0.2]
            if on:
                label[i] = max(on, key=lambda k: n[i] @ seeds[k])
    uv = [None] * nf
    isl = np.zeros(nf, dtype=int); sizes = []
    for k, d in enumerate(seeds):
        fs = np.nonzero(label == k)[0]
        if not len(fs):
            continue
        if lm >= 0.5:
            w = (n[fs] * area[fs, None]).sum(0)
            l = np.linalg.norm(w)
            d = w / l if l > 1e-12 else d
        a = np.cross(d, (0, 0, 1) if abs(d[2]) < 0.9 else (0, 1, 0)); a /= np.linalg.norm(a)
        b = np.cross(d, a)
        ids = np.unique(np.concatenate([faces[i] for i in fs]))
        q = np.stack([v[ids] @ a, v[ids] @ b], 1)
        best = None
        for deg in range(0, 90, 6):
            c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
            r = q @ np.array([[c, -s], [s, c]])
            e = np.ptp(r, axis=0)
            if best is None or e[0] * e[1] < best[0] - 1e-9:
                best = (e[0] * e[1], r, e)
        r, e = best[1], best[2]
        r = r - r.min(0)
        if e[1] > e[0]:
            r = r[:, ::-1]; e = e[::-1]
        g = math.sqrt(max(lm, 0.02))
        at = dict(zip(ids.tolist(), (r * g).tolist()))
        for i in fs:
            uv[i] = [at[j] for j in faces[i]]; isl[i] = len(sizes)
        sizes.append((e[0] * g, e[1] * g))
    return uv, isl, sizes


def _try(sizes, order, scale, size, high, pad):
    """Skyline packing of rectangles (w >= h) in texels; returns positions or None."""
    sky = [[0, 0, size]]                       # x, y, width
    pos = np.zeros((len(sizes), 2))
    for i in order:
        w = int(math.ceil(sizes[i][0] * scale)) + 1 + 2 * pad
        h = int(math.ceil(sizes[i][1] * scale)) + 1 + 2 * pad
        best = None
        for k in range(len(sky)):
            x = sky[k][0]
            if x + w > size:
                break
            y, j, left = 0, k, w
            while left > 0:
                y = max(y, sky[j][1]); left -= sky[j][2] - (0 if j != k else 0); j += 1
            if y + h > high:
                continue
            if best is None or y + h < best[0] or (y + h == best[0] and sky[k][2] < best[3]):
                best = (y + h, k, y, sky[k][2])
        if best is None:
            return None
        _, k, y, _ = best
        x = sky[k][0]
        pos[i] = (x + pad + 0.5, y + pad + 0.5)
        new, right = [x, y + h, w], x + w
        j = k
        while j < len(sky) and sky[j][0] + sky[j][2] <= right:
            j += 1
        tail = []
        if j < len(sky) and sky[j][0] < right:
            tail = [[right, sky[j][1], sky[j][0] + sky[j][2] - right]]; j += 1
        sky[k:j] = [new] + tail
        if k > 0 and sky[k - 1][1] == sky[k][1]:
            sky[k - 1][2] += sky[k][2]; del sky[k]
    return pos


def pack(sizes, size=2048, pad=2, high=None):
    """Finds the largest texel density at which every chart fits in size by high; returns (positions, texels per metre)."""
    high = high or size
    order = sorted(range(len(sizes)), key=lambda i: (-sizes[i][1], -sizes[i][0]))
    a = sum(w * h for w, h in sizes)
    lo, hi, got = 0, math.sqrt(size * high / a), None
    lo = hi * 0.35
    for _ in range(7):
        m = (lo + hi) / 2
        p = _try(sizes, order, m, size, high, pad)
        if p is None:
            hi = m
        else:
            lo, got = m, (p, m)
    if got is None:
        raise RuntimeError('light-map charts do not fit')
    return got
