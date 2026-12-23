"""Jolly: the plain body every other figure starts from. Metres before the instance's scale.

A new figure copies spec() and changes what differs: sections, colours, ears, clothes.
"""

# (y, half width, half depth, z of the middle) of the skin, the fur stands on it
BODY = [
    (0.694, 0.000, 0.000, -0.004), (0.686, 0.088, 0.072, -0.004), (0.660, 0.172, 0.142, -0.004), (0.608, 0.254, 0.220, -0.004), (0.552, 0.304, 0.258, -0.006),
    (0.500, 0.332, 0.281, -0.010), (0.450, 0.349, 0.295, -0.012), (0.400, 0.360, 0.303, -0.012), (0.300, 0.370, 0.310, -0.012), (0.200, 0.370, 0.315, -0.012),
    (0.100, 0.366, 0.322, -0.012), (0.000, 0.366, 0.336, -0.012), (-0.100, 0.378, 0.355, -0.009), (-0.200, 0.393, 0.372, -0.005), (-0.300, 0.401, 0.379, -0.002),
    (-0.390, 0.399, 0.369, 0.002), (-0.450, 0.388, 0.346, 0.004), (-0.505, 0.364, 0.300, 0.000), (-0.550, 0.318, 0.240, -0.002), (-0.582, 0.200, 0.145, 0.000),
    (-0.598, 0.000, 0.000, 0.000),
]
# left side; the right is its mirror image. (x, y, z, radius)
ARM = [(0.290, 0.060, -0.010, 0.100), (0.376, -0.020, -0.008, 0.096), (0.446, -0.134, 0.000, 0.088), (0.506, -0.250, 0.012, 0.086), (0.540, -0.355, 0.022, 0.084), (0.546, -0.442, 0.030, 0.078)]
THUMB = [(0.494, -0.372, 0.052, 0.040), (0.470, -0.407, 0.068, 0.039), (0.458, -0.434, 0.078, 0.033)]
LEG = [
    (-0.420, 0.170, 0.150, 0.000), (-0.520, 0.158, 0.164, 0.000), (-0.600, 0.143, 0.158, 0.002), (-0.655, 0.135, 0.154, 0.006), (-0.695, 0.136, 0.158, 0.014),
    (-0.722, 0.136, 0.160, 0.016), (-0.738, 0.126, 0.151, 0.016), (-0.745, 0.085, 0.110, 0.014), (-0.747, 0.000, 0.000, 0.014),
]

def spec():
    return {
        'body': BODY, 'square': 2.25, 'arm': ARM, 'thumb': THUMB, 'leg': LEG, 'leg_x': 0.188, 'ears': None,
        'blend': {'arm': 0.038, 'leg': 0.050, 'ear': 0.040},
        'joints': {'Joint_Arm': (0.306, 0.076, 0.022), 'Joint_Elbow': (0.474, -0.186, 0.006), 'Leg': (0.188, -0.550, 0.000), 'Ear': (0.200, 0.560, -0.020)},
        'hand': (0.538, -0.414, 0.040),
        'face': {'y': 0.382, 'hx': 0.292, 'hy': 0.211, 'square': 2.6, 'narrow': 0.12, 'bulge': 0.024,
                 'eye': (0.142, 0.382, 0.0305), 'mouth': (0.322, 0.080, 0.017), 'blush': (0.154, 0.322, 0.078)},
        'fur': {'length': 0.031, 'head': 0.030, 'arm': 0.027, 'hand': 0.017, 'foot': 0.024, 'ear': 0.024, 'rim': 0.017, 'tilt': 1.05},
        'faces': 8000,
        'brow': {'rise': 0.016, 'hair': 0.030},     # the pile stands out over the face like the brim of a hood; None for a flat one
        'lumps': [],                     # {'chain': [(x, y, z, radius), ...], 'blend': m}: a tail, a muzzle
        'garment': None,                 # 'module:Class', made with the Figure: see kit/knitwear.py, kit/plush.py
        'extras': [],                    # 'module:function' of the Figure, a list of pieces that are always there: a beak, toes, a badge
        'accessories': ['Sunglasses', 'Headphones'],
    }
