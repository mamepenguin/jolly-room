"""Jolly: the plain body every other figure starts from. Metres before the instance's scale.

A new figure copies spec() and changes what differs: sections, colours, ears, clothes.
"""

# (y, half width, half depth, z of the middle) of the skin, the fur stands on it
BODY = [
    (0.694, 0.000, 0.000, 0.008), (0.686, 0.096, 0.092, 0.012), (0.660, 0.178, 0.170, 0.020), (0.608, 0.250, 0.241, 0.013), (0.552, 0.300, 0.267, 0.001),
    (0.500, 0.329, 0.288, -0.004), (0.450, 0.343, 0.301, -0.008), (0.400, 0.352, 0.310, -0.008), (0.300, 0.359, 0.318, -0.008), (0.200, 0.363, 0.323, -0.008),
    (0.100, 0.369, 0.343, 0.006), (0.000, 0.374, 0.359, 0.007), (-0.100, 0.385, 0.376, 0.004), (-0.200, 0.404, 0.391, 0.002), (-0.300, 0.423, 0.403, 0.003),
    (-0.390, 0.427, 0.399, 0.004), (-0.450, 0.413, 0.383, 0.008), (-0.505, 0.379, 0.340, 0.002), (-0.550, 0.324, 0.276, -0.002), (-0.582, 0.214, 0.158, 0.000),
    (-0.598, 0.000, 0.000, 0.000),
]
# left side; the right is its mirror image. (x, y, z, radius)
ARM = [(0.290, 0.066, -0.010, 0.122), (0.372, -0.022, -0.008, 0.115), (0.446, -0.134, 0.000, 0.096), (0.506, -0.250, 0.012, 0.086), (0.540, -0.355, 0.022, 0.084), (0.546, -0.442, 0.030, 0.078)]
THUMB = [(0.507, -0.330, 0.050, 0.049), (0.490, -0.374, 0.061, 0.045), (0.481, -0.407, 0.068, 0.035)]
LEG = [
    (-0.420, 0.170, 0.150, 0.000), (-0.520, 0.160, 0.164, 0.000), (-0.600, 0.144, 0.157, 0.002), (-0.645, 0.136, 0.153, 0.006), (-0.685, 0.141, 0.164, 0.018),
    (-0.712, 0.147, 0.175, 0.025), (-0.732, 0.141, 0.170, 0.026), (-0.743, 0.105, 0.130, 0.022), (-0.747, 0.000, 0.000, 0.020),
]

# the slope from the head to the arm stays with the body: an arm that carried it would swing it out behind the shoulder when it goes up
SHOULDERS = [{'chain': [(k * 0.256, 0.145, -0.010, 0.098), (k * 0.300, 0.078, -0.010, 0.097)], 'blend': 0.080} for k in (1, -1)]

def spec():
    return {
        'body': BODY, 'square': 2.08, 'arm': ARM, 'thumb': THUMB, 'leg': LEG, 'leg_x': 0.188, 'ears': None,
        'blend': {'thumb': 0.005, 'arm': 0.080, 'leg': 0.050, 'ear': 0.040},
        'joints': {'Joint_Arm': (0.306, 0.076, 0.022), 'Joint_Elbow': (0.474, -0.186, 0.006), 'Leg': (0.188, -0.550, 0.000), 'Ear': (0.200, 0.560, -0.020)},
        'hand': (0.538, -0.414, 0.040),
        'flesh': {'share': 0.45, 'reach': 0.28, 'below': 0.28},    # the shoulder goes some way with the arm: see shoulder_share in kit/figure.py; None for a doll's joint
        'face': {'y': 0.376, 'hx': 0.292, 'hy': 0.205, 'square': 2.6, 'narrow': 0.12, 'bulge': 0.044, 'dome': 2.0,
                 'eye': (0.142, 0.382, 0.0305), 'mouth': (0.322, 0.080, 0.017), 'blush': (0.154, 0.322, 0.078)},
        'fur': {'length': 0.031, 'head': 0.030, 'arm': 0.027, 'hand': 0.014, 'foot': 0.019, 'ear': 0.024, 'rim': 0.017, 'tilt': 0.85, 'crease': 0.75},
        'faces': 8000,
        'brow': {'rise': 0.022, 'hair': 0.020, 'thick': 0.046, 'at': 1.075, 'span': (0, 180), 'sink': 0.060, 'blend': 0.060, 'lay': 0.6},     # the pile stands out over the face like the brim of a hood; None for a flat one
        'chin': {'rise': 0.002, 'thick': 0.040, 'at': 1.12, 'span': (215, 325), 'sink': 0.050, 'blend': 0.040},     # and rolls out again under it
        'lumps': list(SHOULDERS),                     # {'chain': [(x, y, z, radius), ...], 'blend': m}: a tail, a muzzle
        'garment': None,                 # 'module:Class', made with the Figure: see kit/knitwear.py, kit/plush.py
        'extras': [],                    # 'module:function' of the Figure, a list of pieces that are always there: a beak, toes, a badge
        'accessories': ['Sunglasses', 'Headphones'],
    }
