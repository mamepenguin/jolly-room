"""A small brown bear in a hoodie of cream boa, with a tail and a nose (instance "bear").

Shows what a figure can have beyond Jolly: other proportions, round ears, a lump (the tail), a garment with a pile of
its own (kit/plush.py) and solid parts (extras).  blender -b --factory-startup -P figure.py -- bear --out /tmp/bear.glb"""
import copy

import numpy as np

from figures import jolly
from kit import sdf
from kit.plush import solid_piece


def spec():
    s = copy.deepcopy(jolly.spec())
    # shorter and rounder than Jolly: the same sections, wider low down
    s['body'] = [(y, w * (1.04 if y < -0.1 else 1.0), d * (1.05 if y < -0.1 else 1.0), z) for y, w, d, z in s['body']]
    # round ears are lumps like the tail: they stay still. Pointed ones that flick are s['ears'], see figures/cat.py
    ear = lambda x: {'chain': [(x, 0.590, -0.030, 0.078), (x * 1.06, 0.635, -0.030, 0.074)], 'blend': 0.030}
    s['lumps'] += [{'chain': [(0, -0.40, -0.385, 0.060), (0, -0.375, -0.448, 0.053)], 'blend': 0.030}, ear(0.245), ear(-0.245)]
    s['flesh'] = {**s['flesh'], 'above': 0.16}          # the hood's edge stays on the face
    s['garment'] = 'kit.plush:Plush'
    s['plush'] = {'offset': 0.020, 'pile': 0.013, 'hem': -0.30, 'neck': None, 'hood': 1.13, 'arm_end': 0.72, 'faces': 7000}
    s['extras'] = ['figures.bear:nose']
    s['head_top'] = 0.73
    s['brow'] = s['chin'] = None         # a hood holds the pile down; standing out, it would break through the hood's edge
    s['accessories'] = ['Headphones']
    return s


def nose(fig):
    F = fig.s['face']
    y = F['mouth'][0] + 0.045
    z = float(fig.face_z(np.array([0.0]), np.array([y]))[0])
    return [solid_piece(fig, 'Nose', 'nose', lambda p: sdf.ellipsoid(p, (0, y, z + 0.004), (0.026, 0.018, 0.016)),
                        (-0.05, y - 0.05, z - 0.04), (0.05, y + 0.05, z + 0.05), step=0.005)]
