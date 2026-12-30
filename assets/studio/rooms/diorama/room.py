"""The diorama room: what it holds, where its anchors are, and the lights each bake layer switches on."""
from . import choices as C, choices_more as M, bedding, cozy, decor, floor_things, garden, hobbies as H, leaning, seasons, furniture as F, shell as S

ATLAS = 2048

ANCHORS = {   # name: (x, y, z, yaw) in Blender axes
    'Room_Bed': (1.58, 1.805, 0.54, 0), 'Room_Seat_Desk': (1.14, -1.48, 0.50, 90), 'Room_Seat_Table': (-0.75, 0.60, 0.40, 0),
    'Room_Light_Window': (2.05, 0.10, 1.60, 0), 'Room_Light_FloorLamp': (0.20, 2.46, 1.40, 0), 'Room_Light_Nightstand': (0.66, 2.60, 0.69, 0),
    'Room_Light_Monitor': (1.55, -1.48, 1.10, 0), 'Room_Frame_Min': (-2.4, -2.9, -0.45, 0), 'Room_Frame_Max': (2.4, 2.9, 2.85, 0),
}



def _arms(x, y, z, *half, round):
    """The two arms of a chair as a body feels them, x to either side of its middle, in the browser's axes."""
    return [{'at': [-0.75 + e * x, y, z], 'half': [*half], 'round': round} for e in (-1, 1)]


_TOP = {'at': [-0.75, 0.53, 0.45], 'half': [0.5, 0.034, 0.5], 'round': 0.5}

_POUF = {'name': 'テーブル脇のクッション', 'seat': ['drink', 'rest'], 'close': {'seat': {'azimuthDeg': -60, 'elevationDeg': 14}}}
_CLOSE = {'stand': {'azimuthDeg': -32, 'elevationDeg': 12}}


def _hobby(name, can=('hobby',), **more):
    """What the pack says of the hobby place with a thing of this name in it."""
    return {'targetsLabel.hobby': name, 'roles.places.hobby': {'name': name, 'stand': [*can], 'close': _CLOSE, **more}}


_PEEK = {'telescope': {'armL.lift': 1.93, 'armL.out': -0.67, 'elbowL.bend': 0.21, 'elbowL.in': -0.08, 'armR.lift': 0.77, 'armR.out': -0.4,
                       'elbowR.bend': 0.0, 'elbowR.in': 0.43, 'eyes.wink': -1}}



def about_hobby(says, telescope, others):
    """`says` of the hobby place with where a smaller body stands at each thing (walk.about of the pack; None for nothing): the
    telescope is as much smaller as that body, about its foot, so the point that stays is its foot."""
    return {p: {**s, 'walk.about.hobby': telescope if p == 'telescope' else others} for p, s in says.items()}


_MUG = {'can': ['drink'], 'near': ['pouf']}
_SAT_ON = dict(knit='編みクッション', zabuton='座布団', leather='革のクッション', beans='ビーズクッション', ottoman='スツール', straw='わらの座', mushroom='きのこのクッション', macaron='マカロンのクッション')
_LOOKED_AT = dict(toys='おもちゃ箱', books='積んだ本', tea='お茶のお膳', cat='眠る猫のぬいぐるみ', none='テーブルの脇')


def _pouf(name, sat):
    return {'targetsLabel.pouf': name, 'roles.places.pouf': _POUF if sat else None, 'roles.props.mug': _MUG if sat else None}


def _lean(name, words=None, worn=None, arms=None):
    """What the pack says with a thing of this name leaning there; `words`, `worn`, `arms`: of one that is played on the bed."""
    return {'targetsLabel.lean': name, 'words': words, 'worn.Prop_Guitar': worn, 'states.playingGuitar': worn and {'show': ['Prop_Guitar'], 'hide': ['Prop_Guitar_Rest']},
            'roles.places.bedEdge.seat': ['read', 'rest', *(['guitar'] if worn else []), 'cozy'], 'roles.places.bedEdge.arms': arms and {'guitar': arms}}


_LEANS = {
    'guitar': _lean('ギター', {'guitar': 'ギター', 'strum': 'ぽろろん'}, *leaning.HELD['guitar']),
    'eguitar': _lean('エレキギター', {'guitar': 'エレキギター', 'strum': 'じゃらん'}, *leaning.HELD['eguitar']),
    'ukulele': _lean('ウクレレ', {'guitar': 'ウクレレ', 'strum': 'ぽろりん'}, *leaning.HELD['ukulele']),
    'shamisen': _lean('三味線', {'guitar': '三味線', 'strum': 'べべん'}, *leaning.HELD['shamisen']),
    'skateboard': _lean('スケートボード'), 'umbrellas': _lean('傘立て'), 'none': _lean('壁ぎわ'),
}

