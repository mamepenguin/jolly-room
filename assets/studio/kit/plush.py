"""Garments with a pile of their own (a boa hoodie, a fleece vest), and small solid parts (a beak, toes, a nose, a button)."""
import numpy as np

from kit import sdf
from kit.figure import Piece, noise3


def solid_piece(fig, name, material, solid, lo, hi, step=0.008, bone=0, pile=None):
    """A closed shape given as a distance function in the figure's space (kit/sdf.py), meshed in the box lo..hi.
    step: the size of its faces, a third of its smallest feature or less. bone: the joint that carries it, a number of
    kit.figure.BONES. pile: the length of its hair in m; its material is then named fur_<name in the pack's furs>."""
    v, f = sdf.nets(solid, lo, hi, step)
    cut = [f'{"xyz"[i]} {side}' for i in range(3) for side, at in (('low', v[:, i].min() - lo[i]), ('high', hi[i] - v[:, i].max())) if at < step]
    if cut:
        raise ValueError(f'{name}: the shape is cut open by the box it is meshed in ({", ".join(cut)}); widen lo..hi')
    v = sdf.project(solid, v)
    return furnish(fig, name, material, v, f.tolist(), sdf.normals(solid, v), np.tile([bone, 0.0, 1.0 if bone else 0.0], (len(v), 1)), pile)


def furnish(fig, name, material, v, f, n, w, pile=None, limb=None):
    """Unwraps a sheet in metres and, with a pile, lays its hair as on the body under it.
    limb: whose limb each point is, where that differs from the joints that carry it."""
    limb = w if limb is None else limb
    src, uv, faces = fig.unwrap(v, f, n, limb)
    flow = None
    if pile:
        flow = fig.hair(v, n, limb)
        flow[:, 3] = pile * (1 + 0.16 * noise3(v, 0.05, 31))
        flow = flow[src]
    return Piece(name, material, v[src], faces, n[src], uv, w[src], flow)


class Plush:
    """A second skin over the first, cut off at the hem, the wrists and the neck or, as a hood, round the face.

    spec['plush'] = {
        'offset': 0.020,       how far it stands off the skin; more than half its pile, or the body's hair shows through
        'pile': 0.012,         the length of its hair, 0 for a smooth cloth; how it looks is furs.plush of the character pack
        'hem': -0.42,          the height it ends at below
        'neck': 0.12,          the height it ends at above; None with a hood
        'hood': None,          or the size of the hood's opening against the face's: 1.12 leaves a finger of the body's fur round the face
        'arm_end': 0.70,       where the sleeve ends: 0 the shoulder, 1 the end of the hand, 1.3 over it; None for a vest
        'faces': 6000,
    }"""
    material = 'fur_plush'
    meet = 0.030                                             # over this distance the body's hair shortens towards its edge

    def __init__(self, fig):
        self.fig, self.c, self.made = fig, fig.s['plush'], None

    def whole(self, p):
        c, f = self.c, self.fig.trunk(p, self.c['offset'])
        f = sdf.smax(f, c['hem'] - p[:, 1], 0.020)
        if c['hood']:
            return sdf.smax(f, (c['hood'] - self.fig.rim(p)) * self.fig.s['face']['hy'], 0.020)
        return sdf.smax(f, p[:, 1] - c['neck'], 0.020)

    def sleeve(self, p):
        """The left one; the right is its mirror image."""
        a = np.array(self.fig.s['arm'])[:, :3]
        return sdf.smax(self.fig.arms[0](p) - self.c['offset'], (self.fig.along(p, 0) - self.c['arm_end']) * np.linalg.norm(a[-1] - a[0]), 0.016)

    def sunk(self, v):
        """Which points of the left sleeve stay inside the trunk however the arm is held."""
        return ~self.fig.emerges(v)

    def sheet(self, name, solid, lo, hi, faces, bone, deep):
        """What of a closed shape can be seen: deep(v) tells which points lie inside the body or the rest of the garment."""
        v, f, n = self.fig.sheet(solid, lo, hi, faces)
        gone = deep(v)
        f = [t for t in f if not all(gone[i] for i in t)]
        use = np.unique([i for t in f for i in t]); new = -np.ones(len(v), int); new[use] = np.arange(len(use))
        v, n, f = v[use], n[use], [[int(new[i]) for i in t] for t in f]
        limb = self.fig.weights(v, flesh=False) if not bone else np.tile([bone, 0.0, 1.0], (len(v), 1))
        w = self.fig.weights(v) if not bone else limb.copy()
        if bone and self.fig.s.get('flesh'):
            w[:, 2] = self.fig.arm_share(v, bone - 1)
        if not bone:
            count = {}
            for t in f:
                for i in range(len(t)):
                    e = tuple(sorted((t[i], t[i - 1]))); count[e] = count.get(e, 0) + 1
            self.rims.append(v[np.unique([i for e, k in count.items() if k == 1 for i in e])])
        return furnish(self.fig, name, self.material, v, f, n, w, self.c['pile'], limb)

    def pieces(self):
        if self.made is None:
            self.rims, c = [], self.c
            lo, hi = self.fig.around_trunk()
            # by the torso, not the skin: what an arm hides at rest is bare when it lifts
            self.made = [self.sheet('Plush', self.whole, lo, hi, c['faces'], 0, lambda v: self.fig.torso(v) < -0.012)]
            if c['arm_end']:
                b = np.array(self.fig.arm)
                left = self.sheet('Plush_Sleeve_L', self.sleeve, b[:, :3].min(0) - 0.18, b[:, :3].max(0) + 0.18, c['faces'] // 5, 1,
                                  lambda v: (self.fig.arms[0](v) < -0.012) | self.sunk(v))
                flip = np.array([-1, 1, 1])
                right = Piece('Plush_Sleeve_R', self.material, left.v * flip, [t[::-1] for t in left.f], left.n * flip, left.uv,
                              left.skin + [1, 0, 0], None if left.flow is None else left.flow * [-1, 1, 1, 1])
                self.made += [left, right]
        return self.made

    def covers(self, v, part):
        """Which points of the skin lie under it; part is 0 on the trunk, 1 and 2 on the arms."""
        out = self.whole(v) < -0.5 * self.c['offset']
        for k in range(2):
            out = np.where(part == 1 + k, self.fig.along(v, k) < (self.c['arm_end'] or -9) - 0.03, out)
        return out

    def edges(self):
        self.pieces()
        out = self.rims
        if self.c['arm_end'] and self.c['arm_end'] < 1:
            v = self.made[1].v
            at = v[np.abs(self.fig.along(v, 0) - self.c['arm_end']) < 0.02]
            out = out + [at, at * [-1, 1, 1]]
        return np.concatenate(out)
