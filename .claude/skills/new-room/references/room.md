# 部屋を作る

目次: 作業の流れ / 座標 / 部屋の決まり / 家具を選ぶ / 家具を動かす・外す / 新しい家具 / 部屋の形・窓・ドア / 布 / `pack.json` で直す所 / 歩く道 / 部屋にできること（役割） / 限界

`rooms/<id>/room.py` が「何を、どこに置き、どの光で焼くか」、`app/packs/rooms/<id>/pack.json` が「どこに座り、どこを歩き、何ができるか」。
**家具を動かしたら、必ず両方を直す。** 片方だけだと、椅子の無い所に座る。

**光を焼くには、GPU のあるパソコンが要る。** Muse の環境では終わらない。そこで使えるのは「家具を選ぶ」と「自作の小道具」だけ。

## 作業の流れ

形が決まるまでは焼かない。焼くのがいちばん時間を食い、形を 1 つ変えると全部焼き直しになる。

```sh
cd assets/studio
blender -b --factory-startup -P studio.py -- build duck                 # 形
blender -b --factory-startup -P studio.py -- look  duck --out /tmp/a.png --spp 24                          # 斜め上から
blender -b --factory-startup -P studio.py -- look  duck --out /tmp/b.png --cam=0,-7,2 --at=0,0,1 --spp 24   # 角度を変えて
# ── 上を形が決まるまで繰り返す ──
blender -b --factory-startup -P studio.py -- export duck                # room.glb
( cd ../.. && uv run --with numpy --with pillow --with scipy python3 scripts/room_plan.py duck /tmp/plan.png )   # 上から見た図面で places と walk を直す
# ── 図面が合ったら焼く ──
blender -b --factory-startup -P studio.py -- bake duck --spp 16         # 試し。仕上げは --spp 160
uv run --with numpy --with pillow --with scipy python3 pack_light.py duck
( cd ../.. && python3 scripts/prune_pack.py duck --behavior duck-day )   # 無くした物を pack.json から除く
```

- `build` をやり直したら、`export` と `bake`（全レイヤー）も必ずやり直す。`room.glb` と `light/` が別の `build` のものだと、光の模様がでたらめに乗る
- `look` に出ない物（`default_visible=False` の季節の飾りや掛け布団）は `--show=名前,名前` で出す。`--backfaces` は裏返った面を赤くする
- 焼くまでは、検査も画面も当てにならない（写してきた光と形がずれている）。形の段階で信じてよいのは `look` と図面だけ。順番は `build` → `export` → 図面 → `bake` → `pack_light.py` → `prune_pack.py` → `check_instance.mjs` → `studio_ui.mjs`
- `prune_pack.py` は何を消したかを言い、手で直す所を `see to it:` で出す。`… is still where it was, but Telescope has gone` は、家具は無くなった・動いたのに、居場所や触れる箱が元のまま残っている所。全部つぶす。`--behavior` は `start_instance.py` が作った行動パックに、無くした家具への反応を消す行を足す

## 座標

| | 右 | 奥 | 上 |
|---|---|---|---|
| `room.py`、家具のコード（Blender） | +x | +y | +z |
| `pack.json`（画面側） | +x | **−z** | +y |

`(x, y, z)` → `[x, z, -y]`。`walk` の点は `[x, z]` なので `[x, -y]`。
向き（`yaw`）はどちらも同じ数: **0 で手前（カメラ側）を向き、90 で右、180 で奥**。

壁は**奥（+y）と右（+x）の 2 面だけ**。手前と左は開いていて、そこから覗く。

## 部屋の決まり

`room.py` に要るもの。値の書き方は `rooms/diorama/room.py` をそのまま手本にする。

