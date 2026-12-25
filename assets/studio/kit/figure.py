"""Turns a figure's spec into meshes: the skin the fur stands on, the face, the clothes, and the
numbers the browser's fur shader reads at every point (which way the hair lies, how long, how
shaded, which joints carry it)."""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from kit import sdf

BONES = ['Root', 'Joint_Arm_L', 'Joint_Arm_R', 'Leg_L', 'Leg_R', 'Ear_L', 'Ear_R']


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def noise3(p, scale, seed):
    """Smooth value noise in -1..1."""
    q = p / scale + seed * 17.31
    i = np.floor(q).astype(int); f = q - i; f = f * f * (3 - 2 * f)

    def h(a):
        n = (a[:, 0] * 73856093) ^ (a[:, 1] * 19349663) ^ (a[:, 2] * 83492791) ^ (seed * 2654435)
        n = (n ^ (n >> 13)) * 1274126177 & 0x7fffffff
        return (n % 65536) / 32768 - 1
    s = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = np.prod(np.where([dx, dy, dz], f, 1 - f), 1)
                s = s + w * h(i + [dx, dy, dz])
    return s


FLOOR = -0.760          # where the soles rest, with the pile under them


class Piece:
    """One drawn mesh in the figure's space: quads or triangles with their attributes."""

    def __init__(self, name, material, v, faces, n, uv, skin=None, flow=None):
        self.name, self.material, self.v, self.f, self.n, self.uv = name, material, np.asarray(v, float), faces, np.asarray(n, float), np.asarray(uv, float)
        self.skin = skin                 # (n, 3): the joint that carries it, nothing, the joint's share
        self.flow = flow                 # (n, 4): direction the hair lies along, its length in metres
        self.ao = np.ones(len(self.v))   # open sky seen with the arms down, and with both held out in front
        self.ao_up = np.ones(len(self.v))

    def triangles(self):
        t = []
        for q in self.f:
            t += [(q[0], q[1], q[2])] if len(q) == 3 else [(q[0], q[1], q[2]), (q[0], q[2], q[3])]
        return np.array(t, int)


