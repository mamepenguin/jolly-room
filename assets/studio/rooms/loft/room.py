"""A long loft with an L of floor: what it holds, where its anchors are, and the lights each bake layer switches on."""
from . import bedding, cozy, decor, kitchen, seasons, town, furniture as F, shell as S

ATLAS = 2048

ANCHORS = {   # name: (x, y, z, yaw) in Blender axes
    'Room_Bed': (-2.045, 1.32, 0.54, 90), 'Room_Seat_Desk': (2.04, 1.27, 0.50, 90), 'Room_Seat_Table': (0.82, -0.45, 0.40, 0),
    'Room_Frame_Min': (-3.35, -2.10, -0.30, 0), 'Room_Frame_Max': (3.35, 2.15, 2.55, 0),
}


def pieces():
    """All builders, and the points of the lamps in the tree."""
    lamps = []
    p = [S.floor(), S.plinth(), S.footing(), S.walls_back(), S.walls_right(), S.window(), S.window_glass(), S.curtains(), S.door(), S.doormat(),
         town.houses(), town.snow(), kitchen.counter(), kitchen.shelf(), kitchen.sconce(),
         F.bed(), F.bed_sheet('Prop_Sheet_Day', True), F.bed_sheet('Prop_Sheet_Sleep', False, bedding.back), F.floor_lamp(), F.armchair(), F.table(), F.rug(), F.pouf(),
         F.desk(), F.desk_top(), F.screen(), F.office_chair_base(), F.office_chair(),
         F.slippers('Prop_Slippers_Day', [(1.72, -0.82, -14, 1), (1.89, -0.89, -4, -1)], True),
         F.slippers('Prop_Slippers_Sleep', [(-1.50, 0.46, 0, 1), (-1.32, 0.44, 6, -1)], False),
         F.clock(), F.clock_face(), F.painting(), F.calendar(), F.calendar_page(), F.corkboard(), F.meal(),
         decor.sill_plants(), decor.corner_plant(), decor.wreath(), decor.tree(lamps),
         bedding.duvet_day(), bedding.duvet_sleep(), bedding.throw(), cozy.blanket_worn(), cozy.notebook(), *seasons.pieces()]
    return p, lamps


# ---- light layers ---------------------------------------------------------------------------------

FLOOR_LAMP = (-0.83, -1.72, 1.40)
SCONCE = (-2.75, 1.88, 1.47)
UNDER_SHELF = [(x, 1.90, 1.21) for x in (0.30, 0.65, 1.00)]


def layers(lamps):
    """name: {sky, sun: (azimuth°, elevation°), points: [(xyz, watts, radius)], area: (centre, (w, h), yaw° or None for downwards, watts),
    show: toggles lit in this layer, spp: samples as a multiple of the bake's, parts: lights baked one after the other and summed}.
    Azimuth 0 is +x (behind the brick wall), 90 is away from the viewer: the sun comes in from the open sides."""
    lit = [(p, w, 0.017) for _, p, w, _ in lamps]
    off = [(q, w, 0.06) for _, _, w, q in lamps]
    shelf = [(p, 2.5, 0.03) for p in UNDER_SHELF]
    return {
        'sky': dict(sky=1.0),
        'morning': dict(sun=(322, 24)),
        'forenoon': dict(sun=(312, 43)),
        'noon': dict(sun=(288, 56)),
        'afternoon': dict(sun=(226, 34)),
        'evening': dict(sun=(202, 18)),
        # the direct light of a bulb from a small point, what the room throws back from a large one: no blots on the walls
        'lamps': dict(parts=[dict(points=[(FLOOR_LAMP, 30, 0.035), (SCONCE, 9, 0.075)] + shelf, only=['DIRECT']),
                             dict(points=[(FLOOR_LAMP, 15, 0.20), (SCONCE, 5, 0.14), ((0.65, 1.70, 1.10), 5, 0.12)])]),
        # no lamp of the room: a wide soft light from above, which keeps the evening legible
        'soft': dict(area=((-0.3, -1.0, 3.4), (2.6, 0.9), None, 80)),
        'tree': dict(parts=[dict(points=lit, only=['DIRECT']), dict(points=off, only=['INDIRECT'])], spp=2, show=['Xmas_Tree', 'Door_Wreath']),
        'monitor': dict(area=((3.00, 1.22, 1.10), (0.42, 0.74), 90, 14)),
    }


# a toggle is baked with the room but not into it; `without` leaves out what it replaces
TOGGLES = {'Prop_Duvet_Sleep': ['Prop_Duvet_Day'], 'Prop_Sheet_Sleep': ['Prop_Sheet_Day'], 'Prop_Slippers_Day': [], 'Prop_Slippers_Sleep': [],
           'Prop_Meal': [], 'Prop_Notebook': [], 'Prop_Blanket_Folded': [], 'Snow_Roofs': [], 'Xmas_Tree': [], 'Door_Wreath': [],
           **{f'Season_{k}': [] for k in ('Cherry', 'Lemon', 'Maple', 'Pine', 'Pumpkins', 'Mochi', 'Chime')}}
# toggles that are out together: the one is baked in the shade of the other
BESIDE = {'Prop_Sheet_Sleep': ['Prop_Duvet_Sleep'], 'Prop_Duvet_Sleep': ['Prop_Sheet_Sleep']}
PROBES = dict(lo=(-3.3, -2.1, 0.06), hi=(3.12, 1.92, 2.3), n=(17, 11, 8))
