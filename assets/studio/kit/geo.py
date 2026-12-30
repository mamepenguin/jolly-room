"""Geometry kit: every primitive returns a chunk (verts, faces, per-corner uv in metres).

Blender axes, metres, z up. uv is in metres with u along the grain, so one material's `size`
(metres per texture tile) holds for every piece. A Builder joins chunks into one named object.
"""
import math
import random
from contextlib import contextmanager

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector, noise

from kit.lm import charts


class Chunk:
    sheet = False                        # its uv, in metres, does for the light map as well: one chart, no seams
    plan = None                          # (left, low, right, high) of the one chart it shares with others, seen from above
    was = None                           # the points that its charts and the layout go by, where it is drawn with others

    def __init__(self, verts, faces, uvs, smooth=True):
        self.v = [Vector(p) for p in verts]
        self.f = faces
        self.uv = uvs
        self.smooth = smooth

    def xf(self, m):
        return Chunk([m @ p for p in self.v], [f[::-1] for f in self.f] if m.determinant() < 0 else self.f,
                     [u[::-1] for u in self.uv] if m.determinant() < 0 else self.uv, self.smooth)

    def at(self, x=0, y=0, z=0, rx=0, ry=0, rz=0, s=1):
        r = math.radians
        sc = Matrix.Diagonal((*(s if hasattr(s, '__len__') else (s, s, s)), 1))
        return self.xf(Matrix.Translation((x, y, z)) @ Matrix.Rotation(r(rz), 4, 'Z') @ Matrix.Rotation(r(ry), 4, 'Y')
                       @ Matrix.Rotation(r(rx), 4, 'X') @ sc)

    def warp(self, fn):
        return Chunk([Vector(fn(p)) for p in self.v], self.f, self.uv, self.smooth)

    def uvmap(self, fn):
        return Chunk(self.v, self.f, [[fn(u) for u in face] for face in self.uv], self.smooth)


    def only(self, keep):
        """The faces whose middle `keep` says yes to."""
        on = [i for i, f in enumerate(self.f) if keep(sum((self.v[v] for v in f), Vector()) / len(f))]
        at = {v: n for n, v in enumerate(sorted({v for i in on for v in self.f[i]}))}
        return Chunk([self.v[v] for v in at], [[at[v] for v in self.f[i]] for i in on], [self.uv[i] for i in on], self.smooth)

    def flipped(self):
        return Chunk(self.v, [f[::-1] for f in self.f], [u[::-1] for u in self.uv], self.smooth)

    def as_sheet(self):
        c = Chunk(self.v, self.f, self.uv, self.smooth); c.sheet = True
        return c

    def _area(self, f):
        n = Vector()
        for i in range(1, len(f) - 1):
            n += (self.v[f[i]] - self.v[f[0]]).cross(self.v[f[i + 1]] - self.v[f[0]])
        return n

    def facing(self, d):
        """An open surface, turned so that on the whole its front looks along d."""
        return self if sum((self._area(f) for f in self.f), Vector()).dot(Vector(d)) >= 0 else self.flipped()

    def outward(self):
        """A shell round its middle, turned right side out if need be."""
        c = sum(self.v, Vector()) / len(self.v)
        return self if sum(self._area(f).dot(self.v[f[0]] - c) for f in self.f) >= 0 else self.flipped()


def _from_bm(bm, uvl, smooth=True):
    bm.verts.ensure_lookup_table(); bm.verts.index_update()
    return Chunk([v.co.copy() for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces],
                 [[tuple(l[uvl].uv) for l in f.loops] for f in bm.faces], smooth)


_rnd = random.Random(7)


@contextmanager
def aside():
    """What is made in here takes none of the offsets of UVMaps from what is made after it."""
    state = _rnd.getstate()
    try:
        yield
    finally:
        _rnd.setstate(state)