class Figure:
    def __init__(self, spec):
        self.s = spec
        s = spec
        arm = np.array(s['arm'], float)
        run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(arm[:, :3], axis=0), axis=1))])
        arm = np.stack([sdf.pchip(run, arm[:, i], np.linspace(0, run[-1], 18)) for i in range(4)], 1).tolist()
        self.arm = arm
        mir = lambda balls: [(-x, y, z, r) for x, y, z, r in balls]
        self.torso = lambda p: sdf.stack(p, s['body'], s['square'])
        self.arms = [lambda p, a=a, t=t: sdf.smin(sdf.chain(p, a), sdf.chain(p, t), s['blend'].get('thumb', 0.011))
                     for a, t in ((arm, s['thumb']), (mir(arm), mir(s['thumb'])))]
        self.legs = [lambda p, x=x: sdf.stack(p, s['leg'], 2.15, x) for x in (s['leg_x'], -s['leg_x'])]
        self.ears = []
        if s['ears']:
            e = s['ears']
            for k in (1, -1):
                self.ears.append(sdf.Ear((e['base'][0] * k, *e['base'][1:]), (e['tip'][0] * k, *e['tip'][1:]), e['width'], e['thick'], e['hollow'], e['turn'] * k, e.get('mouth'), e.get('root', 0.0)))
        self.swell = [*s['lumps'], *(self.roll(s[k], *span) for k, span in (('brow', (28, 152)), ('chin', (208, 332))) if s.get(k))]
        self.lumps = [lambda p, c=c: sdf.chain(p, c['chain']) for c in self.swell]
        self.pieces, self.cloth = [], set()

    def roll(self, B, lo, hi):
        """A roll of the skin along the face's edge, like the padded edge of a hood: the brow over it, the chin under it. It dies
        out towards the temples. rise: how far it stands out; at, thick: its place (1 is the edge of the face) and radius;
        span: from which angle to which it runs; sink: how deep its ends go under; blend: how softly it leaves the skin."""
        a, r = np.radians(np.linspace(*B.get('span', (lo, hi)), 15)), B.get('thick', 0.028)
        x, y = self.on_rim(a, B.get('at', 1.02))
        k = np.sin((a - a[0]) / (a[-1] - a[0]) * np.pi)
        if 'sink' in B:
            # laid along the skin's own normal: straight back from the front, the ends would swell out of the sides of the head
            p = np.stack([x, y, self.skin_z(x, y)], 1)
            p += sdf.normals(self.torso, p) * (B['rise'] * k - B['sink'] * (1 - k) - r)[:, None]
            return {'chain': [(*q, r) for q in p.tolist()], 'blend': B.get('blend', 0.024)}
        z = self.skin_z(x, y) - r + B['rise'] * k - 0.016 * (1 - k)
        return {'chain': [(*q, r) for q in np.stack([x, y, z], 1).tolist()], 'blend': B.get('blend', 0.024)}

    def bumpy(self, f, p, by=0.0):
        """f with the figure's lumps (a tail, a muzzle, a hump) grown onto it."""
        for a, c in zip(self.lumps, self.swell):
            f = sdf.smin(f, a(p) - by, c['blend'])
        return f

    def swollen(self, p, by):
        """The torso, `by` metres thicker all round. torso(p) - by would leave a wart on the crown, where the sections close to a point."""
        rows = np.array(self.s['body'], float)
        mid, half = (rows[0, 0] + rows[-1, 0]) / 2, (rows[0, 0] - rows[-1, 0]) / 2
        rows = np.stack([mid + (rows[:, 0] - mid) * (1 + by / half), rows[:, 1] * (1 + by / rows[:, 1].max()), rows[:, 2] * (1 + by / rows[:, 2].max()), rows[:, 3]], 1)
        return sdf.stack(p, rows, self.s['square'])

    def skin(self, p):
        b = self.s['blend']
        f = self.torso(p)
        for a in self.arms:
            f = sdf.smin(f, a(p), b['arm'])
        for a in self.legs:
            f = sdf.smin(f, a(p), b['leg'])
        for a in self.ears:
            f = sdf.smin(f, a(p), b['ear'])
        return self.bumpy(f, p)

    def trunk(self, p, by=0.0):
        """The skin without the arms, `by` metres thicker: in their place a shoulder that stays when they are raised."""
        b = self.s['blend']
        f = self.swollen(p, by) if by else self.torso(p)
        for a in (self.arm, [(-x, y, z, r) for x, y, z, r in self.arm]):
            f = sdf.smin(f, sdf.chain(p, a[:3]) + 0.016 - by, b['arm'])
        for a in self.legs:
            f = sdf.smin(f, a(p) - by, b['leg'])
        for a in self.ears:
            f = sdf.smin(f, a(p) - by, b['ear'])
        return self.bumpy(f, p, by)

    def posed(self, lift, out):
        """The plain skin as a function of points, both arms turned by the rig's lift and out (radians)."""
        j = np.array(self.s['joints']['Joint_Arm'], float)
        turn = self.turned(lift, out)

        def f(p):
            d = self.torso(p)
            for leg in self.legs:
                d = sdf.smin(d, leg(p), self.s['blend']['leg'])
            for side in (1, -1):
                q = p * [side, 1, 1]
                d = sdf.smin(d, self.arms[0]((q - j) @ turn + j), self.s['blend']['arm'])
            return d
        return f

    # ---- the face opening: 1 on its edge
    def rim(self, p):
        F = self.s['face']
        y = (p[:, 1] - F['y']) / F['hy']
        x = p[:, 0] / (F['hx'] * (1 - F['narrow'] * np.clip(y, -1.2, 1.2)))
        r = (np.abs(x) ** F['square'] + np.abs(y) ** F['square']) ** (1 / F['square'])
        return np.where(p[:, 2] > 0.0, r, 9.0)

    def on_rim(self, a, r):
        F = self.s['face']
        c, s = np.cos(a), np.sin(a)
        k = (np.abs(c) ** F['square'] + np.abs(s) ** F['square']) ** (-1 / F['square']) * r
        return k * c * F['hx'] * (1 - F['narrow'] * k * s), F['y'] + k * s * F['hy']

    def lip_z(self, x, y):
        """How far the front of the skin reaches just outside the face: over a brow that is brushed back, onto its roll."""
        return self.skin_z(x, y, self.trunk if (self.s.get('brow') or {}).get('lay') else None)

    def skin_z(self, x, y, solid=None):
        o = np.stack([x, y, np.zeros_like(x)], 1)
        return sdf.cast(solid or self.torso, o, np.tile([0.0, 0, 1], (len(x), 1)), far=0.6)

    def face_z(self, x, y):
        r = np.clip(self.rim(np.stack([x, y, np.ones_like(x)], 1)), 0, 1.3)
        # past the opening it stays close under the skin, so that no look from aside finds a gap
        return self.skin_z(x, y) + self.s['face']['bulge'] * (1 - np.minimum(r, 1) ** self.s['face'].get('dome', 2.4)) - 0.016 * smooth(0.90, 1.03, r)

    # ---- which joint carries a point, for skin and clothes alike
    def along(self, p, k):
        """How far down arm k a point lies: 0 at the shoulder, 1 at the end of the hand."""
        a = np.array(self.s['arm'])[:, :3] * ([1, 1, 1] if k == 0 else [-1, 1, 1])
        d = a[-1] - a[0]
        return (p - a[0]) @ d / (d @ d)

    def arm_share(self, p, k):
        """How much of arm k's turn a point of the arm or its sleeve takes: with flesh, its root turns no further than the shoulder round it."""
        T = self.s['flesh']['share']
        return T + (1 - T) * smooth(0.02, 0.40, self.along(p, k))

    def shoulder_share(self, p, k):
        """How much of arm k's turn the trunk round the shoulder takes. It fades out below the joint: a side that
        followed the arm all the way down would be drawn into a web."""
        F = self.s['flesh']
        side = [1, 1, 1] if k == 0 else [-1, 1, 1]
        j = np.array(self.s['joints']['Joint_Arm'], float) * side
        d = np.array([0.07, -0.07, -0.02]) * side
        t = np.clip((p - j) @ d / (d @ d), 0, 1)
        far = np.linalg.norm(p - j - t[:, None] * d, axis=1)
        share = F['share'] * smooth(F['reach'], 0.07, far) * smooth(j[1] - F['below'], j[1] - 0.02, p[:, 1])
        if F.get('above'):
            share *= smooth(j[1] + F['above'], j[1] - 0.02, p[:, 1])
        return np.where((p[:, 0] * side[0] > 0.1) & (share > 0.004), share, 0.0)

    def weights(self, p, arm_only=None, part=None, flesh=True):
        """(bone, 0, share): what is not carried by a limb goes with the body. arm_only: 0|1, a sleeve.
        part: for each point of the skin the arm (1|2) it belongs to, 0 for the trunk.
        flesh: False for whose limb a point is, which the lie of the pile and the cuts of its plan go by."""
        flesh = flesh and self.s.get('flesh')
        n = len(p)
        out = np.zeros((n, 3))
        body = self.torso(p)
        best = np.zeros(n)
        J = self.s['joints']

        def give(bone, w):
            nonlocal best
            m = w > best
            out[m, 0] = bone; best = np.where(m, w, best)
        for k, a in enumerate(self.arms):
            if arm_only != k:
                continue
            give(1 + k, self.arm_share(p, k) if flesh else smooth(0.10, 0.40, self.along(p, k)))
        if arm_only is None:
            for k in range(2):
                sgn = 1 if k == 0 else -1
                give(3 + k, smooth(J['Leg'][1] + 0.055, J['Leg'][1] - 0.060, p[:, 1]) * smooth(-0.012, 0.045, p[:, 0] * sgn))
            for k, e in enumerate(self.ears):
                give(5 + k, smooth(0.0, 0.05, body) * smooth(0.05, 0.0, e(p)))
            for k in range(2 if flesh else 0):
                give(1 + k, self.shoulder_share(p, k))
        out[:, 2] = best
        if part is not None:
            out[part > 0, 0], out[part > 0, 2] = part[part > 0], 1.0
            for k in range(2 if flesh else 0):
                out[part == 1 + k, 2] = self.arm_share(p[part == 1 + k], k)
        return out

    def fold(self, p, k):
        """1 in the groove between hand k and its thumb, which opens towards the thumb's tip."""
        q, t = p * ([1, 1, 1] if k == 0 else [-1, 1, 1]), np.array(self.s['thumb'])[:, :3]
        way = t[-1] - t[0]
        apart = np.abs(sdf.chain(q, self.arm) - sdf.chain(q, self.s['thumb']))
        return smooth(0.014, 0.002, apart) * smooth(0.25, 0.75, (q - t[0]) @ way / (way @ way)) * smooth(0.03, 0.01, np.abs(self.arms[0](q)))

    # ---- the fur
    def hair(self, p, n, w):
        """Direction (times tilt) and length of the hair at points of the skin."""
        F = self.s['fur']
        d = np.tile([0.0, -1.0, 0.0], (len(p), 1))
        length = np.where(p[:, 1] > 0.15, F['head'], F['length'])
        for k in range(2):
            a = np.array(self.s['arm'])[:, :3] * ([1, 1, 1] if k == 0 else [-1, 1, 1])
            ax = unit(a[-1] - a[0])
            on = (w[:, 0] == 1 + k) * w[:, 2]
            d += on[:, None] * (ax * 1.4 - d) * 0.9
            along = self.along(p, k)
            length = np.where(on > 0.2, F['arm'] + (F['hand'] - F['arm']) * smooth(0.55, 0.84, along), length)
            if F.get('crease'):
                length *= 1 - F['crease'] * self.fold(p, k) * (on > 0.2)     # long pile would close it
        foot = smooth(-0.56, -0.68, p[:, 1])
        length = length + (F['foot'] - length) * foot
        length = np.where((n[:, 1] < -0.6) & (p[:, 1] < -0.70), 0.004, length)
        # between the legs the pile is pressed short
        length *= 1 - 0.5 * smooth(0.07, 0.0, np.abs(p[:, 0])) * smooth(-0.50, -0.58, p[:, 1])
        for k, e in enumerate(self.ears):
            on = (w[:, 0] == 5 + k) * w[:, 2]
            x, y, z = e.local(p)
            d += on[:, None] * (e.y * 1.2 - d)
            inner = smooth(0.2, 0.7, n @ e.z) * smooth(0.0, 0.03, y)
            # short in the hollow, and running out at the tip, which would be a stump otherwise
            ends = 1 - 0.62 * smooth(0.55, 1.0, y / e.h)
            length = length + (F['ear'] * (1 - 0.55 * inner) * ends - length) * on
        # round the face the hair is brushed away from it
        r = self.rim(p)
        fore = smooth(0.02, 0.17, p[:, 2])                              # the sides of the head know nothing of the face
        near = smooth(1.75, 1.15, r) * (0.35 + 0.65 * smooth(0.95, 1.12, r)) * fore
        c = np.stack([p[:, 0], p[:, 1] - self.s['face']['y'], np.zeros(len(p))], 1)
        d = d * (1 - near[:, None]) + unit(c) * 1.05 * near[:, None]
        length = length + (F['rim'] - length) * smooth(1.34, 1.02, r) * fore
        # the last hairs fall over the edge and break its line on the skin
        over = np.clip(smooth(1.055, 0.975, r) * fore * (0.78 + 0.35 * noise3(p, 0.03, 9)), 0, 1)
        if (self.s.get('brow') or {}).get('lay'):
            over *= 1 - smooth(0.0, 0.5, unit(c)[:, 1])        # a brow brushed back has no parting along its lip
        d = d * (1 - over[:, None]) - unit(c) * 0.95 * over[:, None]
        length = length * (1 + 0.25 * over)
        # over the forehead the pile is long and stands forward, like the brim of a hood
        if self.s.get('brow'):
            brow = smooth(0.15, 0.75, unit(c)[:, 1]) * fore * smooth(1.75, 1.15, r) * (1.0 if self.s['brow'].get('lay') else smooth(0.98, 1.06, r))
            length = length + (self.s['brow']['hair'] - length) * brow
            d = d * (1 - brow)[:, None] + unit(c) * (self.s['brow'].get('lay', 0.0) * brow)[:, None]
        # the lie of a real pile wanders
        t = d - n * (d * n).sum(1, keepdims=True)
        a = 0.42 * noise3(p, 0.16, 3) + 0.30 * noise3(p, 0.06, 4)
        b = np.cross(n, t)
        t = t * np.cos(a)[:, None] + b * np.sin(a)[:, None]
        l = np.linalg.norm(t, axis=1, keepdims=True)
        t = t * F['tilt'] / np.maximum(l, 0.55) * (1 + 0.25 * noise3(p, 0.09, 5))[:, None]
        length = length * (1 + 0.16 * noise3(p, 0.05, 6))
        return np.concatenate([t, length[:, None]], 1)

    def build_skin(self):
        """Points, faces, normals and the part (0 trunk, 1|2 arm) of each point. An arm is a sheet of its
        own that turns in the shoulder like a doll's: in one sheet with the side, the skin of the
        armpit would be drawn out into a web when the arm goes up."""
        lo, hi = np.min([b[:3] for b in self.arm], 0) - 0.16, np.max([b[:3] for b in self.arm], 0) + 0.16
        whole = self.s['faces']
        parts = [self.sheet(self.trunk, *self.around_trunk(), round(whole * 0.76))]
        v, f, n = self.sheet(self.arms[0], lo, hi, round(whole * 0.14))
        # what never leaves the shoulder needs no skin
        out = self.emerges(v)
        f = [t for t in f if any(out[i] for i in t)]
        use = np.unique([i for t in f for i in t]); new = -np.ones(len(v), int); new[use] = np.arange(len(use))
        v, n, f = v[use], n[use], [[int(new[i]) for i in t] for t in f]
        flip = np.array([-1, 1, 1])
        parts += [(v, f, n), (v * flip, [t[::-1] for t in f], n * flip)]
        V, F, N, P = [], [], [], []
        for k, (v, f, n) in enumerate(parts):
            F += [[i + sum(map(len, V)) for i in t] for t in f]
            V.append(v); N.append(n); P.append(np.full(len(v), k))
        return np.concatenate(V), F, np.concatenate(N), np.concatenate(P)

    def emerges(self, v):
        """Which points of the left arm or its sleeve come out of the trunk in some pose of the arm."""
        ball = np.array(self.s['joints']['Joint_Arm'])
        out = np.zeros(len(v), bool)
        for lift, side in ((0, 0), (1.2, 0), (2.4, 0), (0, -0.5), (1.2, -0.5), (2.4, -0.5), (0, 0.9), (1.4, 0.9), (2.6, 0.9)):
            out |= self.trunk((v - ball) @ self.turned(lift, side).T + ball) > -0.022
        return out

    def around_trunk(self):
        """The corners of a box that holds the trunk, the legs and the ears, whatever their size."""
        lo, hi = [np.array([-0.70, -0.80, -0.45])], [np.array([0.70, 0.90, 0.45])]
        for y, w, d, z in self.s['body']:
            lo.append([-w - 0.1, y - 0.1, z - d - 0.1]); hi.append([w + 0.1, y + 0.1, z + d + 0.1])
        for y, w, d, z in self.s['leg']:
            r = self.s['leg_x'] + w + 0.1
            lo.append([-r, y - 0.05, z - d - 0.1]); hi.append([r, y + 0.1, z + d + 0.1])
        if self.s['ears']:
            e = self.s['ears']; r = max(e['width'], e['thick']) + 0.06
            for x, y, z in (e['base'], e['tip']):
                lo.append([-abs(x) - r, y - r, z - r]); hi.append([abs(x) + r, y + r, z + r])
        for x, y, z, r in (b for c in self.s['lumps'] for b in c['chain']):
            lo.append([x - r - 0.1, y - r - 0.1, z - r - 0.1]); hi.append([x + r + 0.1, y + r + 0.1, z + r + 0.1])
        return np.min(lo, 0), np.max(hi, 0)

    @staticmethod
    def turned(lift, out):
        """The browser's turn of an arm, Rx(-lift) Rz(out), for column vectors."""
        cl, sl, co, so = math.cos(lift), math.sin(lift), math.cos(out), math.sin(out)
        return np.array([[1, 0, 0], [0, cl, sl], [0, -sl, cl]]) @ np.array([[co, -so, 0], [so, co, 0], [0, 0, 1]])

    def sheet(self, solid, lo, hi, faces):
        v, q = sdf.nets(solid, tuple(lo), tuple(hi), 0.0115)
        ob = None
        # the remesher wants one closed sheet and refuses some for reasons it does not give; a slightly
        # different voxel size gets past that
        for size in (0.0105, 0.0100, 0.0112, 0.0095, 0.0120, 0.0090):
            me = bpy.data.meshes.new('skin'); me.from_pydata(v.tolist(), [], q.tolist()); me.update()
            ob = bpy.data.objects.new('skin', me); bpy.context.scene.collection.objects.link(ob)
            for o in bpy.context.selected_objects:
                o.select_set(False)
            bpy.context.view_layer.objects.active = ob; ob.select_set(True)
            me.remesh_voxel_size = size
            bpy.ops.object.voxel_remesh()
            if 'FINISHED' in bpy.ops.object.quadriflow_remesh(mode='FACES', target_faces=faces, use_mesh_symmetry=False, use_preserve_boundary=False, seed=1):
                break
            bpy.data.objects.remove(ob)
        else:
            raise RuntimeError('the skin could not be remeshed into quads: something on it is thinner than 1 cm or cut through, most often an ear. Make it wider or its hollow shallower, or put a small ball in its tip (lumps)')
        me = ob.data
        v = np.array([p.co for p in me.vertices]); f = [list(p.vertices) for p in me.polygons]
        v = sdf.project(solid, v)
        n = sdf.normals(solid, v)
        # wound so that the fronts look outwards
        k = sum(float(np.cross(v[t[1]] - v[t[0]], v[t[2]] - v[t[0]]) @ n[t[0]] > 0) for t in f) / len(f)
        if k < 0.5:
            f = [t[::-1] for t in f]
        bpy.data.objects.remove(ob)
        return v, f, n

    def unwrap(self, v, f, n, w):
        """Hair roots are laid out in metres on a flat plan; its cuts vanish in the pile."""
        # every limb opens into a front and a back
        lab = []
        for t in f:
            c = v[t].mean(0); m = n[t].mean(0); b = int(np.bincount([int(w[i, 0]) if w[i, 2] > 0.5 else 0 for i in t]).argmax())
            side = 0 if b == 0 else 1
            front = m[2] > 0
            lab.append((b, bool(front), bool(c[0] > 0) if b == 0 else False, bool(c[1] > 0.12) if b == 0 else False))
        me = bpy.data.meshes.new('u'); me.from_pydata(v.tolist(), [], f); me.update()
        ob = bpy.data.objects.new('u', me); bpy.context.scene.collection.objects.link(ob)
        bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
        for e in bm.edges:
            l = {lab[x.index] for x in e.link_faces}
            e.seam = len(l) > 1
        bm.to_mesh(me); bm.free()
        me.uv_layers.new(name='UVMap')
        for o in bpy.context.selected_objects:
            o.select_set(False)
        ob.select_set(True); bpy.context.view_layer.objects.active = ob
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
        bpy.ops.uv.unwrap(method='MINIMUM_STRETCH', margin=0.005, no_flip=True)
        bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
        uv = np.empty(len(me.loops) * 2); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
        lv = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', lv)
        a3 = a2 = 0
        for p in me.polygons:
            a3 += p.area
            q = uv[list(p.loop_indices)]
            a2 += abs(sum(q[i - 1][0] * q[i][1] - q[i][0] * q[i - 1][1] for i in range(len(q)))) / 2
        uv *= math.sqrt(a3 / a2)
        faces = [list(p.loop_indices) for p in me.polygons]
        bpy.data.objects.remove(ob)
        # corners that share a point and a plan position are one vertex
        key = np.concatenate([lv[:, None], np.round(uv * 1e4)], 1)
        _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True)
        back = back.ravel()
        return lv[first], uv[first], [[int(back[c]) for c in t] for t in faces]

    # ---- everything that can shade something else
    def raised(self, p):
        """Points and normals of a piece with both arms held out in front."""
        J = np.array(self.s['joints']['Joint_Arm'], float)
        a, o = 1.10, 0.10
        turn = np.array([[1, 0, 0], [0, math.cos(a), math.sin(a)], [0, -math.sin(a), math.cos(a)]])
        v, n = p.v.copy(), p.n.copy()
        for bone, side in ((1, 1), (2, -1)):
            out = np.array([[math.cos(o), -math.sin(o) * side, 0], [math.sin(o) * side, math.cos(o), 0], [0, 0, 1]])
            k = (np.where(p.skin[:, 0] == bone, p.skin[:, 2], 0) if p.skin is not None else np.zeros(len(v)))[:, None]
            M = turn @ out; j = J * [side, 1, 1]
            v = v * (1 - k) + ((p.v - j) @ M.T + j) * k; n = unit(n * (1 - k) + (p.n @ M.T) * k)
        return v, n

    def shade(self, solids, rays=120, reach=0.55):
        """Open sky seen from each point: 1 in the open, near 0 in a fold."""
        for up in (False, True):
            self._shade(solids, rays, reach, up)

    def _shade(self, solids, rays, reach, up):
        vs, fs, furry = [], [], []
        base = 0
        for p in solids:
            furry += [p.flow is not None] * len(p.f)
            vs += [tuple(x) for x in (self.raised(p)[0] if up else p.v)]; fs += [[i + base for i in t] for t in p.f]; base += len(p.v)
        tree = BVHTree.FromPolygons(vs, fs)
        g = (1 + 5 ** 0.5) / 2
        i = np.arange(rays) + 0.5
        z = np.sqrt(1 - i / rays); r = np.sqrt(i / rays); a = 2 * np.pi * i / g
        H = np.stack([r * np.cos(a), r * np.sin(a), z], 1)
        for p in self.pieces:
            lift = 0.016 if p.flow is None else 0.020
            V, N = self.raised(p) if up else (p.v, p.n)
            ao, cloth = p.ao_up if up else p.ao, p.name in self.cloth
            for k in range(len(p.v)):
                n = N[k]
                t = unit(np.cross(n, [0.0, 1, 0.3])); b = np.cross(n, t)
                o = Vector(V[k] + n * lift)
                s = 0.0
                for h in H:
                    d = Vector(t * h[0] + b * h[1] + n * h[2])
                    hit = tree.ray_cast(o, d, reach)
                    if hit[0] is not None and hit[1] @ d > 0 and (cloth or (p.flow is not None and furry[hit[2]])):
                        s += 0.55                       # inside the next piece of cloth or limb: seen only when that has moved away
                        continue
                    # the floor sends light back, but not into the line where a sole stands on it
                    floor = (FLOOR - o.y) / d.y if d.y < -1e-3 else reach
                    s += min(1.0, hit[3] / reach) * 0.8 if hit[0] is not None else 0.25 + 0.75 * smooth(0.0, 0.22, floor)
                ao[k] = s / rays
            if p.flow is not None:
                # pile swallows more light in a hollow than its skin alone would
                for e in self.ears if (self.s['ears'] or {}).get('dusk') else ():
                    ao *= 1 - self.s['ears']['dusk'] * smooth(0.10, 0.65, e.depth(V)) * smooth(0.0, 0.4, N @ e.z)
                if self.s['fur'].get('crease'):
                    for k in range(2):
                        ao *= 1 - 0.48 * self.fold(p.v, k) * (p.skin[:, 0] == 1 + k)
                # the soles are seen when it sits, and then they face the room
                sole = smooth(-0.5, -0.8, N[:, 1]) * smooth(-0.66, -0.72, V[:, 1])
                # and the arm slides over the skin round its root, which is hidden in neither pose alone
                root = np.zeros(len(ao))
                for k in range(2):
                    j = np.array(self.s['joints']['Joint_Arm'], float) * ([1, 1, 1] if k == 0 else [-1, 1, 1])
                    root = np.maximum(root, smooth(0.21, 0.13, np.linalg.norm(p.v - j, axis=1)))
                ao[:] = np.maximum(ao, np.maximum(0.86 * sole, (0.74 if up else 0.60) * root))


