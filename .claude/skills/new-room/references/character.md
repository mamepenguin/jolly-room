# キャラクターを作る

目次: 作業の流れ / 体の寸法（spec） / 耳・しっぽ・出っ張り / 顔 / 服 / くちばし・指・メガネ / 毛と色 / 体を変えたら測り直す数 / 限界

`figures/<id>.py` の `spec()` が寸法、`app/packs/characters/<id>/pack.json` が色と毛と動く範囲。
手本は 3 つ: `figures/jolly.py`（素の体）、`figures/cat.py`（とがった耳、編んだカーディガン）、`figures/bear.py`（丸い耳、しっぽ、毛の生えたフード、鼻）。

座標はキャラ自身のもの: **x は本人の左、y は上、z は前**。単位は m（インスタンスの `characterScale` を掛ける前）。足の裏は y = −0.747、頭のてっぺんは 0.664、体の中心が 0。

## 作業の流れ

```sh
cd assets/studio
blender -b --factory-startup -P figure.py -- duck                       # → app/packs/characters/duck/duck.glb
blender -b --factory-startup -P figure_look.py -- ../../app/packs/characters/duck/duck.glb /tmp/look.png ../../app/packs/characters/jolly/materials.json   # 形だけを 4 方向から
```

1. GLB ができたら、キャラのパックに `"glb": "duck.glb"` を足す（書くまでは Jolly の体が出る）
2. まず `figure_look.py` で形を参考の絵と比べる。毛が無いので、輪郭のずれがはっきり見える。全身が無地の背景に写った絵があれば、末尾に `--ref front=正面.png side=左横.png back=後ろ.png` を足すと、絵に輪郭が重なり、高さごとの幅のずれが数字で出る
3. 次にブラウザで毛の色と長さを合わせる。色はパックを保存して再読み込みするだけ
4. 「体を変えたら測り直す数」を直す

試し書きは `--out /tmp/x.glb`。陰の計算を軽くするなら `--rays 40`（仕上げは既定の 120）。

## 体の寸法

| キー | 意味 |
|---|---|
| `body` | 胴と頭の断面 `(y, 半幅, 半奥行き, 中心の z)` を上から下へ。両端は 0 で閉じる。太さを変えるときは全体に倍率を掛けず、変えたい高さの段だけ変える |
| `square` | 断面の角ばり。2 で楕円、2.25 が Jolly |
| `arm` `thumb` | 左腕と親指の玉 `(x, y, z, 半径)`。右は鏡写し。親指を溝だけに見せるときは `blend.thumb` を 0.005、`fur.crease` を 0.75（溝の毛を短くする割合）にする |
| `leg` `leg_x` | 脚の断面（`body` と同じ書き方）と、中心からの左右の距離 |
| `blend` | 腕・脚・耳の付け根のなめらかさ |
| `joints` | 肩 `Joint_Arm`、肘 `Joint_Elbow`、脚 `Leg`、耳 `Ear` の回る中心。腕や脚を動かしたら、必ずこちらも同じだけ動かす |
| `flesh` | 肩の肉付き `share`（肩の皮膚と腕の付け根が腕の回転に付いていく割合）、`reach`（付いていく範囲の半径 m）、`below`（肩の関節より下で付いていく高さ m。下げすぎると脇に膜が張る）、`above`（肩の関節より上で付いていかなくなる高さ m。襟やフードの縁が腕に引かれて下がるときに書く）。服も同じ割合で付いてくる。`None` は胴が動かない、ぬいぐるみの付け根 |
| `hand` | 手の中心。道具はここに来る |
| `faces` | 体の面の数（8000。増やすとスマホが重くなる） |
| `head_top` | 吹き出しと帽子の基準の高さ（既定 0.683） |

首は無い。頭と胴の境をくびれさせるときは、その高さの段の半幅を 1〜2 割減らす。フードの子は、ここがくびれていないと「大きなフード」に見えない。
立っているときの腕の開きは形ではなくパックの `poses.stand.rest`（`{ "armL.out": 0.25, "armR.out": 0.25 }`）で決める。

胴を太くすると、腕が胴に埋まる。`arm` の x と `joints` の肩・肘・`hand` の x を、増やした半幅と同じだけ外へ出す。