| 名前 | 中身 |
|---|---|
| `ATLAS` | 光の画像の一辺。2048 のまま |
| `ANCHORS` | `{名前: (x, y, z, yaw)}`。座る・寝る点と、部屋全体の箱の 2 隅 `Room_Frame_Min` `Room_Frame_Max`（全景の構図がこれで決まる。島の縁まで入れると部屋が小さく写る） |
| `pieces()` | `(Builder の一覧, 電球の点の一覧)`。飾り電球が無ければ `[]` |
| `layers(lamps)` | 光（light-and-sky.md） |
| `TOGGLES` | 出たり消えたりする物と、その間は隠れる物 `{名前: [代わりに隠れる物]}` |
| `BESIDE` | 同時に出る `TOGGLES` の組。片方の影をもう片方に焼く |
| `PROBES` | キャラと小物が受ける光を測る点の箱。**1 行で、数だけで書く**（`pack_light.py` が文字として読む）。部屋の床から頭の上までを囲み、間隔は 40 cm 前後。**電球から 15 cm 以内に点が来ないように `n` か箱をずらす**（近くの小物や体が、夜に白く光る）。点だけなら `bake <部屋> --spp 160 --probes` → `pack_light.py` で、1 分かからず測り直せる |

**名前を変えてはいけない物**（動く仕組みが名前で探す）: `Wall_Clock` と `Clock_Face`（本物の時刻を指す時計）、`Calendar_Page`（日めくり）、`states` の `sleeping`。
時計やカレンダーが要らないなら、作らなければよい。

## 家具を選ぶ

キットの 4 つの部屋（`diorama` `attic` `loft` `glass`）の形のままなら、次の 9 か所に置く物は、用意してある物から選べる。Blender も焼き直しも要らない。家具を替えたいときは、まずここから。

```sh
uv run --with numpy --with pillow python3 scripts/furnish.py mychara                                        # 選べる物と、いま置いてある物
uv run --with numpy --with pillow python3 scripts/furnish.py mychara chair=wood shelf=white table=square hobby=globe corner=none
```

家具の形と光は、選んだ時に `scripts/parts.py` が取ってくる（`kit/parts.json` に置き場所とハッシュがある）。取った物は `app/packs/furniture/` に残り、次からは取らない。

どの部屋でも同じ物から選べる。はじめに置いてある物は部屋ごとに違う（`python3 scripts/pick_room.py` の一覧で先頭）。

| 場所 | 選べる物 |
|---|---|
| `chair` | `green` 緑のひじ掛け椅子、`wood` 木枠のソファ、`round` 丸い椅子、`steel` 鉄パイプと革、`rattan` 籐、`wing` 背の高い読書椅子 |
| `shelf` | `oak` オーク、`white` 白い扉つき、`iron` 黒い鉄枠、`flat` 薄い板、`cube` 升目、`tansu` 和だんす |
| `desk` | `white` 白い引き出し、`trestle` オークの作業机、`walnut` 濃い色の書き物机、`slab` 1 枚板を折った形、`pipe` 鉄管と厚い板、`round` 角の丸い机 |
| `bed` | `oak` オーク、`iron` 白い鉄、`padded` 布張り、`box` 引き出しつき、`canopy` 四本柱、`rattan` 籐 |
| `table`（テーブルとラグ） | `round` 丸い木、`square` 四角と織りのラグ、`drum` 大理石、`stump` 切り株と編んだラグ |
| `pouf`（床のクッション） | 座れる: `knit` 編んだ丸、`zabuton` 座布団、`leather` 革の座、`beans` ビーズクッション、`ottoman` 四角いスツール、`straw` わらの丸い座、`mushroom` きのこ、`macaron` マカロン。飾る: `toys` おもちゃ箱、`books` 積んだ本、`tea` お茶のお膳、`cat` 眠る猫のぬいぐるみ。`none` 何も置かない |
| `corner`（部屋の角） | `plant` 大きな鉢植え、`tent` 小さなテント、`clock` 柱時計、`none` |
| `hobby`（趣味の場所） | `telescope` 望遠鏡、`globe` 地球儀、`easel` イーゼル、`sewing` ミシン、`workbench` 作業台、`record` レコード、`piano` ピアノ、`aquarium` 水槽、`coffee` コーヒー、`plush` ぬいぐるみ、`none`、影だけの `thin` `wide` `long` |
| `lean`（立てかける物） | 弾ける: `guitar` ギター、`eguitar` エレキギター、`ukulele` ウクレレ、`shamisen` 三味線。飾る: `skateboard` スケートボード、`umbrellas` 傘立て。`none` |