def box(sx, sy, sz, bevel=0.006, seg=2, cuts=0, grain=None, offset=None):
    """A bevelled box centred on x/y with its bottom at z = 0. grain: 0|1|2, the axis u follows."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    if cuts:
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
    for v in bm.verts:
        v.co = Vector((v.co.x * sx, v.co.y * sy, (v.co.z + 0.5) * sz))
    if bevel > 0:
        b = min(bevel, 0.49 * min(sx, sy, sz))
        es = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > 0.5]
        bmesh.ops.bevel(bm, geom=es, offset=b, segments=seg, affect='EDGES', profile=0.5, clamp_overlap=True)
    uvl = bm.loops.layers.uv.new('UVMap')
    dims = (sx, sy, sz)
    g = grain if grain is not None else max(range(3), key=lambda i: dims[i])
    ou, ov = offset or (_rnd.random() * 3, _rnd.random() * 3)
    for f in bm.faces:
        n = f.normal
        k = max(range(3), key=lambda i: abs(n[i]))
        plane = [i for i in range(3) if i != k]
        u = g if g in plane else max(plane, key=lambda i: dims[i])
        w = [i for i in plane if i != u][0]
        for l in f.loops:
            l[uvl].uv = (l.vert.co[u] + ou + k * 0.31, l.vert.co[w] + ov + k * 0.17)
    c = _from_bm(bm, uvl)
    bm.free()
    return c


def lathe(profile, seg=32, smooth_uv=True, arc=360, cap=True):
    """Profile [(r, z), ...] from bottom to top turned about z; r = 0 ends close as a fan."""
    v, f, uv = [], [], []
    ring = []
    n = seg if arc >= 360 else seg + 1
    length = 0
    ls = [0]
    for (r0, z0), (r1, z1) in zip(profile, profile[1:]):
        length += math.hypot(r1 - r0, z1 - z0); ls.append(length)
    rmax = max(p[0] for p in profile)
    for r, z in profile:
        if r < 1e-6:
            ring.append([len(v)] * n); v.append((0, 0, z))
        else:
            ring.append(list(range(len(v), len(v) + n)))
            for i in range(n):
                a = math.radians(arc) * i / seg
                v.append((r * math.cos(a), r * math.sin(a), z))
    around = 2 * math.pi * rmax * arc / 360
    for k in range(len(profile) - 1):
        for i in range(seg):
            j = (i + 1) % n
            a, b, c, d = ring[k][i], ring[k][j], ring[k + 1][j], ring[k + 1][i]
            u0, u1 = around * i / seg, around * (i + 1) / seg
            q = [(a, (u0, ls[k])), (b, (u1, ls[k])), (c, (u1, ls[k + 1])), (d, (u0, ls[k + 1]))]
            seen, face = set(), []
            for idx, t in q:
                if idx not in seen:
                    seen.add(idx); face.append((idx, t))
            if len(face) >= 3:
                f.append([p[0] for p in face]); uv.append([p[1] for p in face])
    return Chunk(v, f, uv)


def disc_uv(chunk):
    """Planar uv from above, for table tops and plates."""
    return Chunk(chunk.v, chunk.f, [[(chunk.v[i].x, chunk.v[i].y) for i in face] for face in chunk.f], chunk.smooth)


def round_profile(r, z0, z1, b, seg=4, r0=0.0):
    """Half profile of a disc of radius r from z0 to z1 with rounded rims."""
    p = [(r0, z0)] if r0 == 0 else [(r0, z0)]
    for i in range(seg + 1):
        a = -math.pi / 2 + math.pi / 2 * i / seg
        p.append((r - b + b * math.cos(a), z0 + b + b * math.sin(a)))
    for i in range(seg + 1):
        a = math.pi / 2 * i / seg
        p.append((r - b + b * math.cos(a), z1 - b + b * math.sin(a)))
    p.append((0, z1))
    return p


def _frames(pts, closed=False):
    pts = [Vector(p) for p in pts]
    n = len(pts)
    tan = []
    for i in range(n):
        a = pts[(i - 1) % n] if closed or i else pts[i]
        b = pts[(i + 1) % n] if closed or i < n - 1 else pts[i]
        tan.append((b - a).normalized())
    up = Vector((0, 0, 1)) if abs(tan[0].z) < 0.9 else Vector((1, 0, 0))
    nrm = (up - tan[0] * up.dot(tan[0])).normalized()
    out = []
    for i in range(n):
        if i:
            q = tan[i - 1].rotation_difference(tan[i])
            nrm = (q @ nrm)
            nrm = (nrm - tan[i] * nrm.dot(tan[i])).normalized()
        out.append((pts[i], tan[i], nrm, tan[i].cross(nrm)))
    return out


def tube(pts, radius, seg=8, closed=False, cap=True, flat=1.0):
    """A round tube along pts; radius is a number or one per point."""
    fr = _frames(pts, closed)
    n = len(fr)
    rad = radius if hasattr(radius, '__len__') else [radius] * n
    v, f, uv = [], [], []
    ls = [0]
    for i in range(1, n):
        ls.append(ls[-1] + (fr[i][0] - fr[i - 1][0]).length)
    for i, (p, t, a, b) in enumerate(fr):
        for k in range(seg):
            w = 2 * math.pi * k / seg
            v.append(p + a * (rad[i] * math.cos(w) * flat) + b * (rad[i] * math.sin(w)))
    circ = 2 * math.pi * max(rad)
    for i in range(n if closed else n - 1):
        j = (i + 1) % n
        l1 = ls[j] if j else ls[-1] + (fr[0][0] - fr[-1][0]).length
        for k in range(seg):
            m = (k + 1) % seg
            f.append([i * seg + k, j * seg + k, j * seg + m, i * seg + m][::-1])
            uv.append([(ls[i], circ * k / seg), (l1, circ * k / seg), (l1, circ * (k + 1) / seg), (ls[i], circ * (k + 1) / seg)][::-1])
    if cap and not closed:
        for i, rev in ((0, True), (n - 1, False)):
            if rad[i] < 1e-5:
                continue
            face = [i * seg + k for k in range(seg)]
            t = [(rad[i] * math.cos(2 * math.pi * k / seg), rad[i] * math.sin(2 * math.pi * k / seg)) for k in range(seg)]
            f.append(face[::-1] if rev else face); uv.append(t[::-1] if rev else t)
    return Chunk(v, f, uv)


def grid(fn, nu, nv, size=None, closed_u=False):
    """A surface fn(s, t) for s, t in 0..1; uv follows arc length unless size is given."""
    v = [Vector(fn(i / nu, j / nv)) for j in range(nv + 1) for i in range(nu + 1)]
    f, uv = [], []
    if size is None:
        mid = nv // 2
        lu = sum((v[mid * (nu + 1) + i + 1] - v[mid * (nu + 1) + i]).length for i in range(nu))
        lv = sum((v[(j + 1) * (nu + 1) + nu // 2] - v[j * (nu + 1) + nu // 2]).length for j in range(nv))
        size = (lu, lv)
    for j in range(nv):
        for i in range(nu):
            a = j * (nu + 1) + i
            f.append([a, a + 1, a + nu + 2, a + nu + 1])
            uv.append([(size[0] * (i + p) / nu, size[1] * (j + q) / nv) for p, q in ((0, 0), (1, 0), (1, 1), (0, 1))])
    return Chunk(v, f, uv)


def fbm(p, octaves=3, lac=2.0, gain=0.5):
    a, s, q = 1.0, 0.0, Vector(p)
    for _ in range(octaves):
        s += a * noise.noise(q); q = q * lac; a *= gain
    return s


def cushion(sx, sy, sz, n=18, puff=0.55, pinch=0.12, wrinkle=0.0, seed=0, crown=None):
    """A stuffed pad: a rounded-square plan, thick in the middle, thin at the seam. Bottom at z = 0."""
    crown = crown if crown is not None else sz
    v, f, uv = [], [], []

    def pt(s, t, side):
        x, y = 2 * s - 1, 2 * t - 1
        # corners pull out a little, sides pull in between them, as a sewn pad does
        pull = 1 - pinch * ((1 - x * x) * (abs(y) ** 6) + (1 - y * y) * (abs(x) ** 6))
        ex, ey = 1 - abs(x) ** 2.6, 1 - abs(y) ** 2.6
        h = (max(ex, 0) * max(ey, 0)) ** puff
        w = wrinkle * fbm((x * 2.3 + seed, y * 2.3, side * 3.1), 3) * h
        return Vector((x * sx / 2 * pull, y * sy / 2 * pull, sz / 2 + side * (h * crown / 2) + w))
    for side in (1, -1):
        base = len(v)
        for j in range(n + 1):
            for i in range(n + 1):
                v.append(pt(i / n, j / n, side))
        for j in range(n):
            for i in range(n):
                a = base + j * (n + 1) + i
                q = [a, a + 1, a + n + 2, a + n + 1]
                t = [((i + p) / n * sx + (0 if side > 0 else sx * 1.02), (j + r) / n * sy) for p, r in ((0, 0), (1, 0), (1, 1), (0, 1))]
                f.append(q if side > 0 else q[::-1]); uv.append(t if side > 0 else t[::-1])
    return Chunk(v, f, uv)


def seam(sx, sy, z, r=0.006, pinch=0.12, n=14):
    """The piping cord round a cushion of the same plan, sewn to its rim from outside: a rim inside the cord
    would be baked black."""
    pts = []
    sx, sy = sx + 1.7 * r, sy + 1.7 * r
    for ax, sg in (((0, 1)), ((1, 1)), ((0, -1)), ((1, -1))):
        for i in range(n):
            t = 2 * i / n - 1
            x, y = ((t, -1) if ax == 0 else (1, t)) if sg > 0 else ((-t, 1) if ax == 0 else (-1, -t))
            pull = 1 - pinch * ((1 - x * x) * (abs(y) ** 6) + (1 - y * y) * (abs(x) ** 6))
            pts.append((x * sx / 2 * pull, y * sy / 2 * pull, z))
    return tube(pts, r, 6, closed=True)


def ellipsoid(rx, ry, rz, seg=20, rings=12):
    p = [(0, -1)] + [(math.sin(math.pi * i / rings), -math.cos(math.pi * i / rings)) for i in range(1, rings)] + [(0, 1)]
    return lathe(p, seg).xf(Matrix.Diagonal((rx, ry, rz, 1)))


def boxmap(chunk, k=1.0):
    """The chunk with its picture laid on from the six sides in metres: cloth and pile keep their grain on a ball,
    where a turned shape would draw it together at the poles."""
    uv = []
    for f in chunk.f:
        p = [chunk.v[i] for i in f]
        n = (p[2] - p[0]).cross(p[-1] - p[1])
        drop = max(range(3), key=lambda i: abs(n[i]))
        a, b = [i for i in range(3) if i != drop]
        uv.append([(q[a] * k, q[b] * k) for q in p])
    return Chunk(chunk.v, chunk.f, uv, chunk.smooth)


def rock(r, seed, sub=3, rough=0.25, squash=(1, 1, 0.7)):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1)
    for v in bm.verts:
        n = v.co.normalized()
        d = 1 + rough * fbm(n * 1.3 + Vector((seed * 3.1, seed, 0)), 3)
        v.co = Vector((n.x * squash[0], n.y * squash[1], n.z * squash[2])) * d * r
    uvl = bm.loops.layers.uv.new('UVMap')
    for f in bm.faces:
        k = max(range(3), key=lambda i: abs(f.normal[i]))
        a, b = [i for i in range(3) if i != k]
        for l in f.loops:
            l[uvl].uv = (l.vert.co[a], l.vert.co[b])
    c = _from_bm(bm, uvl); bm.free()
    return c


def smooth_path(pts, n=8, closed=False):
    """Catmull-Rom through pts, n steps a span."""
    P = [Vector(p) for p in pts]
    out = []
    m = len(P)
    for i in range(m if closed else m - 1):
        p0, p1, p2, p3 = (P[(i + k) % m] for k in (-1, 0, 1, 2)) if closed else (P[max(i - 1, 0)], P[i], P[i + 1], P[min(i + 2, m - 1)])
        for k in range(n):
            t = k / n
            out.append(0.5 * ((2 * p1) + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
    if not closed:
        out.append(P[-1])
    return out


class Builder:
    """Collects chunks into one object: name, world position and yaw of its node.
    A colour is a tint of the material or a function of the vertex that gives one."""

    def __init__(self, name, pos=(0, 0, 0), yaw=0.0, lm=1.0, **props):
        self.name, self.pos, self.yaw, self.lm, self.props = name, pos, yaw, lm, props
        self.items = []

    def add(self, chunk, mat, color=None, flat=False, lm=1.0):
        for c in (chunk if isinstance(chunk, list) else [chunk]):
            self.items.append((c, mat, color or (1, 1, 1), flat, lm))
        return self

    def lay(self, parts):
        """Adds [(chunk, material)] of something that lies flat, a rug say, with one chart for all of it: the ground seen from above.
        Its light map is then the floor's, moved and turned, and takes the shades that fall on the floor there."""
        v = [p for c, _ in parts for p in c.v]
        plan = (min(p.x for p in v), min(p.y for p in v), max(p.x for p in v), max(p.y for p in v))
        for c, mat in parts:
            c = Chunk(c.v, c.f, c.uv, c.smooth); c.plan = plan
            self.add(c, mat)
        return self

    def reshaped(self, to, uv_too=lambda c: False):
        """Draws this Builder with the points of `to`, the same parts in another shape. Faces, UVMap and charts stay this one's,
        and layout() goes on reading its points, so that no light map has to be laid out again. uv_too: of which chunks the
        UVMap comes from `to` as well; not of a sheet, whose chart is laid by its UVMap."""
        def parts(items):
            return [(len(c.v), c.f, mat, flat, lm) for c, mat, _, flat, lm in items]
        if parts(self.items) != parts(to.items):
            raise ValueError(f'{self.name}: the two shapes are not made of the same points and faces')
        for i, ((c, *rest), (n, *_)) in enumerate(zip(self.items, to.items)):
            d = Chunk(n.v, c.f, n.uv if uv_too(c) else c.uv, c.smooth)
            d.sheet, d.plan, d.was = c.sheet, c.plan, c.v
            self.items[i] = (d, *rest)
        return self

    def build(self, mats, weighted=True, sharp=40):
        """Makes the Blender object: UVMap, Color, and the light-map charts as face/corner attributes."""
        slots, v, was, f, uvs, mi, cols, sm, lmuv, lmis = [], [], [], [], [], [], [], [], [], []
        self.sizes, plans, planned = [], {}, []
        for c, mat, color, flat, lm in self.items:
            if mat not in slots:
                slots.append(mat)
            base = len(v)
            v.extend(c.v)
            at_rest = c.was or c.v
            was.extend(at_rest)
            if c.plan:
                x0, y0, x1, y1 = c.plan
                g, turned = math.sqrt(lm * self.lm), y1 - y0 > x1 - x0
                at = [((p.y - y0) * g, (p.x - x0) * g) if turned else ((p.x - x0) * g, (p.y - y0) * g) for p in at_rest]
                q = [[at[i] for i in face] for face in c.f]
                sizes = [] if c.plan in plans else [tuple(sorted(((x1 - x0) * g, (y1 - y0) * g), reverse=True))]
                isl = [plans.setdefault(c.plan, len(self.sizes)) - len(self.sizes)] * len(c.f)
            else:
                q, isl, sizes = charts(at_rest, c.f, lm * self.lm, c.uv if c.sheet else None)
            planned += [bool(c.plan)] * len(c.f)
            for k, (face, t) in enumerate(zip(c.f, c.uv)):
                f.append([base + i for i in face]); uvs.extend(t); mi.append(slots.index(mat))
                cols.extend([color(c.v[i]) for i in face] if callable(color) else [color] * len(face)); sm.append(c.smooth and not flat)
                lmuv.extend(q[k]); lmis.append(isl[k] + len(self.sizes))
            self.sizes += sizes
        me = bpy.data.meshes.new(self.name)
        me.from_pydata(v, [], f)
        for s in slots:
            me.materials.append(mats(s))
        me.polygons.foreach_set('material_index', mi)
        me.polygons.foreach_set('use_smooth', sm)
        uvl = me.uv_layers.new(name='UVMap')
        uvl.data.foreach_set('uv', np.array(uvs, dtype=np.float32).ravel())
        ca = me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER')
        ca.data.foreach_set('color', np.array([(*c[:3], 1.0) for c in cols], dtype=np.float32).ravel())
        lu = me.uv_layers.new(name='LM')
        lu.data.foreach_set('uv', np.array(lmuv, dtype=np.float32).ravel())
        me.attributes.new('lm_island', 'INT', 'FACE').data.foreach_set('value', lmis)
        if any(planned):
            me.attributes.new('lm_plan', 'INT', 'FACE').data.foreach_set('value', [int(x) for x in planned])
        if any(c.was for c, *_ in self.items):
            me.attributes.new('marked_co', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', np.array(was, dtype=np.float32).ravel())
        me.uv_layers.active = me.uv_layers['UVMap']
        me.update()
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        ob.location = self.pos
        ob.rotation_euler[2] = math.radians(self.yaw)
        ob['lm'] = self.lm
        for k, val in self.props.items():
            ob[k] = val
        if sharp:
            me.set_sharp_from_angle(angle=math.radians(sharp))
        if weighted:
            bpy.context.view_layer.objects.active = ob
            m = ob.modifiers.new('wn', 'WEIGHTED_NORMAL'); m.keep_sharp = True; m.weight = 60
            bpy.ops.object.modifier_apply(modifier=m.name)
        return ob


def simulate_cloth(ob, colliders, frames=70, pins=None, mass=0.25, stiffness=12, bending=0.35, quality=8, dist=0.006,
                   pressure=None, shrink=0.0):
    """Runs Blender's cloth solver on ob against colliders and keeps the last frame as its mesh."""
    sc = bpy.context.scene
    for c in colliders:
        if not any(m.type == 'COLLISION' for m in c.modifiers):
            c.modifiers.new('col', 'COLLISION')
        c.collision.thickness_outer = dist; c.collision.cloth_friction = 40
    m = ob.modifiers.new('cloth', 'CLOTH')
    s = m.settings
    s.quality = quality; s.mass = mass
    s.tension_stiffness = s.compression_stiffness = stiffness; s.shear_stiffness = stiffness * 0.5
    s.bending_stiffness = bending; s.shrink_min = shrink
    if pins:
        g = ob.vertex_groups.new(name='pin')
        for i, w in pins:
            g.add([i], w, 'REPLACE')
        s.vertex_group_mass = 'pin'
    if pressure:
        s.use_pressure = True; s.uniform_pressure_force = pressure
    m.collision_settings.distance_min = dist
    m.collision_settings.use_self_collision = True
    m.collision_settings.self_distance_min = dist * 0.8
    m.collision_settings.collision_quality = 4
    m.point_cache.frame_start = 1; m.point_cache.frame_end = frames
    for fr in range(1, frames + 1):
        sc.frame_set(fr)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    old = ob.data
    ob.modifiers.remove(m)
    ob.data = me
    bpy.data.meshes.remove(old)
    sc.frame_set(1)
    return ob


def pad(sx, sy, sz, r=0.05, n=8, puff=0.0, dimples=(), drop=0.0):
    """Upholstery: a rounded box, bottom at z = 0, whose faces swell by puff metres.

    dimples: [(axis_sign, a, b, radius, depth)] press a face in, axis_sign e.g. 'z+' or 'y-', a and b
    in metres on that face. drop: how far the top sags in the middle, as a used seat does.
    """
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=n - 1, use_grid_fill=True)
    h = Vector((sx / 2, sy / 2, sz / 2))
    r = min(r, 0.98 * min(h))
    src = {}
    for v in bm.verts:
        q = v.co.copy()
        # denser rows near the rim, where the surface turns
        q = Vector([math.copysign(math.sin(abs(c) * math.pi / 2) ** 0.92, c) for c in q])
        p = Vector((q.x * h.x, q.y * h.y, q.z * h.z))
        c = Vector([max(-(h[i] - r), min(h[i] - r, p[i])) for i in range(3)])
        d = p - c
        out = c + d.normalized() * r if d.length > 1e-9 else p
        k = [i for i in range(3) if abs(abs(q[i]) - 1) < 1e-6]
        if puff:
            for i in k:
                a, b = [q[j] for j in range(3) if j != i]
                out[i] += math.copysign(puff * (1 - a * a) * (1 - b * b), q[i]) / len(k)
        if drop and 2 in k and q.z > 0:
            out.z -= drop * (1 - q.x ** 2) * (1 - q.y ** 2)
        for face, a, b, rad, dep in dimples:
            i = 'xyz'.index(face[0]); s = 1 if face[1] == '+' else -1
            if i in k and q[i] * s > 0:
                o = [out[j] for j in range(3) if j != i]
                e2 = ((o[0] - a) ** 2 + (o[1] - b) ** 2) / rad ** 2
                out[i] -= s * dep * math.exp(-e2 * 2)
        src[v.index] = p
        v.co = out + Vector((0, 0, h.z))
    uvl = bm.loops.layers.uv.new('UVMap')
    ou, ov = _rnd.random() * 3, _rnd.random() * 3
    for f in bm.faces:
        k = max(range(3), key=lambda i: abs(sum(src[l.vert.index][i] / h[i] for l in f.loops)))
        a, b = [i for i in range(3) if i != k]
        for l in f.loops:
            q = l.vert.co
            l[uvl].uv = (q[a] + ou, q[b] + ov)
    c = _from_bm(bm, uvl)
    bm.free()
    return c


