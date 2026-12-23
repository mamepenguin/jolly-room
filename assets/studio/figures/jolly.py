"""Jolly: the plain body every other figure starts from. Metres before the instance's scale.

A new figure copies spec() and changes what differs: sections, colours, ears, clothes.
"""

# (y, half width, half depth, z of the middle) of the skin, the fur stands on it
BODY = [
    (0.664, 0.000, 0.000, 0.000), (0.656, 0.082, 0.070, 0.000), (0.627, 0.166, 0.140, 0.000), (0.590, 0.226, 0.190, 0.000), (0.546, 0.270, 0.226, 0.000),
    (0.490, 0.305, 0.250, 0.000), (0.430, 0.327, 0.264, 0.000), (0.314, 0.345, 0.274, 0.000), (0.198, 0.356, 0.285, 0.000), (0.100, 0.358, 0.298, 0.000),
    (0.000, 0.357, 0.314, 0.000), (-0.100, 0.361, 0.330, 0.002), (-0.207, 0.370, 0.343, 0.004), (-0.323, 0.383, 0.346, 0.004), (-0.400, 0.381, 0.336, 0.004),
    (-0.470, 0.362, 0.312, 0.002), (-0.530, 0.322, 0.272, 0.000), (-0.575, 0.262, 0.215, 0.000), (-0.605, 0.170, 0.140, 0.000), (-0.620, 0.000, 0.000, 0.000),
]
# left side; the right is its mirror image. (x, y, z, radius)
ARM = [(0.292, 0.105, -0.010, 0.104), (0.372, 0.015, -0.008, 0.092), (0.440, -0.110, 0.000, 0.084), (0.482, -0.230, 0.012, 0.082), (0.503, -0.330, 0.022, 0.078), (0.514, -0.422, 0.030, 0.073)]
THUMB = [(0.466, -0.340, 0.052, 0.040), (0.440, -0.376, 0.068, 0.039), (0.426, -0.404, 0.078, 0.033)]
LEG = [
    (-0.420, 0.130, 0.130, 0.000), (-0.520, 0.120, 0.150, 0.000), (-0.600, 0.107, 0.146, 0.002), (-0.655, 0.105, 0.144, 0.006), (-0.695, 0.110, 0.150, 0.014),
    (-0.722, 0.112, 0.153, 0.016), (-0.738, 0.104, 0.144, 0.016), (-0.745, 0.070, 0.105, 0.014), (-0.747, 0.000, 0.000, 0.014),
]


def spec():
    return {
        'body': BODY, 'square': 2.25, 'arm': ARM, 'thumb': THUMB, 'leg': LEG, 'leg_x': 0.184, 'ears': None,
        'blend': {'arm': 0.038, 'leg': 0.050, 'ear': 0.040},
        'joints': {'Joint_Arm': (0.310, 0.090, 0.000), 'Joint_Elbow': (0.462, -0.170, 0.006), 'Leg': (0.184, -0.560, 0.000), 'Ear': (0.200, 0.560, -0.020)},
        'hand': (0.506, -0.392, 0.040),
        'face': {'y': 0.361, 'hx': 0.270, 'hy': 0.194, 'square': 2.7, 'narrow': 0.12, 'bulge': 0.024,
                 'eye': (0.139, 0.357, 0.0285), 'mouth': (0.299, 0.082, 0.017), 'blush': (0.170, 0.283, 0.060)},
        'fur': {'length': 0.031, 'head': 0.030, 'arm': 0.027, 'hand': 0.017, 'foot': 0.024, 'ear': 0.024, 'rim': 0.013, 'tilt': 0.75},
        'faces': 8000,
        'brow': {'rise': 0.016, 'hair': 0.030},     # the pile stands out over the face like the brim of a hood; None for a flat one
        'lumps': [],                     # {'chain': [(x, y, z, radius), ...], 'blend': m}: a tail, a muzzle
        'garment': None,                 # 'module:Class', made with the Figure: see kit/knitwear.py, kit/plush.py
        'extras': [],                    # 'module:function' of the Figure, a list of pieces that are always there: a beak, toes, a badge
        'accessories': ['Sunglasses', 'Headphones'],
    }
