"""Writes the scene as a small GLB: quantised positions, two uv sets, colours, no textures.

A node per object keeps its name, place and extras; the mesh below it carries the quantisation scale.
Materials go out by name only; the browser builds them from materials.json.
"""
import json
import os
import struct
import subprocess

import numpy as np

PACK = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'scripts', 'pack_glb.mjs')


def _axes(p):
    """Blender (x, y, z) to glTF (x, z, -y)."""
    return np.stack([p[:, 0], p[:, 2], -p[:, 1]], 1)


def primitives(me, want_color):
    """Per material: (positions, normals, uv, lm uv, colours or None, indices), corners merged."""
    me.calc_loop_triangles()
    nl = len(me.loops)
    lv = np.empty(nl, np.int32); me.loops.foreach_get('vertex_index', lv)
    co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    nr = np.empty(nl * 3, np.float32); me.corner_normals.foreach_get('vector', nr); nr = nr.reshape(-1, 3)
    uv = np.empty(nl * 2, np.float32); me.uv_layers['UVMap'].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    lm = np.empty(nl * 2, np.float32); me.uv_layers['LM'].data.foreach_get('uv', lm); lm = lm.reshape(-1, 2)
    col = np.empty(nl * 4, np.float32); me.color_attributes['Color'].data.foreach_get('color', col); col = col.reshape(-1, 4)
    nt = len(me.loop_triangles)
    tri = np.empty(nt * 3, np.int32); me.loop_triangles.foreach_get('loops', tri); tri = tri.reshape(-1, 3)
    mi = np.empty(nt, np.int32); me.loop_triangles.foreach_get('material_index', mi)
    out = []
    for k, m in enumerate(me.materials):
        t = tri[mi == k]
        if not len(t):
            continue
        used, inv = np.unique(t.ravel(), return_inverse=True)
        key = np.concatenate([lv[used, None].astype(np.float32), np.round(nr[used] * 120), np.round(uv[used] * 4000), np.round(lm[used] * 30000),
                              np.round(col[used] * 400) if want_color(m.name) else np.zeros((len(used), 1), np.float32)], 1)
        _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True)
        ids = used[first]
        out.append((m.name, co[lv[ids]], nr[ids], uv[ids], lm[ids], col[ids] if want_color(m.name) else None, back.ravel()[inv.ravel()]))
    return out


class Glb:
    def __init__(self):
        self.bin = bytearray()
        self.j = {'asset': {'version': '2.0', 'generator': 'studio'}, 'scene': 0, 'scenes': [{'nodes': []}], 'nodes': [], 'meshes': [],
                  'materials': [], 'accessors': [], 'bufferViews': [], 'extensionsUsed': ['KHR_mesh_quantization'],
                  'extensionsRequired': ['KHR_mesh_quantization']}
        self.mat = {}

    def view(self, data, target, stride=None):
        while len(self.bin) % 4:
            self.bin.append(0)
        v = {'buffer': 0, 'byteOffset': len(self.bin), 'byteLength': len(data), 'target': target}
        if stride:
            v['byteStride'] = stride
        self.bin += data
        self.j['bufferViews'].append(v)
        return len(self.j['bufferViews']) - 1

    def accessor(self, arr, comp, kind, norm=False, target=34962, bounds=False):
        """arr: 2-d array already of its final dtype, padded to a multiple of 4 bytes a row."""
        n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[kind]
        stride = arr.dtype.itemsize * (arr.shape[1] if arr.ndim > 1 else 1)
        a = {'bufferView': self.view(arr.tobytes(), target, stride if target == 34962 else None), 'componentType': comp, 'count': len(arr), 'type': kind}
        if norm:
            a['normalized'] = True
        if bounds:
            a['min'] = arr[:, :n].min(0).tolist(); a['max'] = arr[:, :n].max(0).tolist()
        self.j['accessors'].append(a)
        return len(self.j['accessors']) - 1

    def material(self, name):
        if name not in self.mat:
            self.mat[name] = len(self.j['materials'])
            self.j['materials'].append({'name': name})
        return self.mat[name]

    def mesh(self, name, prims, baked=True):
        """Returns (mesh index, offset, scale). baked: it has charts in the light map."""
        P = np.concatenate([_axes(p[1]) for p in prims])
        lo, hi = P.min(0), P.max(0)
        c, s = (lo + hi) / 2, float(max((hi - lo).max() / 2, 1e-4)) * 1.0001
        out = []
        for m, co, nr, uv, lm, col, ix in prims:
            q = np.zeros((len(co), 4), np.int16); q[:, :3] = np.round((_axes(co) - c) / s * 32767)
            n = np.zeros((len(co), 4), np.int8); n[:, :3] = np.round(_axes(nr) * 127)
            u = uv.astype(np.float32).copy(); u[:, 1] = 1 - u[:, 1]
            l = np.clip(np.stack([lm[:, 0], 1 - lm[:, 1]], 1), 0, 1)
            at = {'POSITION': self.accessor(q, 5122, 'VEC3', True, bounds=True), 'NORMAL': self.accessor(n, 5120, 'VEC3', True),
                  'TEXCOORD_0': self.accessor(u, 5126, 'VEC2')}
            if baked:
                at['TEXCOORD_1'] = self.accessor(np.round(l * 65535).astype(np.uint16), 5123, 'VEC2', True)
            if col is not None:
                at['COLOR_0'] = self.accessor(np.round(np.clip(col, 0, 1) * 65535).astype(np.uint16), 5123, 'VEC4', True)
            big = len(co) > 65535
            ix = ix.astype(np.uint32 if big else np.uint16)
            out.append({'attributes': at, 'indices': self.accessor(ix, 5125 if big else 5123, 'SCALAR', target=34963), 'material': self.material(m)})
        self.j['meshes'].append({'name': name, 'primitives': out})
        return len(self.j['meshes']) - 1, c.tolist(), s

    def node(self, name, matrix=None, extras=None, parent=None, **kw):
        n = {'name': name, **kw}
        if extras:
            n['extras'] = extras
        self.j['nodes'].append(n)
        i = len(self.j['nodes']) - 1
        if parent is None:
            self.j['scenes'][0]['nodes'].append(i)
        else:
            self.j['nodes'][parent].setdefault('children', []).append(i)
        return i

    def save(self, path):
        while len(self.bin) % 4:
            self.bin.append(0)
        self.j['buffers'] = [{'byteLength': len(self.bin)}]
        js = json.dumps(self.j, separators=(',', ':')).encode()
        js += b' ' * (-len(js) % 4)
        with open(path, 'wb') as f:
            f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(self.bin)))
            f.write(struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(self.bin), 0x004E4942) + self.bin)
        try:
            subprocess.run(['node', PACK, os.path.abspath(path)], check=True, capture_output=True, text=True)
        except (OSError, subprocess.CalledProcessError) as e:
            print(f'{path} is left unpacked: it works, but is about twice the download. Run `npm i`, then `node scripts/pack_glb.mjs {path}`.', (getattr(e, 'stderr', '') or str(e)).strip()[-300:])


def quat(yaw):
    import math
    return [0, math.sin(yaw / 2), 0, math.cos(yaw / 2)]
