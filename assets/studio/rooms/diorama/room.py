"""The diorama room: what it holds, where its anchors are, and the lights each bake layer switches on."""
from . import bedding, cozy, decor, garden, seasons, furniture as F, shell as S

ATLAS = 2048

ANCHORS = {   # name: (x, y, z, yaw) in Blender axes
    'Room_Bed': (1.58, 1.805, 0.54, 0), 'Room_Seat_Desk': (1.14, -1.48, 0.50, 90), 'Room_Seat_Table': (-0.75, 0.60, 0.40, 0),
    'Room_Light_Window': (2.05, 0.10, 1.60, 0), 'Room_Light_FloorLamp': (0.16, 2.46, 1.40, 0), 'Room_Light_Nightstand': (0.66, 2.60, 0.69, 0),
    'Room_Light_Monitor': (1.55, -1.48, 1.10, 0), 'Room_Frame_Min': (-2.4, -2.9, -0.45, 0), 'Room_Frame_Max': (2.4, 2.9, 2.85, 0),
}


def pieces():
    """All builders, and the points of the string lights."""
    lamps = []
    p = [S.floor(), S.plinth(), S.turf_edge(), S.island(), S.stones(), garden.drifts(), garden.tufts(), garden.daisies(),
         S.walls_back(), S.walls_right(), S.window(), S.window_glass(), S.curtains(), S.door(), S.doormat(), S.footing(),
         F.bed(), F.bed_sheet('Prop_Sheet_Day', True), F.bed_sheet('Prop_Sheet_Sleep', False, bedding.back), F.nightstand(), F.bed_lamp(), F.bookshelf(), F.shelf_top(), F.floor_lamp(), F.armchair(), F.table(), F.rug(), F.pouf(),
         F.desk(), F.desk_top(), F.screen(), F.office_chair_base(), F.office_chair(), F.telescope(), F.basket(), F.yarn_balls(), F.paper_rolls(),
         F.slippers('Prop_Slippers_Day', [(0.60, -0.36, -4, 1), (0.78, -0.40, 6, -1)], True),
         F.slippers('Prop_Slippers_Sleep', [(0.72, 1.20, -86, 1), (0.74, 1.03, -94, -1)], False),
         F.clock(), F.clock_face(), F.painting(), F.calendar(), F.calendar_page(), F.corkboard(), F.meal(),
         decor.shelf_plants(), decor.sill_plants(), decor.corner_plant(), decor.wreath(), decor.tree(lamps)]
    p += decor.garlands(lamps)
    p += [bedding.duvet_day(), bedding.duvet_sleep(), bedding.throw(), cozy.guitar_rest(), cozy.guitar_played(), cozy.blanket_worn(), cozy.notebook(), *seasons.pieces()]
    return p, lamps


# ---- light layers ---------------------------------------------------------------------------------

def layers(lamps):
    """name: {sky, sun: (azimuth°, elevation°), points: [(xyz, watts, radius)], area: (centre, (w, h), yaw° or None for downwards, watts),
    show: toggles lit in this layer, spp: samples as a multiple of the bake's,
    parts: lights that are baked one after the other and summed, each with `only`: the kind of light taken from it}.
    Azimuth 0 is +x (behind the window wall), 90 is away from the viewer.

    A bulb close to a wall, or inside a shade, makes a small spot so bright that the few samples which find it
    come out as blots. Such a bulb gives its direct light only; the rest comes from something larger."""
    lit = lambda k: [(p, w, 0.017) for g, p, w, _ in lamps if g == k]
    off = lambda k: [(q, w, 0.06) for g, _, w, q in lamps if g == k]
    return {
        'sky': dict(sky=1.0),
        'morning': dict(sun=(-50, 22)),
        'forenoon': dict(sun=(320, 43)),
        'noon': dict(sun=(300, 55)),
        'afternoon': dict(sun=(208, 31)),
        'evening': dict(sun=(196, 17)),
        'lamps': dict(parts=[dict(points=[((0.16, 2.46, 1.40), 34, 0.035)], only=['DIRECT']),
                             dict(points=[((0.16, 2.46, 1.40), 17, 0.205), ((0.66, 2.60, 0.52 + 0.165), 6.5, 0.125)])]),
        # a wide soft light above the open side, as over a table-top set: no lamp of the room, it keeps the evening legible
        'soft': dict(area=((-0.95, -1.25, 3.5), (1.0, 0.8), None, 60)),
        'fairy': dict(parts=[dict(points=lit('fairy'), only=['DIRECT']), dict(points=off('fairy'), only=['INDIRECT'])], spp=2),
        'tree': dict(parts=[dict(points=lit('tree'), only=['DIRECT']), dict(points=off('tree'), only=['INDIRECT'])], spp=2, show=['Xmas_Tree', 'Door_Wreath']),
        'monitor': dict(area=((2.10, -1.46, 1.10), (0.42, 0.74), 90, 14)),
    }


# a toggle is baked with the room but not into it; `without` leaves out what it replaces
TOGGLES = {'Prop_Duvet_Sleep': ['Prop_Duvet_Day'], 'Prop_Sheet_Sleep': ['Prop_Sheet_Day'], 'Prop_Slippers_Day': [], 'Prop_Slippers_Sleep': [], 'Prop_Meal': [], 'Prop_Notebook': [], 'Prop_Guitar_Rest': [], 'Prop_Blanket_Folded': [], 'Snow_Drifts': ['Stones'],
           'Xmas_Tree': [], 'Door_Wreath': [], **{f'Season_{k}': [] for k in ('Daisies', 'Cherry', 'Lemon', 'Maple', 'Pine', 'Pumpkins', 'Mochi', 'Chime')}}
# toggles that are out together: the one is baked in the shade of the other
BESIDE = {'Prop_Sheet_Sleep': ['Prop_Duvet_Sleep'], 'Prop_Duvet_Sleep': ['Prop_Sheet_Sleep']}
PROBES = dict(lo=(-2.55, -3.05, 0.06), hi=(2.22, 2.72, 2.36), n=(12, 14, 7))
