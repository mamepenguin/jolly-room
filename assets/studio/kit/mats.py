"""Cycles materials from the room pack's materials.json, so that light bounces off the same colours
the browser draws."""
import json
import os

import bpy

APP = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..', 'app'))
TEX = os.path.join(APP, 'textures')


def lin(hexcol):
    h = hexcol.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]


def table(pack):
    """The materials of a room pack: its materials.json with what pack.json says under "materials" laid on it."""
    spec = json.load(open(os.path.join(pack, 'materials.json'), encoding='utf-8'))
    over = json.load(open(os.path.join(pack, 'pack.json'), encoding='utf-8')).get('materials', {})
    return {**spec, **{k: {**spec.get(k, {}), **v} for k, v in over.items()}}


class Mats:
    def __init__(self, spec):
        self.spec = spec
        self.tex = json.load(open(os.path.join(TEX, 'textures.json'), encoding='utf-8'))
        self.made = {}

    def __call__(self, name):
        if name not in self.made:
            if name not in self.spec:
                raise KeyError(f'material {name} is not in materials.json')
            self.made[name] = self._make(name, self.spec[name])
        return self.made[name]

    def size(self, name):
        s = self.spec[name]
        return s.get('size') or (self.tex[s['map']]['size'] if 'map' in s and s['map'] in self.tex else 1)

    def _make(self, name, s):
        m = bpy.data.materials.new(name)
        nt = m.node_tree
        b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
        out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
        N, L = nt.nodes.new, nt.links.new
        col = lin(s['color'])
        socket = None
        alpha = None
        if s.get('map') in self.tex:
            t = self.tex[s['map']]
            img = N('ShaderNodeTexImage')
            img.image = bpy.data.images.load(os.path.join(TEX, f"{s['map']}_d.webp"), check_existing=True)
            uv = N('ShaderNodeUVMap'); uv.uv_map = 'UVMap'
            mp = N('ShaderNodeMapping')
            k = 1 if s.get('uvTexture') else 1 / self.size(name)
            mp.inputs['Scale'].default_value = (k, k, 1)
            L(uv.outputs[0], mp.inputs[0]); L(mp.outputs[0], img.inputs[0])
            mix = N('ShaderNodeVectorMath'); mix.operation = 'MULTIPLY'
            L(img.outputs['Color'], mix.inputs[0])
            mean = [1, 1, 1] if s.get('raw') else t['mean']
            mix.inputs[1].default_value = [c / max(a, 1e-3) for c, a in zip(col, mean)]
            socket = mix.outputs[0]
            if s.get('alpha'):
                alpha = img.outputs['Alpha']
        if s.get('vertexColor') and not s.get('fade'):
            vc = N('ShaderNodeVertexColor'); vc.layer_name = 'Color'
            mix = N('ShaderNodeVectorMath'); mix.operation = 'MULTIPLY'
            L(vc.outputs[0], mix.inputs[0])
            if socket:
                L(socket, mix.inputs[1])
            else:
                mix.inputs[1].default_value = col
            socket = mix.outputs[0]
        if socket:
            L(socket, b.inputs['Base Color'])
        else:
            b.inputs['Base Color'].default_value = (*col, 1)
        b.inputs['Roughness'].default_value = s.get('rough', 0.8)
        # metals too are baked as dull things: a bare metal takes no diffuse light, and its map would be black
        b.inputs['Metallic'].default_value = 0
        b.inputs['Specular IOR Level'].default_value = 0.3
        shader = b.outputs[0]
        if s.get('translucent'):
            tr = N('ShaderNodeBsdfTranslucent'); mx = N('ShaderNodeMixShader')
            mx.inputs[0].default_value = s['translucent']
            if socket:
                L(socket, tr.inputs[0])
            else:
                tr.inputs[0].default_value = (*col, 1)
            L(shader, mx.inputs[1]); L(tr.outputs[0], mx.inputs[2]); shader = mx.outputs[0]
        if s.get('glass') or s.get('crystal'):
            tr = N('ShaderNodeBsdfTransparent'); shader = tr.outputs[0]
        if alpha:
            tr = N('ShaderNodeBsdfTransparent'); mx = N('ShaderNodeMixShader'); cut = N('ShaderNodeMath')
            cut.operation = 'GREATER_THAN'; cut.inputs[1].default_value = 0.45
            L(alpha, cut.inputs[0]); L(cut.outputs[0], mx.inputs[0]); L(tr.outputs[0], mx.inputs[1]); L(shader, mx.inputs[2])
            shader = mx.outputs[0]
        L(shader, out.inputs[0])
        return m
