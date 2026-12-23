"""The cat: Jolly's body with a cat's ears and an open knitted cardigan."""
from figures import jolly

# a dome that stands up between the ears
CROWN = [(0.697, 0.000, 0.000, 0.000), (0.688, 0.080, 0.068, 0.000), (0.657, 0.158, 0.134, 0.000), (0.614, 0.222, 0.187, 0.000), (0.561, 0.271, 0.226, 0.000), (0.497, 0.306, 0.250, 0.000)]


def spec():
    s = jolly.spec()
    s['body'] = CROWN + [r for r in s['body'] if r[0] < 0.46]
    s['ears'] = {'base': (0.226, 0.566, -0.020), 'tip': (0.312, 0.808, -0.020), 'width': 0.112, 'thick': 0.096, 'hollow': 0.098, 'turn': 0.22}
    s['faces'] = 9000
    s['garment'] = 'kit.knitwear:Cardigan'
    s['cardigan'] = {
        'offset': 0.027, 'sleeve': 0.031, 'hem': -0.485,
        # the free edge from the lower front corner up round the neck: (degrees from the front, y)
        'edge': [(15.0, -0.485), (14.2, -0.36), (14.2, -0.22), (15.6, -0.11), (20.5, -0.02), (31.0, 0.050), (46.0, 0.102), (62.0, 0.150), (82.0, 0.188), (110.0, 0.204), (145.0, 0.207), (180.0, 0.208)],
        'band': 0.046, 'cuff': 0.058, 'arm_end': 0.845,
    }
    return s