def quad(p0, p1, p2, p3, uv=None, nu=1, nv=1):
    """A flat panel p0→p1 along u, p0→p3 along v; uv defaults to metres from p0."""
    P = [Vector(p) for p in (p0, p1, p2, p3)]
    size = uv or ((P[1] - P[0]).length, (P[3] - P[0]).length)
    return grid(lambda s, t: (P[0] * (1 - s) + P[1] * s) * (1 - t) + (P[3] * (1 - s) + P[2] * s) * t, nu, nv, size)


def image_quad(w, h, rect, n=1):
    """A picture in the x-z plane facing -y, centred, uv = rect (u0, v0, u1, v1) of an atlas."""
    c = grid(lambda s, t: ((s - 0.5) * w, 0, (t - 0.5) * h), n, n, (1, 1))
    u0, v0, u1, v1 = rect
    return c.uvmap(lambda t: (u0 + (u1 - u0) * t[0], v0 + (v1 - v0) * t[1]))


def extrude(outline, depth, bevel=0.0, seg=2):
    """A flat outline [(x, z)] counter-clockwise seen from -y, given thickness along y."""
    bm = bmesh.new()
    vs = [bm.verts.new((x, 0, z)) for x, z in outline]
    f = bm.faces.new(vs)
    bmesh.ops.recalc_face_normals(bm, faces=[f])
    if f.normal.y > 0:
        f.normal_flip()
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    nv = [g for g in r['geom'] if isinstance(g, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=nv, vec=(0, depth, 0))
    # the sides come in another order each time; the light-map charts are cut and laid in the order of the faces
    bm.verts.index_update()
    for seq in (bm.faces, bm.edges):
        seq.sort(key=lambda e: sum((k + 1) * v.index for k, v in enumerate(sorted(e.verts, key=lambda v: v.index))) + 1e6 * min(v.index for v in e.verts))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    if bevel:
        es = [e for e in bm.edges if len(e.link_faces) == 2 and any(len(q.verts) > 4 for q in e.link_faces) and e.calc_face_angle(0) > 0.6]
        bmesh.ops.bevel(bm, geom=es, offset=bevel, segments=seg, affect='EDGES', profile=0.5, clamp_overlap=True)
    uvl = bm.loops.layers.uv.new('UVMap')
    for q in bm.faces:
        k = max(range(3), key=lambda i: abs(q.normal[i]))
        a, b = [i for i in range(3) if i != k]
        for l in q.loops:
            l[uvl].uv = (l.vert.co[a], l.vert.co[b])
    c = _from_bm(bm, uvl)
    bm.free()
    return c