## 耳・しっぽ・出っ張り

- **とがった耳・長い耳**: `ears = {base, tip, width, thick, hollow, turn}`。`base` `tip` は左耳の根元と先、`hollow` は前のくぼみの深さ。ぴくっと動く。任意で `mouth`（くぼみの幅の割合）、`root`（付け根を絞る割合。耳が頭の横まで流れて見えるとき 0.1〜0.2。大きいと根元がくびれる）、`dusk`（くぼみの影の濃さ。0.6 前後）
  パックの `rig` に耳の軸を足す（`characters/cat/pack.json` の `rig` を丸ごと写す。`"absent": null` も要る）。書かないと動かないだけで、エラーにはならない
- **おでこの張り出し**: `brow = {'rise': 0.022, 'hair': 0.020, …}`。顔の上の縁が、フードのふちのように前へ出る。Jolly に共通の形で、`jolly.spec()` から受け継ぐ。`rise` は張り出す量、`hair` はそこの毛の長さ（m）。フードの服を着る子は `None` にする（毛がフードの縁を突き抜ける）。
  任意で `thick`（太さ）、`at`（顔の縁からの位置。1 が縁）、`span`（どの角度からどの角度まで。0 が左の真横、90 が真上）、`sink`（両端を皮膚に沈める深さ）、`blend`（なじませ方）、`lay`（毛を後ろへなでつける強さ。0 で前へ立つ）。
  頬の横がこぶのようにふくらむときは `sink` を増やす。耳のある子で面の作り直しに失敗するときは `span` を (5, 175) のように狭める
- **あごの張り出し**: `chin`。`brow` と同じ項目で、顔の下の縁に付く。フードの服を着る子は `None`
- **なだらかな肩**: 頭から腕へ続く斜面は `jolly.SHOULDERS`（`lumps` に入る）。腕の付け根を高くして作ると、腕を上げたとき肩の後ろへ突き出る。`lumps` を自分の物に差し替えるときは、`=` でなく `+=` で足す。
  カーディガンを着る子は `cardigan` に `'under': jolly.SHOULDERS` も書く。書かないと肩の毛が編み地を突き抜ける
- **丸い耳・しっぽ・鼻先・こぶ**: `lumps = [{'chain': [(x, y, z, 半径), …], 'blend': 0.03}]`。玉をつないだ形が体に溶け込む。左右は自動で写らないので両方書く。
  体と一緒に動くだけで、しっぽだけを振ることはできない
- `lumps` は体の一部なので、**服を着せると服に包まれる**。服の外に出す物（裾から出るしっぽ、フードの上のくちばし）は `solid_piece` で作る（下の「くちばし・指・メガネ」。材質を `fur` にすれば体と同じ毛が生える）
- 背の高い耳は `hollow` を 0 にする。くぼみと高さを両方大きくすると、くぼみの縁が崩れる

## 顔

`face`: 開口の中心の高さ `y`、半幅 `hx`、半高 `hy`、角ばり `square`、下すぼまり `narrow`（正で下が広い）、ふくらみ `bulge`、球面の強さ `dome`（既定 2.4。小さいほど縁から丸く、2 で球に近い）、`eye = (x, y, 半径)`、`mouth = (y, 幅, 深さ)`、`blush = (x, y, 半径)`。

**`y` `hx` `hy` `narrow` と頬は、パックの `face` にも同じ値を書く**（`{ "y", "hx", "hy", "narrow", "blushAt": [x, y, 半径], "blush": "#色" }`）。毛がここを避けて生え、頬もここに塗られる。片方だけ変えると、毛が顔に掛かるか、縁に隙間ができる。

目と口は `kit/face.py` が作る。長いまつげ、ジト目、牙などは、`kit/face.py` を変えずに、`extras`（下の「いつも付いている物」）で自分の `figures/<id>.py` に形を足す（まばたきには付いてこない）。目をつぶる動きは目の部品 `Eye_L` `Eye_R` を縦に縮めて作るので、目の名前は変えない。

## 服

服は「体の外にもう 1 枚の面を作り、隠れた皮膚を捨てる」もの。`s['garment'] = 'モジュール:クラス名'` で選ぶ。