- **趣味の場所に自分で作った物を置く**とき（「自作の小道具」）は、床の影だけを先に敷く: 細い脚で立つ物は `hobby=thin`、床にどっしり座る物は `hobby=wide`、横長の台は `hobby=long`。影が無いと物が浮いて見える。物の中心は、`diorama` で `[-1.72, 0, 2.34]`、`attic` で `[-2.25, 0, 1.62]`、`loft` で `[-2.75, 0, 0.42]`、`glass` で `[-2.15, 0, 1.55]`。幅 0.95・奥行き 0.50 まで
- 触ったときの反応は自分の行動パックに書く: 趣味の物は `hobby`、角の物は `corner`（`reactions.targets` と `interactions.targets`）。物を替えても名前は変わらない
- 楽器を替えると、弾く手の位置と、セリフの `{guitar}`（楽器の名前）と `{strum}`（鳴る音）も替わる。自分のセリフにも `{guitar}` と書いておけば、替えても合う。弾けない物のときは、弾く行動が出ない
- 座れない物を `pouf` に置くと、そこに座る行動が出ない
- 書かなかった場所は今のまま。何度でも選び直せる
- **先に自分の部屋を持つ**（`pick_room.py`、または `start_instance.py … --paint`）。キットの部屋に直接かけると、それを継いだ部屋も全部変わる
- 色と布は `materials` でふつうに変える。自分で書いた色は、選び直しても残る。置いた家具の材質の名前は `app/packs/furniture/<部屋>/index.json` の `materials`
- 置き場所は動かせない。動かすと光が合わなくなる。下の「家具を動かす・外す」は、形を作り直して全部焼くときの話
- `no furniture to choose from` か `laid out differently` と出たら、その部屋の形は家具の光と合わない
  - 前の版から更新したプロジェクトで、`diorama` や `loft` を継ぐ部屋（前の版の `pick_room.py` で家具を替えた部屋も）: 更新は、だれかが住んでいる見本の部屋を替えないので、下の「前の版の部屋で暮らす子を小さくする」の「同じ部屋のままなら」を 1〜4 まで行ってから、ページの文を `pick_room.py` に渡す。見本の部屋を写すと寝る布団も新しくなるので、家具だけのつもりでも体の大きさを合わせるところまで行う。前の見本の部屋を手で変えていたら、写す前に取っておく
  - 自分で形を作り替えた部屋: 選べない

## 家具を動かす・外す

どの家具も `Builder` の 1 つで、中の座標は家具自身のもの。だから動かすのは `pos` と `yaw` を書き換えるだけ。

```python
def put(b, x, y, yaw=None):
    b.pos = (x, y, b.pos[2])
    if yaw is not None:
        b.yaw = yaw
    return b

p = [..., put(F.armchair(), 0.70, 0.30), put(F.table(), 0.70, -0.75), put(F.desk(), 2.72, 1.05), put(F.desk_top(), 2.72, 1.05), put(F.screen(), 2.72, 1.05)]
```

一緒に動かさないと離れる組:

- 机: `desk` `desk_top` `screen` `office_chair` `cozy.notebook`
- 食卓: `armchair` `table` `rug` `pouf` `meal`
- ベッド: `bed` `bed_sheet`（昼） `sheet_sleep`（夜） `duvet_day` `duvet_sleep` `throw` `cozy.blanket_worn`。場所は `furniture.py` の `BED = dict(x, y, w, l)`（布がこれを見て落ちる）と、縁に座る点 `cozy.py` の `SEAT`。向きを変えるときは全部に同じ `yaw` を付ける。**布がめくれて乗り降りするのは −x の側**で、+x の側が壁に付く。左右を逆にする仕掛けは無い
- 時計 `clock` `clock_face`、暦 `calendar` `calendar_page`、本棚 `bookshelf` `shelf_top` `shelf_plants`、枕元 `nightstand` `bed_lamp`、かご `basket` `yarn_balls`
- 餅・かぼちゃ・風鈴は、作る関数の中の位置
- 明かりを動かしたら `layers()` の電球の位置も。スリッパ `F.slippers(名前, [(x, y, 向き, ±1), …], 出ているか)` は場所を引数で渡す

壁際に付いている物は部屋の寸法を変えても付いてこないので、図面と `look` で見て直す: 窓台の鉢（`decor.sill_plants`）、飾り電球（`decor.garlands` の高さ）、壁の絵・ボード・時計（`furniture.py` の中の位置）、`ANCHORS`、`layers()` の電球、`PROBES`。
部屋を小さくして道が狭くなったら、家具そのものを縮めてよい（関数の `return b` の前に `b.items = [(c.at(s=(0.92, 1, 1)), *rest) for c, *rest in b.items]`）。

