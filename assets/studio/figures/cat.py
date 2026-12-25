"""The cat: Jolly's body with a cat's ears and an open knitted cardigan."""
from figures import jolly


def spec():
    s = jolly.spec()
    s['ears'] = {'base': (0.240, 0.566, -0.020), 'tip': (0.326, 0.812, -0.020), 'width': 0.112, 'thick': 0.096, 'hollow': 0.098, 'turn': 0.22, 'root': 0.12}
    s['faces'] = 9000
    s['brow'] = {**s['brow'], 'span': (5, 175)}         # ends above the ears' feet
    s['flesh'] = {**s['flesh'], 'above': 0.065}         # the neck band stays on the neck
    s['garment'] = 'kit.knitwear:Cardigan'
    s['cardigan'] = {
        'offset': 0.014, 'tuck': 0.0, 'sleeve': 0.031, 'hem': -0.485, 'neck': (-0.06, 0.13), 'shoulder': 0.080, 'inset': 0.016, 'under': jolly.SHOULDERS,
        # the free edge from the lower front corner up round the neck: (degrees from the front, y)
        'edge': [(15.0, -0.485), (14.2, -0.36), (14.2, -0.22), (15.6, -0.11), (20.5, -0.02), (31.0, 0.035), (46.0, 0.070), (62.0, 0.105), (82.0, 0.135), (110.0, 0.146), (145.0, 0.146), (180.0, 0.146)],
        'band': 0.046, 'cuff': 0.058, 'arm_end': 0.845,
    }
    return s