**もこもこの服（パーカー、ベスト、着ぐるみ）** は `kit/plush.py` の `Plush`。寸法は `s['plush']`（意味は同じファイルの冒頭）。

```python
s['garment'] = 'kit.plush:Plush'
s['plush'] = {'offset': 0.020, 'pile': 0.013, 'hem': -0.30, 'neck': None, 'hood': 1.13, 'arm_end': 0.72, 'faces': 7000}
```

- `hood` は開口の大きさ（顔の開口に対する倍率）。1.13 で、顔のまわりに体の毛が指 1 本ぶん残る
- `arm_end` は 1.3 で手まで隠れる。`None` で袖なし
- `pile` を 0 にすると、毛の無いなめらかな布になる。材質はクラスの `material` で変える
- 毛の見た目はパックの `furs.plush`。書かないと起動時に `needs furs.plush` で止まる

```json
"furs": { "plush": { "color": "#e9ddc6", "tip": "#fffaf0", "shade": "#c9b48e", "length": 1.0, "lie": 0.5, "lock": 0.35, "locks": 14, "hairs": 40, "strands": 30000 } }
```

`furs` には `fur` の設定が下敷きに入るので、違うところだけ書けばよい。ボア（もこもこ）は `lie` を小さく `lock` を大きく、起毛（なめらか）は逆にする。

**編んだカーディガン**は `kit/knitwear.py` の `Cardigan`（寸法は `figures/cat.py` の `cardigan`）。布の服の手本。前立て・裾・袖口のゴム編みも付く。

- 襟を低くしたら、布を体に寄せる高さ `neck`（下と上）も下げる。元のままだと、襟が棚のように浮いて厚く見える。肩先は `shoulder`、縁の厚みは `rib`（意味は `Cardigan` の説明）
- 編み目は 2 種類。太くそろった `knit`（何も書かないとこれ）と、細かく不ぞろいな `handknit`: `"materials": { "cardigan": { "map": "handknit", "size": 0.152, "normal": 2.2, "color": "#12161f" } }`

**どちらでもない服**は、`Plush` を継いで `whole()` か `sleeve()` を書き換えるのが早い。ポケットや V 字の開口は、`whole()` の中で距離の関数を足し引きする。

```python
class Hoodie(Plush):
    def whole(self, p):
        f = super().whole(p)
        return sdf.smin(f, pocket(p), 0.01)      # 足す。引くときは sdf.smax(f, -hole(p), 0.01)
```

**色の違うポケットや胸当て**は、`whole()` に足しても服と同じ色にしかならない。別の材質の `solid_piece` を当てる。

```python
def pouch(fig):
    off = fig.s['plush']['offset']
    def solid(p):
        shell = sdf.smax(fig.trunk(p, off + 0.019), -fig.trunk(p, off - 0.004), 0.004)       # 体に沿う薄い板。塊にすると裏の陰で白がくすむ
        flat = sdf.smax(sdf.smax(np.abs(p[:, 0]) - 0.20, p[:, 1] + 0.12, 0.035), -0.42 - p[:, 1], 0.035)
        return sdf.smax(sdf.smax(shell, flat, 0.016), 0.05 - p[:, 2], 0.01)                  # 前だけ
    return [solid_piece(fig, 'Pouch', 'fur_pocket', solid, (-0.32, -0.48, 0.02), (0.32, -0.08, 0.46), step=0.010, pile=0.008)]
```

毛の色はパックの `furs.pocket` に書く（`fur_…` という材質は `materials.json` には要らない）。

**フードの形**は `hood` の倍率だけでは作れない。`whole()` で 3 つ足す: 首より上だけを外へ 2〜4 cm 厚くする（`fig.swollen(p, 厚み)` を首の高さで切って `smin`）、前の縁の奥行きを高さごとに決めて切る（`smax(f, z − 縁の奥行き)`。横顔がどこまで見えるかがこれで決まる）、開口の縁に太さ 3 cm の丸い縁を付ける（縁の点をつないだ管を `smin`）。

一から書くときの約束（`figure.py` が呼ぶ）:

| メソッド | 返すもの |
|---|---|
| `__init__(self, fig)` | `fig.s` が spec、`fig.trunk(p, 厚み)` `fig.arms[0]` `fig.torso` が体の形 |
| `pieces()` | `Piece` の一覧。`skin` は `(骨, 0, 重み)`、毛を持たせるなら `flow` を付け、材質名を `fur_<名前>` にする（`kit/plush.py` の `furnish()` がまとめてやる） |
| `covers(v, part)` | 体の点のうち、服に隠れるもの。`part` は 0 胴・1 左腕・2 右腕 |
| `edges()` | 服の縁の点。体の毛がここへ向けて短くなり、縁を突き抜けない |

距離の関数（`kit/sdf.py`）: `ellipsoid(p, 中心, 半径3つ)`、`round_cone(p, a, b, ra, rb)`、`chain(p, 玉)`、`stack(p, 断面)`、`smin`（溶かして足す）、`smax`（丸く切り取る）。どれも `p` が `(n, 3)`、負が内側。

## くちばし・指・メガネ

**いつも付いている物**は `s['extras'] = ['figures.duck:beak', 'figures.duck:toes']`。関数は `fig` を受け取り `Piece` の一覧を返す。

```python
from kit import sdf
from kit.plush import solid_piece

def toes(fig):
    out = []
    for side, bone in ((1, 3), (-1, 4)):                     # 骨 3 = 左脚、4 = 右脚。0 = 体、1・2 = 腕、5・6 = 耳
        foot = lambda p, side=side: sdf.chain(p, [(side * 0.18, -0.72, 0.10, 0.035), (side * 0.18, -0.725, 0.21, 0.028)])
        out.append(solid_piece(fig, f'Toe_{side}', 'toe', foot, (-0.35, -0.80, -0.05), (0.35, -0.62, 0.30), step=0.006, bone=bone))
    return out
```

- `step` は面の大きさ。いちばん細い所の 1/3 以下にする。粗いと消えるか、ぎざぎざになる
- 箱（`lo` `hi`）は形より 2〜3 cm 広く取る。形が箱に触れると `cut open by the box` で止まる
- 足を大きくしたら、座った所を低い角度から撮る。机やテーブルに当たるなら、パックの `poses.sit.legPitch`（−1.2）を −0.9 くらいに戻す
- 材質（`toe`）は、キャラの `pack.json` の `"materials": { "toe": { "color": "#e8a03c", "rough": 0.6 } }` に足す（キーの意味は textures.md）
- 顔に付ける物の奥行きは `face.surface(fig, x, y)`、毛の体に付ける物は `fig.skin_z(x, y)`。毛の長さ（約 3 cm）だけ手前に出さないと、毛に埋もれる

**着けたり外したりする物**（メガネ、帽子）は `s['accessories'] = ['Glasses']` に書く。`kit/gear.py` に細い丸眼鏡 `Glasses`（`s['glasses'] = (左右の位置, 輪の半径)` で大きさを変える）、`Sunglasses`、`Headphones` がある。新しい物をいつも付けるなら、上の `extras` で作る。着け外しするなら、`kit/gear.py` に小文字の関数を足して頭文字を大文字で書く（`tube()` が針金や縁に使える）。そこはキットの部品なので、次の更新は `changed by hand` で止まる。いつ着けるかはパックの `accessories`（`{"Glasses": {}}` で常時）。
使わない小物は、`spec` から外すだけでなくパックでも `"Sunglasses": null` にする。片方だけだと `no accessory Acc_Sunglasses` で止まる。
毛を押さえる物は `fur.pressedBy` に、着けたときの位置を球か棒で書く（`assets/studio/README.md`）。

**キャラと一緒に浮く小物**（水晶玉など）を手から離して動かす仕組みは無い。部屋の家具か、`props`（手に取る道具）として置く。

## 毛と色

`fur`（パック）: `color`（全体）、`tip`（毛先。少し明るく）、`shade`（根元と陰。同じ色相で暗く、彩度を上げる）、`length`、`lie`（寝かせ具合）、`lock`・`locks`（房のまとまりと数）、`hairs`、`shine`、`strands`（輪郭の毛の数）、`tuft`（房の盛り上がり。0〜1）、`lockLong`（房の縦長の度合い。1 で丸い）、`streak`（毛の濃淡の筋。既定 0.95、なめらかに見せるなら 0.45）。全キーは `assets/studio/README.md`。