外すときは `pieces()` から消し、`TOGGLES` と `layers()` の `show` からも名前を消す。`pack.json` は `prune_pack.py` が直す。

## 新しい家具

`rooms/<id>/<好きな名前>.py` に、`Builder` を返す関数を書いて `pieces()` に足す。

```python
from kit.geo import Builder, box, lathe, round_profile, smooth_path, tube

def stand(x, y):
    b = Builder('Orb_Stand', (x, y, 0), lm=1.0)
    b.add(lathe(round_profile(0.17, 0, 0.03, 0.01), 40), 'wood_dark')                       # 台座
    b.add(lathe([(0.030, 0.03), (0.022, 0.20), (0.034, 0.42), (0.060, 0.50)], 32), 'wood_dark')
    b.add(box(0.30, 0.30, 0.02, 0.008, 3).at(0, 0, 0.50), 'wood_table')                     # 天板（底が z=0、中心が原点）
    b.add(tube(smooth_path([(-0.1, 0, 0.52), (0, 0, 0.60), (0.1, 0, 0.52)], 8), 0.006, 10), 'brass')
    return b
```

- 部品（`kit/geo.py`）: `box(幅, 奥行き, 高さ, 面取り, 面取りの段)`、`lathe([(半径, z), …])`（ろくろ）、`round_profile(半径, 下, 上, 角の丸み)`、`tube(点, 太さ)`、`smooth_path`、`grid(関数, 分割, 分割)`（自由な面）、`cushion`、`pad`（角の丸い厚板、くぼみ付き）、`ellipsoid`、`rock`、`extrude(輪郭, 厚み)`、`quad`、`image_quad(幅, 高さ, 画像の中の四角)`
- 置き方: `.at(x, y, z, rx, ry, rz, s)`（度）、`.warp(関数)` で曲げる、`.facing((0, 0, 1))` で表をそちらへ向ける、`.outward()` で外向きにする
- 色は材質ごとに `materials.json`（元の部屋の表のままで少しだけ変えるなら、`pack.json` の `"materials"`。textures.md）。1 個だけ色を変えるなら `add(形, 材質, color=(1.0, 0.8, 0.8))`（材質に `"vertexColor": true` が要る）。頂点ごとなら `color=lambda p: (…)`
- **木目と布目は m で乗る**ので、どの大きさの家具でも同じ細かさになる。`grain=0|1|2` で木目の向きを決める
- 角は必ず面取りする（家具で 4〜10 mm、布で 2〜5 cm）。面取りの無い箱は、光の縁が出ず模型に見える
- `lm` は光の細かさ。小さな飾りは 0.5、広い床は 1.5。全部を上げるとアトラスが足りず、部屋全体が粗くなる（`build` の `… mm a texel` は見本の部屋で約 11。それを大きく超えたら粗い）。`lm=0` は「焼かない」で、手に持つ物と針金のように細い物に使う
- 季節や行動で出し入れする物は `Builder(…, default_visible=False)` にし、`TOGGLES` に名前を足す。床に立つなら `shell.floor_shade(b, 半径)` を足す（無いと、物が消えても影だけ残るか、影の無いまま浮いて見える）
- 触れる高さの面（机の天板、ひじ掛け）は `pack.json` の `touch` に箱を足す。毛が寝て、手の影が落ちる

**光る物**（水晶玉、ランタン、ネオン）は 4 か所をそろえる。

1. 材質に `"glow": "orb", "glowColor": "#9fd8ff", "glowGain": 1.2`（組の名前は自由）。その材質を `pack.json` の `unbaked` にも書く
2. 周りを照らすなら `layers()` に `'orb': dict(points=[((x, y, z), 7.0, 0.11)], spp=2)` を足して焼く
3. `looks` の光らせたい見え方に `"glow": { "orb": 1.6 }`（書かない見え方では消える）。照らすなら `"light": { "orb": ["#a8d4ff", 1.5] }` も
4. 昼と夜の寄りを撮る。昼に白く飛ぶなら `glowGain`、夜に沈むなら `looks` の数で直す