def revolve_patch(fn, nr, na):
    """Polar grid of fn(r 0..1, angle): the middle, then rings; faces look along +z."""
    r = np.concatenate([[0.0], np.repeat((np.arange(nr) + 1) / nr, na)])
    a = np.concatenate([[0.0], np.tile(np.arange(na) * 2 * np.pi / na, nr)])
    f = [[0, 1 + i, 1 + (i + 1) % na] for i in range(na)]
    for j in range(nr - 1):
        for i in range(na):
            b, c = 1 + j * na, 1 + (j + 1) * na
            f.append([b + i, c + i, c + (i + 1) % na, b + (i + 1) % na])
    return fn(r, a), f


def quad_grid(nu, nv, flip=False):
    f = []
    for j in range(nv):
        for i in range(nu):
            a = j * (nu + 1) + i
            q = [a, a + 1, a + nu + 2, a + nu + 1]
            f.append(q[::-1] if flip else q)
    return f


def mesh_normals(v, f):
    n = np.zeros_like(v)
    for t in f:
        a = np.cross(v[t[1]] - v[t[0]], v[t[2]] - v[t[0]]) + (np.cross(v[t[2]] - v[t[0]], v[t[3]] - v[t[0]]) if len(t) == 4 else 0)
        for i in t:
            n[i] += a
    return unit(n)


def oriented(v, f, n):
    """Faces wound to agree with the wanted normals."""
    out = []
    for t in f:
        a = np.cross(v[t[1]] - v[t[0]], v[t[2]] - v[t[0]])
        out.append(t if a @ (n[t[0]] + n[t[1]] + n[t[2]]) >= 0 else t[::-1])
    return out
