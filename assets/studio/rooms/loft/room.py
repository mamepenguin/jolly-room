"""A long loft with an L of floor and a kitchen, furnished with the diorama's furniture moved to its own places: what it holds,
where its anchors are, and the lights each bake layer switches on."""
from kit.move import Move, reshade
from ..diorama import room as D, bedding, cozy, decor, seasons, furniture as F, shell as DS
from . import kitchen, town, shell as S

ATLAS, ROOM_FROM = D.ATLAS, D.ROOM_FROM

# where each group of the diorama stands here: round which point of the diorama, and where that point goes
BED = Move(about=(1.58, 1.76), to=(-2.55, 1.50), turn=90)
SHELF = Move(about=(-0.48, 2.592), to=(1.92, 1.992))
DESK = Move(about=(1.92, -1.48), to=(3.22, 1.05))
LOUNGE = Move(about=(-0.75, -0.45), to=(0.95, -1.12))
CORNER = Move(about=(-1.80, 1.16), to=(3.01, -1.62))
HOBBY = Move(about=(-1.72, -2.34), to=(-2.75, -0.42))
DOOR = Move(about=(DS.DOOR['x'], DS.HY), to=(S.DOOR['x'], S.HY))
BOARD = Move(about=(0.62, DS.HY - 0.014), to=(-2.0, S.HY - 0.014))
CLOCK = Move(about=(1.58, DS.HY), to=(0.78, S.HY))
PUMPKINS = Move(about=(-1.36, 0.42), to=(-1.75, -0.45))
CHIME = Move(about=(DS.HX - 0.075, DS.WIN['y'] - 0.30), to=(S.HX - 0.075, -0.60), lift=S.WIN['z1'] - DS.WIN['z1'])
LEAN = Move(about=(1.70, 0.455), to=(0.15, 0.05), turn=-14)
PICTURE = Move(about=(-0.48, DS.HY), to=(1.92, S.HY))
MOVES = {'chair': LOUNGE, 'table': LOUNGE, 'pouf': LOUNGE, 'shelf': SHELF, 'desk': DESK, 'bed': BED, 'corner': CORNER, 'hobby': HOBBY, 'lean': LEAN}

# what the room comes with, of the pieces each place offers
COMES_WITH = dict(chair='steel', shelf='iron', corner='plant', table='square', desk='pipe', bed='box', pouf='knit', hobby='record', lean='skateboard')


def _slot(k):
    s = MOVES[k].slot(D.SLOTS[k], (S.HX, S.HY))
    first = COMES_WITH[k]
    if k == 'hobby':
        s = {**s, 'says': D.about_hobby(s['says'], [0, 0.889, 0.11], None)}
    return {**s, 'pieces': {first: s['pieces'][first], **s['pieces']}}


SLOTS = {k: _slot(k) for k in D.SLOTS}

ANCHORS = {
    **{n: BED.anchor(D.ANCHORS[n]) for n in ('Room_Bed', 'Room_Light_FloorLamp', 'Room_Light_Nightstand')},
    **{n: DESK.anchor(D.ANCHORS[n]) for n in ('Room_Seat_Desk', 'Room_Light_Monitor')},
    'Room_Seat_Table': LOUNGE.anchor(D.ANCHORS['Room_Seat_Table']),
    'Room_Light_Window': (S.HX - 0.25, S.WIN['y'], 1.45, 0),
    'Room_Frame_Min': (-3.75, -2.30, -0.30, 0), 'Room_Frame_Max': (3.75, 2.35, 2.60, 0),
}


def pieces():
    """All builders, and the points of the string lights: there are none here."""
    bed = [F.bed_sheet('Prop_Sheet_Day', True), bedding.sheet_sleep(), F.nightstand(), F.bed_lamp(), F.floor_lamp(),
           bedding.duvet_day(), bedding.duvet_sleep(), bedding.throw(), seasons.mochi()]
    chair = F.office_chair()
    chair.yaw -= 201                      # drawn turned to where one gets off, which is the near side of the desk here
    desk = [F.desk_top(), F.screen(), F.office_chair_base(), chair, cozy.notebook()]
    lounge = [F.meal(), F.basket(), F.yarn_balls()]
    moved = [(BED, bed), (DESK, desk), (LOUNGE, lounge), (SHELF, [F.shelf_top(), decor.shelf_plants()]), (DOOR, [DS.door(), DS.doormat()]),
             (CHIME, [seasons.chime()]), (BOARD, [F.corkboard()]), (PICTURE, [F.painting()]), (CLOCK, [F.clock(), F.clock_face()])]
    p = [S.floor(), S.plinth(), S.footing(), S.walls_back(), S.walls_right(), S.window(), S.window_glass(), S.curtains(),
         town.houses(), town.snow(), kitchen.counter(), kitchen.shelf(), *D.furniture(SLOTS)]
    p += [move.builder(b) for move, group in moved for b in group]
    p += [reshade(PUMPKINS.builder(seasons.pumpkins()), S.HX, S.HY),
          F.slippers('Prop_Slippers_Day', [(*LOUNGE.xy(0.60, -0.36), -4, 1), (*LOUNGE.xy(0.78, -0.40), 6, -1)], True),
          F.slippers('Prop_Slippers_Sleep', [(*BED.xy(0.72, 1.20), 4, 1), (*BED.xy(0.74, 1.03), -4, -1)], False),
          cozy.blanket_worn()]                  # in the frame of the one who wears it
    return p, []


# ---- light layers ---------------------------------------------------------------------------------

UNDER_SHELF = [(kitchen.COUNTER['x'] + dx, S.HY - 0.10, 1.21) for dx in (-0.35, 0.0, 0.35)]


def layers(lamps):
    """As in rooms/diorama/room.py. The names are the diorama's: `fairy` is dark, as no string lights hang here."""
    floor_lamp, nightstand = BED.point((0.20, 2.46, 1.40)), BED.point((0.66, 2.60, 0.52 + 0.165))
    lit = [(p, w, 0.017) for g, p, w, _ in lamps if g == 'fairy']
    strip = [(p, 2.5, 0.03) for p in UNDER_SHELF]
    return {
        'sky': dict(sky=1.0),
        'morning': dict(sun=(-50, 22)),
        'forenoon': dict(sun=(320, 43)),
        'noon': dict(sun=(300, 55)),
        'afternoon': dict(sun=(208, 31)),
        'evening': dict(sun=(196, 17)),
        'lamps': dict(parts=[dict(points=[(floor_lamp, 34, 0.035)] + strip, only=['DIRECT']),
                             dict(points=[(floor_lamp, 17, 0.205), (nightstand, 6.5, 0.125), ((kitchen.COUNTER['x'], S.HY - 0.30, 1.10), 5, 0.12)])]),
        # no lamp of the room: a wide soft light from above, which keeps the evening legible
        'soft': dict(area=((-0.3, -1.0, 3.4), (2.6, 0.9), None, 80)),
        'fairy': dict(points=lit),
        'monitor': dict(area=(DESK.point((2.10, -1.46, 1.10)), (0.42, 0.74), DESK.yaw(90), 14)),
    }


TOGGLES = {**{k: v for k, v in D.TOGGLES.items() if k not in ('Snow_Drifts', 'Season_Daisies')}, 'Snow_Roofs': []}
BESIDE = D.BESIDE
PROBES = dict(lo=(-3.5, -2.15, 0.06), hi=(3.52, 2.12, 2.36), n=(18, 12, 7))