**透きとおった物**（ガラス玉、氷、瓶）は材質 `"crystal": true`（`{ "crystal": true, "color": "#d5ecf7" }`。`glow` も使える）で、`unbaked` に書く。中の物は別の `Builder` にして `lm=0`。`glass` は窓専用で、雨の日に雨粒が付く。

## 自作の小道具（Blender なし）

じょうろ、写真立て、ぬいぐるみなど、置き物や手に持つ小さな物は、JavaScript の形 1 つで足せる。部屋の作り直しも光の焼き直しも要らない。ファイルは部屋パックの隣に置く（`packs/rooms/duck/shapes.js`）。更新で消えたり、更新を止めたりしない。部屋パックがまだ無ければ（インスタンスの `packs.room` が `diorama` などキットの部屋を指していれば）、先に `packs/rooms/duck/pack.json` を `{ "id": "duck", "extends": "../diorama/pack.json" }` で作り、`packs.room` をそこへ向ける。キットの部屋のファイルに書くと、更新で消える。

手本は `examples/watering/`: `shapes.js` に鉢植え（飾るだけ）とじょうろ（手に持つ。水が出る）、`room.json` にその置き方。自分の部屋の `pack.json` には、こう書く。

```json
"shapes": "shapes.js",
"props": { "my-pot": { "shape": "my-flowerPot", "radius": 0.05, "height": 0.08, …, "at": [0.2, 0, 2.0], "rot": [0, 30, 0], "grip": [0, 0.04, 0] } }
```

- `props` の数と材質は、そのまま形の関数の `P` に渡る（`P.radius`）。何を書くかは自分で決める
- 渡されるもの: `THREE`、`mesh(形, 材質, 名前)`、`turned([[半径, 高さ], …])`（ろくろ形）、`roundBox(幅, 高さ, 奥行き, 角の丸み)`、`material(P.…)`。**`import` も別ファイルも使わない**（書き出した部屋には取り込む先が無い）
- **材質はパックの `props` に書き、`material(P.body)` で受け取る。** 模様を自分で描くなら `document.createElement('canvas')` と `THREE.CanvasTexture`。画像ファイルは読めない（書き出しに入らない）
- 面は表からしか見えない。口の開いた器は、`turned` の輪郭を外側 → 縁 → 内側 → 内底と続ける
- 底を y = 0 に置く。単位はメートル。`grip` は手が持つ点で、飾るだけの物にも要る。`at` は部屋の座標、`on` は居場所から見た位置（下の「`pack.json` で直す所」）
- 動く部分は `return { object: g, parts: { lid: (v) => { … } } }`（v は 0〜1）。クリップからは `<道具>.lid` で動かす。手に持って揺れても垂れたままの糸などは `tick: () => { … }`（持っている間、毎コマ呼ばれる。飾りの物では動かない。道具の傾きは `getWorldQuaternion` で読む）。湯気は `steam: [x, y, z]`（立ちのぼる点）
- 同じ名前の形がキットにあれば、自分のものが使われる
- 置いただけの物は、体が通り抜ける。歩く道と居場所を避けて置き、`tests/studio_ui.mjs` で確かめる（GPU が要る）
- 確かめ方: `node scripts/check_behavior.mjs duck`（形を実際に組んでみる）→ 撮って見る
- 手に取らせるなら、behavior.md「自分の道具を使う行動」

## 部屋の形・窓・ドア

`shell.py` の先頭の数で決まる: `HX, HY`（床の半幅・半奥行き）、`WALL`（壁の高さ）、`WIN`（右の壁の窓。`y` は中心、`w` 幅、`z0` `z1` 上下）、`DOOR`（奥の壁のドア。`x` 中心、`w` 幅）。
出かけるときにドアを開けて通るのは、ドアの幅が胴の幅より 0.2 m 以上広い部屋だけ（見本の体で 1.10 m）。狭ければドアの前で姿を消す。歩いて来る点 `walk.stand` は、ドアの真ん中、扉から 0.6 m 手前に置く。
床・壁・腰板・外壁・島・芝・石は、これに付いてくる。カーテン、窓台の鉢も付いてくる。