# places for furniture to choose from. `at`: its part of the atlas in texels (left, low, wide, high), which stays where it is, as the
# light of every piece is baked and shipped on its own; the room itself lies above ROOM_FROM. A piece is a builder, or one for each of
# the place's `nodes`; the first is the one the room comes with. `empty`: nothing may stand there. `shades`: only darken the room round them.
# `touch`: what a body can lean on, where the pieces differ in it. `says`: what else the room's pack.json says of a piece, by its place there
SLOTS = {
    'chair': dict(nodes=['Armchair'], at=(0, 0, 608, 400),
                  pieces=dict(green=F.armchair, wood=C.armchair_wood, round=C.armchair_round, **M.ALL['chair']),
                  touch=dict(green=[{'at': [-1.235, 0.48, -0.67], 'half': [0.1, 0.06, 0.41], 'round': 0.05}, {'at': [-0.265, 0.48, -0.67], 'half': [0.1, 0.06, 0.41], 'round': 0.05}],
                             wood=[{'at': [-1.225, 0.535, -0.655], 'half': [0.043, 0.018, 0.43], 'round': 0.015}, {'at': [-0.275, 0.535, -0.655], 'half': [0.043, 0.018, 0.43], 'round': 0.015}],
                             round=[{'at': [-1.2, 0.49, -0.61], 'half': [0.065, 0.06, 0.26], 'round': 0.05}, {'at': [-0.3, 0.49, -0.61], 'half': [0.065, 0.06, 0.26], 'round': 0.05}],
                             steel=_arms(0.465, 0.535, -0.64, 0.026, 0.014, 0.25, round=0.01),
                             rattan=_arms(0.485, 0.55, -0.62, 0.026, 0.03, 0.2, round=0.025),
                             wing=_arms(0.42, 0.4825, -0.675, 0.0675, 0.0475, 0.35, round=0.044))),
    'shelf': dict(nodes=['Bookshelf'], at=(608, 0, 688, 400), pieces=dict(oak=F.bookshelf, white=C.bookshelf_white, iron=C.bookshelf_iron, **M.ALL['shelf'])),
    'corner': dict(nodes=['Corner'], at=(1296, 0, 400, 400), pieces=M.ALL['corner'], empty=True,
                   says={p: {'targetsLabel.corner': n} for p, n in dict(plant='大きな鉢植え', tent='テント', clock='柱時計', none='部屋の角').items()}),
    'table': dict(nodes=['Table', 'Rug'], at=(1696, 0, 352, 400), pieces=dict(round=(F.table, F.rug), **M.ALL['table']),
                  touch=dict(round=[_TOP], drum=[_TOP],
                             square=[{**_TOP, 'half': [0.42, 0.034, 0.42], 'round': 0.012}],
                             stump=[{**_TOP, 'half': [0.49, 0.034, 0.49], 'round': 0.49}])),
    'desk': dict(nodes=['Desk'], at=(0, 400, 464, 272), pieces=dict(white=F.desk, trestle=C.desk_trestle, walnut=C.desk_walnut, **M.ALL['desk'])),
    'bed': dict(nodes=['Bed'], at=(464, 400, 592, 272), pieces=dict(oak=F.bed, iron=C.bed_iron, padded=C.bed_padded, **M.ALL['bed'])),
    'pouf': dict(nodes=['Pouf'], at=(1056, 400, 272, 272), pieces=dict(knit=F.pouf, **M.ALL['pouf'], **floor_things.ALL), empty=True,
                 says={**{p: _pouf(n, True) for p, n in _SAT_ON.items()}, **{p: _pouf(n, False) for p, n in _LOOKED_AT.items()}}),
    'hobby': dict(nodes=['Hobby'], at=(1328, 400, 480, 272), pieces=dict(telescope=F.telescope, **H.ALL), shades=H.SHADES, empty=True,
                  says=about_hobby({'telescope': _hobby('望遠鏡', ('peek', 'stars'), arms=_PEEK), 'none': {'targetsLabel.hobby': '趣味の場所', 'roles.places.hobby': None},
                                    **{p: _hobby(n) for p, n in dict(globe='地球儀', easel='イーゼル', sewing='ミシン', workbench='作業台', record='レコードプレーヤー', piano='ピアノ',
                                                                     aquarium='水槽', coffee='コーヒーの台', plush='大きなぬいぐるみ').items()},
                                    **{p: _hobby('趣味の場所') for p in H.SHADES}}, [0, 0.889, 0.11], [0, 0.5])),
    'lean': dict(nodes=['Lean', 'Prop_Guitar_Rest', 'Prop_Guitar'], at=(1808, 400, 240, 272), pieces=leaning.ALL, empty=True, says=_LEANS),
}
ROOM_FROM = 672