- 色は朝・昼・夜・雨で見比べる。昼だけで合わせると夜に濁る。白い毛が夜に橙へ寄るときは `adapt` を上げる
- 黒い毛は `#000` にしない。`color` を `#2a2a2e` くらいにし、`tip` を 2 段明るくすると、毛並みと丸みが残る
- `length` 1.8 以上は、服や小物を突き抜ける
- 毛の長さを部位で変えるのは `spec` の `fur`（`head` `length` `arm` `hand` `foot` `ear` `rim`、単位 m）

## 体を変えたら測り直す数

体の形に合わせて手で決めた数が、パックに残っている。古いままでも起動はするので、症状で気づくしかない。

| 数 | 何に従うか | 古いままだと | 直し方 |
|---|---|---|---|
| `reach.*.hand` | 肩・肘・手の位置（大きさ `characterScale` だけを変えた分は、`reach.scale` を見て起動時に合わせる） | カップや本の手前で手が止まる、突き抜ける | `node scripts/measure_reach.mjs <URL> <id> --write app/packs/characters/<id>/pack.json` |
| `occluders` | 胴の太さ、脚・手の位置 | 床の影の形が違う、影が体からはみ出す | 球 `[節点, x, y, z, 半径]` を体に合わせて書き直す。胴は 3 個で足りる |
| `face` | `spec` の `face` | 毛が顔に掛かる、頬がずれる | 同じ値にする |
| `body.closeBox` `bodyBox` | 頭の高さ、耳、体の幅 | 寄りで耳や足が切れる、小さく写る | 体を囲む箱 `[[左, 下, 後ろ], [右, 上, 前]]` |
| `poses.sit.rest`、`poses.lie.backDepth` | 腕の長さ、背中の厚み | 座ると手が腿に埋まる、寝ると布団に沈む | 下の `arm_ik.py`／背中の奥行きに合わせる |
| クリップの腕（`drink` `eat` `read` `playGuitar`） | 口・胸・腿と手の距離 | カップが口に届かない、本が体に刺さる | 口の高さが 3 cm 以上変わったら直す。やり方は下 |
| `worn.*.armsOver`（部屋） | 腕の長さ | 毛布やギターの縁に腕が潜る | 0.02 ずつ増やす |
| `fur.pressedBy` | 小物の位置 | 毛が小物を突き抜ける、何もない所がへこむ | 球の位置を合わせる |

`arm_ik.py` は、手を点へ持っていく角度を出す。点は体の座標（右手は x が負）。

```sh
uv run --with numpy python3 scripts/arm_ik.py duck 0.12 0.30 0.36 low          # 左手を口の下へ。low = 肘を下げる
uv run --with numpy python3 scripts/arm_ik.py duck -0.20 -0.25 0.40 out --hand R
```

**口の高さが変わったときの飲む・食べる**: Jolly の手の点を出し、口がずれた分だけ動かして、自分の体の角度に戻す。

```sh
uv run --with numpy python3 scripts/arm_ik.py jolly --of 1.40 -0.69 1.04 0.44     # everyday の drink、口元の時刻 2.3 の lift out bend in → 0.152 0.216 0.455
uv run --with numpy python3 scripts/arm_ik.py duck 0.152 0.116 0.455 low        # 口（face の mouth の 1 つ目）が 10 cm 低い子
```

出た角度を、その時刻（`drink` なら左手 2.3 と 3.9、右手 2.25 と 3.95）の値と入れ替えて `behaviors/<id>-day` の `motion.clips` に書く。`eat` も同じ。手が膝やテーブルにある時刻の値はそのまま。横から `midway("drink", 3)` で撮って確かめる。

体が Jolly と同じ太さ・腕なら、測り直しは要らない（耳・服・色だけの違いなら `closeBox` だけ見る）。

## 限界

- 動く関節は、体・両腕（肩と肘）・両脚・両耳だけ。しっぽや翼を別に動かすには、`app/js/studio/character.js` の関節と `kit/figure.py` の `weights()` の両方を広げる
- 立って歩く体つき専用。四つ足、首の長い体は、歩き方と座り方のクリップを全部作り直すことになる
- 口は 1 本の線が開くだけ。くちばしは開かない