- 床が四角でないとき（L 字など）は、`rooms/loft/shell.py` を写す。欠けた角 `NOTCH` を先頭の数で決め、`floor()` は 1 枚の面から欠けた所の面を抜き（2 枚に分けると光の絵が 2 区画になり、家具を書き出すときにラグが床の影を写せず止まる）、`plinth()` は 2 つの四角に分けて書く。床の絵の座標は `(x + HX, y + HY)` でそろえる（ずれると、季節の物の下の丸（`kit/move.py` の `reshade`）だけ板目が合わない）。丸は欠けた所を知らないので、丸ごと床に載る所に置く。島の外形 `outline()` は床を囲む角の丸い四角なので、島を残すなら欠けた所は芝になる（ロフトは島を外した）
- 壁を板張りや塗り壁にするのも `shell.py`。腰板の `_dado()` が、板を 1 枚ずつ並べる手本になる
- 部屋の広さを変えたら、`pack.json` の `ground` の `rects` と `walls` も合わせる（light-and-sky.md の「地面と庭」）
- 雲の上に浮かべる部屋で、島の代わりの土台（雪原、船、氷）にするなら、`island()` を書き換えるだけ。材質は `turf_ground` → `snow` など。芝の葉（`garden.tufts`）、花、雪の小山は外す
- 窓を増やすときは `walls_right()` の開け方と `window()` を写して書く。部屋に日差しを入れるのは窓ではなく**開いた手前と左**なので、窓を増やしても明るさはほとんど変わらない

## 布

掛け布団・毛布は、布を実際に落として形を作る（`kit/cloth.py` の `drape()`。結果は `out/cloth/` に残り、形か下の物が変わったときだけ計算し直す）。
手本は `bedding.py`。新しい布は `_start()` で始めの形、`drape()` で落とし、`relax()` で細かい折れをならし、`_quilt()` か `grid` で厚みを付ける。
布の面は `as_sheet()` で 1 枚のまま光を焼く。付けないと、縫い目の無い所に線が出る。

掛け布団と肩に掛ける毛布は、寝ている・座っているその子の体の上に落とす。体は `figures/<id>.py` から読む（`start_instance.py --room` が `bedding.py` の `SLEEPS` と `cozy.py` の `WEARS` をその子に書き換えてある）。掛け布団を落とす大きさは `bedding.py` の `SLEEPER` の `scale` で、部屋の `pack.json` の `bedFor` と揃える。だから**体の太さや腕を大きく変えたら、足やくちばしを足したら、最後に部屋を `build` からやり直す**（光も焼き直す）。そのままだと、寝たときに体が布団を突き抜けるか、隙間が空く。

## `pack.json` で直す所

元の部屋の写しから始め、家具を動かした分だけ直す。全キーの意味は `ARCHITECTURE.md`。

| 動かした物 | 直すキー |
|---|---|
| 椅子、ベッド、クッション | `ANCHORS`（`room.py`）と `places`、`walk.stand`、ベッドは `walk.perch` も |
| 机・テーブル・台 | その上の `props.*.at`（`on` で置いた物は、居場所に付いてくるので直さない）、`touch` |
| 本棚・時計・趣味の場所など | `walk.stand`（前に立つ点）と `walk.face`（向く方角） |
| 写真のボード | `photos.board.at`（ボードの板と同じ場所、少し手前）、`walk.stand.photos` |
| 置き物の棚 | `keepsakes.board.at`（札の真ん中。棚板の面から 5.5 cm 上）。散歩のおみやげもここに載る。近くに立てる居場所が要る |
| 壁に付く物 | `cutaway[].nodes`。書き忘れると、裏へ回ったとき壁だけ消えて物が宙に残る。壁の棚や窓台に**載っている小物**（`Prop_…`）と置き物の札も書く。札は `keepsakes.names.board` に付けた名前で |
| 部屋の寸法 | `cutaway[].beyond`（壁の外 0.25 m）、`interior`（映り込みの箱）、`fall.shelter`（雨の入らない箱）、`mist.ring` `mist.deck`、`framing.boxes` |
| 食卓 | `framing.boxes.breakfast`（スマホの朝の構図）、`steam` |
| 家具の名前 | `targets`（触れて反応する物。正規表現）と `targetsLabel`。ドアは `door` と名付けると、触って散歩に誘える |

`props.*.on` は「その居場所にいるキャラから見た `[右, 上, 前]`」。`上` には実際の面の高さを書く（座る場所なら座面から、立つ場所なら床から）。届くかどうかはこの数で決まる。