def furniture(slots=SLOTS):
    """Every piece of every place; one of several nodes may leave some of them without a shape (None)."""
    out = []
    for slot, s in slots.items():
        for name, make in {**s['pieces'], **s.get('shades', {})}.items():
            for node, part in zip(s['nodes'], make if isinstance(make, tuple) else (make,), strict=True):
                if part is None:
                    continue
                b = part()
                b.props = {**b.props, 'slot': slot, 'piece': name, 'node': node}
                out.append(b)
    return out


def pieces():
    """All builders, and the points of the string lights."""
    lamps = []
    p = [S.floor(), S.plinth(), S.turf_edge(), S.island(), S.stones(), garden.drifts(), garden.tufts(), garden.daisies(),
         S.walls_back(), S.walls_right(), S.window(), S.window_glass(), S.curtains(), S.door(), S.doormat(), S.footing(),
         *furniture(), F.bed_sheet('Prop_Sheet_Day', True), bedding.sheet_sleep(), F.nightstand(), F.bed_lamp(), F.shelf_top(), F.floor_lamp(),
         F.desk_top(), F.screen(), F.office_chair_base(), F.office_chair(), F.basket(), F.yarn_balls(), F.paper_rolls(),
         F.slippers('Prop_Slippers_Day', [(0.60, -0.36, -4, 1), (0.78, -0.40, 6, -1)], True),
         F.slippers('Prop_Slippers_Sleep', [(0.72, 1.20, -86, 1), (0.74, 1.03, -94, -1)], False),
         F.clock(), F.clock_face(), F.painting(), F.calendar(), F.calendar_page(), F.corkboard(), F.meal(),
         decor.shelf_plants(), decor.sill_plants(), decor.corner_plant()]
    p += decor.garlands(lamps)
    p += [bedding.duvet_day(), bedding.duvet_sleep(), bedding.throw(), cozy.blanket_worn(), cozy.notebook(), seasons.pumpkins(), seasons.mochi(), seasons.chime()]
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
        'lamps': dict(parts=[dict(points=[((0.20, 2.46, 1.40), 34, 0.035)], only=['DIRECT']),
                             dict(points=[((0.20, 2.46, 1.40), 17, 0.205), ((0.66, 2.60, 0.52 + 0.165), 6.5, 0.125)])]),
        # a wide soft light above the open side, as over a table-top set: no lamp of the room, it keeps the evening legible
        'soft': dict(area=((-0.95, -1.25, 3.5), (1.0, 0.8), None, 60)),
        'fairy': dict(parts=[dict(points=lit('fairy'), only=['DIRECT']), dict(points=off('fairy'), only=['INDIRECT'])], spp=2),
        'monitor': dict(area=((2.10, -1.46, 1.10), (0.42, 0.74), 90, 14)),
    }


# a toggle is baked with the room but not into it; `without` leaves out what it replaces
TOGGLES = {'Prop_Duvet_Sleep': ['Prop_Duvet_Day'], 'Prop_Sheet_Sleep': ['Prop_Sheet_Day'], 'Prop_Slippers_Day': [], 'Prop_Slippers_Sleep': [], 'Prop_Meal': [], 'Prop_Notebook': [], 'Prop_Blanket_Folded': [], 'Snow_Drifts': ['Stones'],
           **{f'Season_{k}': [] for k in ('Daisies', 'Pumpkins', 'Mochi', 'Chime')}, **dict.fromkeys(leaning.TAKEN, [])}
# toggles that are out together: the one is baked in the shade of the other
BESIDE = {'Prop_Sheet_Sleep': ['Prop_Duvet_Sleep'], 'Prop_Duvet_Sleep': ['Prop_Sheet_Sleep']}
PROBES = dict(lo=(-2.55, -3.05, 0.06), hi=(2.22, 2.72, 2.36), n=(12, 14, 7))
