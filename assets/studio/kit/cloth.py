"""Cloth that has really been let fall: a sheet, what it falls on, and the picture of how it came to lie.
Results are kept under out/ by a hash of everything that went in, so that a rebuild costs nothing."""
import hashlib
import os

import bpy
import numpy as np

from kit.geo import simulate_cloth

KEEP = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'out', 'cloth')


def solid(chunks):
    """(vertices, faces) of a list of chunks, as something to fall on."""
    v, f = [], []
    for c in chunks:
        b = len(v)
        v += [tuple(p) for p in c.v]; f += [[b + i for i in q] for q in c.f]
    return np.array(v, float), f


def sheet_faces(nu, nv):
    return [[j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i] for j in range(nv) for i in range(nu)]


def _object(name, v, f):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(p) for p in v], [], f); me.update()
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    return ob


def drape(name, start, under, pins=None, **how):
    """start: (nv + 1, nu + 1, 3) where the sheet is let go; under: [(vertices, faces)]. Returns the same grid at rest."""
    h = hashlib.sha1(start.astype(np.float32).tobytes())
    for v, f in under:
        h.update(np.asarray(v, np.float32).tobytes()); h.update(str(len(f)).encode())
    h.update(repr((sorted(how.items()), pins)).encode())
    path = os.path.join(KEEP, f'{name}-{h.hexdigest()[:12]}.npy')
    if os.path.exists(path):
        return np.load(path)
    nv, nu = start.shape[0] - 1, start.shape[1] - 1
    ob = _object(name, start.reshape(-1, 3), sheet_faces(nu, nv))
    things = [_object(f'{name}_under{i}', v, f) for i, (v, f) in enumerate(under)]
    simulate_cloth(ob, things, pins=pins, **how)
    out = np.empty(len(ob.data.vertices) * 3, np.float32); ob.data.vertices.foreach_get('co', out)
    out = out.reshape(start.shape)
    for o in [ob, *things]:
        me = o.data
        bpy.data.objects.remove(o); bpy.data.meshes.remove(me)
    os.makedirs(KEEP, exist_ok=True); np.save(path, out)
    return out


def relax(P, rounds=1, k=0.5):
    """Takes the solver's jitter out of a grid; the rim is smoothed along itself, its corners stay."""
    P = P.copy()
    for _ in range(rounds):
        for e in (P[0], P[-1], P[:, 0], P[:, -1]):
            e[1:-1] += ((e[:-2] + e[2:]) / 2 - e[1:-1]) * k
        m = (P[:-2, 1:-1] + P[2:, 1:-1] + P[1:-1, :-2] + P[1:-1, 2:]) / 4
        P[1:-1, 1:-1] += (m - P[1:-1, 1:-1]) * k
    return P


def apart(P, inner, outer, gap, near=0.05, rounds=12):
    """P with the part `outer` ((rows), (columns), as slices) moved off the part `inner` until it is `gap` from it,
    where the two lie on each other: the solver leaves folds of one cloth a little inside each other."""
    N = normals(P)
    a, n, b = P[inner].reshape(-1, 3), N[inner].reshape(-1, 3), P[outer].reshape(-1, 3)
    d = np.concatenate([np.linalg.norm(b[i:i + 512, None] - a[None], axis=2) for i in range(0, len(b), 512)])
    k, close = d.argmin(1), d.min(1) < near
    off = ((b - a[k]) * n[k]).sum(1)
    side = 1.0 if np.median(off[close]) > 0 else -1.0
    shape = P[outer].shape
    push = (np.maximum(gap - off * side, 0) * close).reshape(shape[:2])

    def blurred(q):
        q = np.pad(q, [(1, 1), (1, 1)] + [(0, 0)] * (q.ndim - 2), mode='edge')
        return (q[:-2, 1:-1] + q[2:, 1:-1] + q[1:-1, :-2] + q[1:-1, 2:] + 2 * q[1:-1, 1:-1]) / 6
    way = (n[k] * side).reshape(shape)
    for _ in range(rounds):
        push = np.maximum(push, blurred(push)); way = blurred(way)
    for _ in range(4):
        push = blurred(push)
    P = P.copy()
    P[outer] += way / np.maximum(np.linalg.norm(way, axis=-1, keepdims=True), 1e-6) * push[..., None]
    return P


def settle(P, inner, outer, gap, reach=0.30, k=0.8, rounds=10):
    """P with the part `outer` drawn down to the part `inner` where it stands off it by more than `gap`: the solver
    leaves the corner of a fold standing open as if it were starched."""
    a, b = P[inner].reshape(-1, 3), P[outer].reshape(-1, 3)
    d = np.concatenate([np.linalg.norm(b[i:i + 512, None] - a[None], axis=2) for i in range(0, len(b), 512)])
    near, d = d.argmin(1), d.min(1)
    pull = ((a[near] - b) * (k * np.maximum(1 - gap / np.maximum(d, 1e-6), 0) * (d < reach))[:, None]).reshape(P[outer].shape)
    for _ in range(rounds):
        q = np.pad(pull, [(1, 1), (1, 1), (0, 0)], mode='edge')
        pull = (q[:-2, 1:-1] + q[2:, 1:-1] + q[1:-1, :-2] + q[1:-1, 2:] + 2 * q[1:-1, 1:-1]) / 6
    P = P.copy()
    P[outer] += pull * np.linspace(0, 1, pull.shape[0])[:, None, None] ** 0.5
    return P


def normals(P):
    """Unit normals of a grid, du x dv."""
    n = np.cross(np.gradient(P, axis=1), np.gradient(P, axis=0))
    return n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-9)