毛布とギター（`worn`、`throw`、`cozy.*`、`playingGuitar` `cozyBlanket`）はベッドの縁に座って使う。ベッドの縁が無い部屋なら、`cozy` `guitar` の役割をほかの座る場所に移すか、部品ごと外す。

### 小さい体の子の部屋

`characterScale` が 0.95 より小さいときだけ効くキーを足す（0.95 では何も変わらないので、書いたままでよい）。意味は `ARCHITECTURE.md` の「体の大きさ」。

- 座る所: `places.<席>.about` `[上, 前]`（手が働く所。席がそこへ寄る）。机は `before` と `swivel.<席>.raise` も
- 立つ所: `walk.about.<立つ所>` `[上, 前, 左]`。届かない高さの物（窓、夜の台）の前には、`walk.step.<立つ所>`（跳び乗る手前の床の点）と、`under` にその立つ所を書いた踏み台の道具（`rooms/diorama/pack.json` の `windowStool`）を足す。`extends` した部屋は、踏み台の `at` と `step` を自分の間取りで書き直す
- 踏み台は道の計算に入らない。ほかの道や立つ所にかからない向きに置き、`room_plan.py` と、小さい体での実機の歩きで確かめる

### 前の版の部屋で暮らす子を小さくする

寝る布団は 1 つの大きさの体にしか合わない（部屋の形 `room.glb` を持つ `pack.json` の `bedFor`。書いていなければ 0.95）。前の版の部屋のまま `characterScale` だけを小さくすると、寝たときに布団に埋もれる。先に部屋を新しい形にする。

- **別の部屋へ引っ越してよいなら**、更新で丸ごと入った部屋を選んでもらい、`pick_room.py` に渡す（`SETUP.md` の 3）。大きさは道具が合わせる
- **同じ部屋のままなら**、キットの部屋を新しくする。先にユーザーに伝える: 見た目も新しい形になる（布団、踏み台、ドアの幅、本棚の位置）。同じ見本の部屋から作った部屋に住む子は、全員小さくなる。小さくしたくないと言われたら（版21・22 の部屋）、家具は選ばず、部屋も体も今のままにする
  1. `app/packs/rooms/` を丸ごと控え（写す部屋を継ぐ部屋が全部入るように。前に住んでいた部屋も）、新しいキットの `app/packs/rooms/<部屋>/` と `assets/studio/rooms/` の同じ部屋を、同じ場所へ写す。`diorama` `attic` `glass` は、どれか 1 つを写すなら 3 つとも写す（`attic` と `glass` は `diorama` を継ぐ。片方だけだと開かなくなる部屋が出る。だれも住んでいなくても写す）
  2. 写した部屋を継ぐ部屋のうち、`room.glb` があるもの（家具を替えてある。写した見本の部屋そのものは除く）を**全部**作り直す。ほかの子の部屋も、前に住んでいた部屋も。`light/light.json` の `furniture` で置いてある物を控えてから、`pack.json` の `glb` `light` `touch` を消し、`room.glb` と `light/` を外して、控えた物を `furnish.py` に渡す（色と絵は残る）。渡すのは子の id ではなく**部屋のフォルダーの名前**（例: `python3 scripts/furnish.py duck-diorama chair=wood hobby=globe`）。残すと、住んでいる部屋は `check_behavior.mjs` が `wrong` で名前を言い、前に住んでいた部屋は戻ったときに `size` の行と家具の断りで分かる。`extends` の無い部屋（`start_instance.py --room` で作った物）には、この手順を使わない。形を消すと部屋が無くなる。寝る布団を焼き直さないと小さくできない（`bedding.py` の `SLEEPER` の `scale` と、`pack.json` の `bedFor`）
  3. 写した部屋と、それを継ぐ部屋に住む子は全員、`app/instances/<id>.json` の `characterScale` を部屋の `bedFor` の値にする（`node scripts/check_behavior.mjs <id>` が、合わない子を `note` で知らせる）
  4. 昼の部屋と、寝ている姿を撮って確かめる

## 歩く道

道は自分で探さない。`walk.hub`（部屋の真ん中の空いた点）を通って、居場所から居場所へまっすぐ歩く。

- 家具をよけるには `via`（`{居場所: [[x, z], …]}`。**ハブの側から順に**、その居場所への行き帰りに通る点）。A から B へは `A → via(A) を逆順 → hub → via(B) → B` と歩く
- 近い居場所どうしは `direct` でハブを省く（`A → via(A) を逆順 → via(B) → B`。両方に同じ `via` があれば、そこも省かれてまっすぐ行く）。まっすぐ結ぶ線が家具の角を切ることがあるので、図で線を見てから足す。ハブがどちらから見ても奥にある組は、足さないとハブまで行って引き返す
- 曲がり角は丸く歩くので、`via` の点は家具の角からさらに 10 cm 余分に離す
- 前や横に腕を広げる余地の無い居場所は `tight` に並べる。立っている間、伸びや一回転のような大きな動き（`motion.clips` の `wide`）を選ばなくなる。体操やダンスをする場所（役割 `rest` で立つ所）は入れない
- `scripts/room_plan.py 部屋 図.png [インスタンス]` が、その子の体（服も含む。キャラのパックに `glb` を書くまでは元の子の体で測り、そう言う）に家具が入りすぎる道を、家具の名前と場所つきで書き出し、図に赤で描く。0 件にする。立つ点そのものが近いとき（机の前など）は、手が届く範囲で離す（居場所から 35 cm 以内は図面に出ないので、`studio_ui.mjs` で分かる。そのときは `via` でなく、立つ点か家具を動かす）。季節だけ立つ物（桃色）は別に数える。元の部屋では、木の横を通る 12 本がこれにあたる
- 2 つの家具の間を通す道は、`via` の点を狭い所のまん中に置く。片側だけ避けると反対側に当たる。腕を下ろすと手が家具に入る幅（見本の体で 1.07 m より狭い）なら、`gaps` に隙間のまん中と幅を書く。そこを両腕を上げて抜ける
- 図の線が家具の上を通っていないか、目でも見る。低い物（敷物、かごより低い物）は数えない
- **合否を決めるのは焼いたあとの `tests/studio_ui.mjs`**（胴が家具に 10 cm 以上入る道があると落ちる）。図面が 0 件でも落ちることがあるので、出てきた道の `via` を足す

## 部屋にできること（役割）

行動は家具の名前ではなく、`roles.places` に書いた「そこでできること」で選ばれる。新しい家具も、役割を付ければ今ある行動がそのまま使われる。

```json
"roles": { "places": { "orb": { "name": "水晶玉", "stand": ["gaze", "stars"], "close": { "stand": { "azimuthDeg": 30, "elevationDeg": 14 } } } } }
```

- 居場所 1 つに要るもの: `walk.stand`、`walk.face`（立つ場所）、`places`（座る・寝る場所）、`roles.places`
- 使える言葉と意味は `behaviors/everyday/pack.json` の `roles`。どの行動がどの言葉を要るかは behavior.md
- 道具が要る役割（`eat` `drink` `read` `fish` `memories` の一部）は、近くに道具も要る（`props` に置き、`roles.props` に `{ "can": ["drink"], "near": ["orb"] }`）
- `sleep`（`lie`）は毎日の予定に要るので、無いと起動時に止まる
- ほかの役割は、無くせばその行動・寄り道・ボタンが出なくなるだけで、エラーにはならない。外れたものは `node scripts/check_behavior.mjs <id>` に `left out` と出る。食べる所や掃除する所を忘れていないか、ここで見る
- **思い出のボードの無い部屋**: `pack.json` の `photos` と、`roles.places` `walk` の `photos` を消し、上の `without photos` と `prune_pack.py` を流し、思い出パックから `photo` を消す（思い出も呼び方も使わないなら、インスタンスの `packs.memory` を消す）。家具を外したり名前を変えたりしたら、思い出の `about` も直す（残っても部屋は開くが、ボタンが出ない。`check_behavior` が知らせる）
- `name` は「窓辺で外をながめる」の「窓辺」に入る。`close` は寄ったときのカメラの向き。顔が見え、家具が前をふさがない角度を撮って決める

## 限界

- 壁は奥と右の 2 面。左と手前に壁は作れない（中が見えなくなる）
- 2 階、階段、段差は歩けない（`walk.floorY` は 1 つ）
- 家具を画面の中で動かすことはできない。光が焼いてあるため
