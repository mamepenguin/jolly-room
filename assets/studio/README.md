# スタジオ: 部屋とキャラクターの作り方

ここは制作コマンドの一覧。別のキャラや部屋に作り替えるときの進め方は `.claude/skills/new-room/SKILL.md` から読む。

`app/packs/characters/` と `app/packs/rooms/` の 3D を、コードから作る。
実行時のコアとパックの約束は `ARCHITECTURE.md` のまま変わらない。

| 場所 | 中身 |
|---|---|
| `figures/<名前>.py` | キャラの寸法（胴の断面、耳、カーディガンなど） |
| `rooms/<id>/` | 部屋の形、置き場所（`ANCHORS`）、光のレイヤー（`layers()`） |
| `kit/` | どの部屋・キャラでも使う部品（造形、布、編み物、アトラス、書き出し） |
| `textures/` | `fetch.py` が CC0 のスキャンを取り、`prep.py` がそれと描いた模様から `app/textures/` を作る |
| `app/js/studio/` | 実行時の描画（光の合成、素材、毛、空、仕上げ） |

必要なもの: Blender 5.3、`uv`。以下はすべてこのフォルダーで実行する。

## 部屋を作る

```sh
blender -b --factory-startup -P studio.py -- build  diorama            # 形とアトラス → out/diorama/room.blend
blender -b --factory-startup -P studio.py -- look   diorama --out x.png --cam=-6,-7,3.5 --at=0,0,0 --layer noon
blender -b --factory-startup -P studio.py -- export diorama            # app/packs/rooms/diorama/room.glb
blender -b --factory-startup -P studio.py -- bake   diorama --spp 160  # 光 → out/diorama/
uv run --with numpy --with pillow --with scipy python3 pack_light.py diorama   # → app/packs/rooms/diorama/light/
```

GLB は書き出しのときに `scripts/pack_glb.mjs` が劣化なしで圧縮する（要 `npm i`）。圧縮できなければそう表示し、元のまま残す。圧縮済みの物を素の GLB に戻すには `node scripts/pack_glb.mjs --open FILE.glb > plain.glb`。

形か `lm`（アトラスの密度）を変えるとアトラスの配置が変わる。`export` と `bake`（全レイヤー）を必ず両方やり直す。
色は `materials.json` を変えるだけで画面に反映されるが、照り返しの色は焼き直すまで古いまま残る。

`build` は 1 台で行う。GPU のある別の機械で焼くときは、`room.blend` をそこへ送って `bake` だけを流し、`lm_*.npy` と `marks.json` を戻して `export` 以降を続ける。別の機械で `build` すると、同じコードでも `layout()` の印が変わり、公開済みの光や家具と合わなくなる（macOS と Linux で確認）。

### 選べる家具

`rooms/diorama/room.py` の `SLOTS` に、置き場所と、そこに置ける家具（先頭が既定）を書く。家具の光はアトラスの決まった四角（`at`）に入るので、家具を足しても部屋とほかの家具の光は使える。
焼くのは、家具の無い部屋（`none`）と、その家具だけの部屋。全部を同じ `--spp` で焼く。

```sh
blender -b --factory-startup -P studio.py -- bake diorama --set none --spp 160
blender -b --factory-startup -P studio.py -- bake diorama --set chair=wood --spp 160
uv run --with numpy --with pillow python3 pack_furniture.py diorama            # → app/packs/furniture/diorama/（部屋の名前。attic loft glass も同じ）
uv run --with numpy --with pillow python3 pack_furniture.py diorama chair=wood # 足した 1 つだけ
```

- 先に `export` する。家具の形もそこで書き出される
- 部屋の側の形を変えたら、家具も全部焼き直し。合わない光は `pack_furniture.py` が断る
- 光を出す物は家具に入れない。隣の家具の影は写らない

### 家具を別の部屋で使う

`diorama` の家具は `diorama` の座標で書かれている。別の部屋は形のコードを写さず、置き場所ごとに `kit/move.py` の `Move(about=(x, y), to=(x, y), turn=度, lift=m)` を宣言して動かす（`rooms/attic/room.py`）。
`about` を中心に `turn` だけ回し（上から見て反時計回り）、`about` が `to` に来るように置く。

- `move.slot(D.SLOTS['chair'])`: 置き場所の全部の家具。`touch` の箱も一緒に動く。`says` の寄りの角度はキャラの向きから数えるので、そのまま（`walk.face` と `places` の `yawDeg` は部屋の向きなので `move.yaw()`）
- `move.builder(F.nightstand())`: 選べない家具や小物 1 つ。`move.anchor()` `move.point()` は `ANCHORS` と電球
- `move.seen()` `move.floor()` `move.touch()`: `pack.json` の点、歩く点、触れる箱
- `floor_shade()` を持つ物は、動かしたあと `reshade(b, 床の半幅, 床の半奥行き)`。床の絵をその部屋の板目に合わせる
- 着る人の座標で書いた物（`cozy.blanket_worn`）は動かさない。ベッドの縁の座る点は、ベッドと同じ `Move` で動かす

### 出し入れする物だけを焼き直す

`TOGGLES` の物を動かしたら、その物の光だけを焼き直せる。ほかの光は `out/` に残っている素データのまま使うので、前の `bake` の結果が要る。

```sh
blender -b --factory-startup -P studio.py -- bake diorama --spp 160 --only Prop_Notebook
blender -b --factory-startup -P studio.py -- bake diorama --set none --spp 160 --only Prop_Notebook   # 家具を選べる部屋では、家具の無い光も
uv run --with numpy --with pillow --with scipy python3 pack_light.py diorama
uv run --with numpy --with pillow python3 pack_furniture.py diorama none
```

家具を選べる部屋では、動かす前の置き場所を `marked` に書く。家具の光はその物に左右されないので、前に作った部屋でも同じ家具を使える。

物の形を変えるときは、前の形の `Builder` に `reshaped(新しい形)` を掛ける（`rooms/diorama/bedding.py` の `duvet_sleep`）。アトラスの配置と `layout()` は前の形のままなので、焼き直すのは形を変えた物だけで済む。道のりを模様に持つ部品（布団のパイピング）は、`uv_too` で UVMap も新しい形から取る。点の数と面の並びが違う形は断る。前の形は `kit.geo.aside()` の中で作る（抜かすと、印は変わらないまま、あとに作る物の UVMap がずれる）。

動かすか形を変える前に焼いた家具の素データは、`pack_furniture.py` が断る。その家具を詰め直すときは、`--set chair=wood --only Prop_Notebook` のように、動かした物だけを焼き直す。
部屋の素データだけを `--only` で焼き直したあと、家具を足すか詰め直すときも同じで、先に家具の組（`sets/<組>`）を `--only` で焼き直す。

### 光のレイヤー

光源ごとに 1 枚ずつ焼き、実行時に色と強さを掛けて足す。時刻・季節・天気の違いは `pack.json` の `looks` / `seasons` / `weather` だけで作り、焼き直しは要らない。

- `sky` `sun` `points` `area`: 光源の種類
- `parts`: 1 枚を何回かに分けて焼いて足す。壁際や笠の中の電球は `only: ['DIRECT']` で直接光だけを取り、照り返しは少し離した光か大きい光から取る。分けないと斑点が出る
- `show`: そのレイヤーでだけ点く飾り

`lm=0` で作った物はアトラスに載らず、プローブの光で照らされる。動かす小物と、細かすぎてアトラスを食う物に使う。
布は `Chunk.as_sheet()` で 1 枚のチャートにすると継ぎ目が出ない。

季節や行動で出し入れする物（`TOGGLES`）は、部屋の影には写らない。床に立つ物には、同じ `Builder` に `shell.floor_shade(b, 半径, x, y)` を足す。
縁へ向かって透ける床の写しで、その物の影だけを持って一緒に出入りする（素材は `fade`）。

### 別の部屋にする

手順は `.claude/skills/new-room/references/room.md` と `light-and-sky.md`。

時間帯を増やすだけなら焼き足さなくてよい。太陽の向きを変えたいときだけ `layers()` に 1 枚足し、`looks` に `like` で書く（`ARCHITECTURE.md`）。

模様替えだけなら `materials.json` の色と `furniture.py` の並びを変えれば足りる。

## キャラクターを作る

```sh
blender -b --factory-startup -P figure.py -- jolly
blender -b --factory-startup -P figure.py -- cat --out ../../app/packs/characters/cat/cat.glb
```

`figures/jolly.py` がベース。応用は、ベースの `spec()` を受け取って違うところだけ書く（`figures/cat.py` は耳とカーディガンだけ）。
パック側も同じで、`app/packs/characters/cat/pack.json` は `"extends": "../jolly/pack.json"` に色と耳の動きだけを足している。

手順と `spec` のキーは `.claude/skills/new-room/references/character.md`。形だけを 4 方向から見るには:

```sh
blender -b --factory-startup -P figure_look.py -- FIGURE.glb OUT.png ../../app/packs/characters/jolly/materials.json
```

`spec` に足せるもの: `lumps`（体に溶け込む耳・しっぽ・こぶ）、`garment`（服のクラス。`kit.plush:Plush` は毛の生えた服、`kit.knitwear:Cardigan` は編み物）、`extras`（くちばし・指など、いつも付く部品の関数）。作例は `figures/bear.py`。
毛の生えた服の見た目はパックの `furs.<名前>`（`fur` を下敷きにした差分）で、材質名 `fur_<名前>` に対応する。

腕は胴と別の皮膚で、肩の中の球で回る。`spec` の `flesh` があれば、肩の皮膚と服も腕に少し付いていく。胴と腕を 1 枚の皮膚にすると、腕を上げたとき脇に必ず膜が張る。
肘は `joints.Joint_Elbow`。蝶番ではなく、手までの長さの半分ほどにわたって弧を描いて曲がる。曲げる量はチャンネル `elbowL.bend`（前へ）と `elbowL.in`（内へ）で、
`rig.parts` の `with` に腕を書くと、腕が動いている間は肘の「休みの形」が消える。
服は `kit/knitwear.py` が胴と袖を別々に編み、肩だけ袖に半分ついていく。服で隠れる皮膚は書き出さない。
顔の開口には裏へ折り込んだ縁（素材名 `hem`、色は `fur.shade` から決まる）が付き、横から見ても奥の部屋が透けない。

`adapt`（pack.json、0〜1、既定 0.4）は、目が部屋の光に慣れたぶんとして、キャラが受ける光から色を抜く割合。0 にするとランプの下で白い毛が橙に染まる。
キャラのいる場所が部屋の中ほどより暗いと、受ける光を最大 1.6 倍まで自動で持ち上げる（窓辺や机で顔が沈まない）。明るい場所では何もしない。

毛は GLB に入っていない。皮膚メッシュの頂点が毛の向き・長さ・陰を持ち、ブラウザが殻を重ねて描く。
`fur` の基本: `color` `tip` `shade`（根元寄りの色、毛先、奥の影の色）、`length`（図で決めた長さへの倍率）、`lie`（寝かせ具合）、`lock` と `locks`（房のまとまりの強さと、10 cm あたりの房の数）、`lockLong`（房の縦長の度合い。既定 1）、`tuft`（房の盛り上がり。既定 0）、`streak`（毛の濃淡の筋。既定 0.95）、`hairs`（10 cm あたりの毛の数）、`density`、`shine`、`layers`（殻の枚数。`jolly` は 24。増やすほど重く、18 を切ると寄ったとき点の模様が見え始める。スマホは 12、タブレットは 16 まで）。
`occluders` は体の形を表す球 `[節点, x, y, z, 半径]`（末尾に `1` を足すと手）で、床や家具に落ちる影と毛どうしの陰に使う。`fill`（0〜1）は見る側から当てる弱い光の量。

寄ったときは殻の上に 1 本ずつの毛（`strands.js`）を重ね、輪郭を縁取る。`fur.strands`（根の数、既定 32000。それを超えた分は体の面に散る）、`fur.strandWidth`（m、既定 0.0012）、`fur.sheeny`（面の毛先の明るさ、既定 0.7）で濃さが変わる。`fur.form`（既定 0.45）は体の丸みの陰影の強さ。
`fur.pressedBy.<アクセサリー>` に球（`[x, y, z, 半径]`）か棒（続けてもう一方の端の `x, y, z`）を書くと、着けている間その下の毛が寝る。同時に効くのは、着けている小物を合わせて 4 個まで。棒の毛は遠い方の端へ向かって起き上がり、つるの先を隠す。

## 道具（リポジトリの一番上で実行する）

| 道具 | すること |
|---|---|
| `scripts/start_instance.py ID --name 名前 [--paint | --room [部屋]]` | すぐ動くひな形を作る |
| `scripts/snap.mjs` | 撮影と、その間のエラーの検出 |
| `scripts/check_instance.mjs` | 全部の空と時刻、14 日分の予定、届かない・浮いた道具 |
| `scripts/room_plan.py` | 部屋を上から見た図面と、その子の体では通れない道 |
| `scripts/prune_pack.py` | 写してきた部屋パックから、無い物を除く |
| `scripts/behavior_pack.py ID-day lines\|without …` | 行動パックのセリフを全部出す、しない行動を外す |
| `scripts/measure_reach.mjs` | 手の届く点を測り、キャラのパックに書く |
| `scripts/arm_ik.py` | 手を点へ持っていく腕の角度と、その逆 |
| `tests/studio_ui.mjs` `tests/studio_pack.mjs` | どの部屋でも使える検査 |
| `tests/behavior_pack.mjs` | どの行動を外しても部屋が開くか。`scripts/behavior_pack.py` か行動パックの形を変えたとき |
| `tests/start_instance.mjs` | ひな形のどの作り方でも部屋が開くか。`scripts/start_instance.py` `prune_pack.py` か、`jolly` `everyday` `diorama` `loft` を変えたとき |

## 画質

`pickTier()` がスマホ用とデスクトップ用を選ぶ。`?quality=phone` / `?quality=desk` で固定できる。
キャラに寄っている間だけ、キャラより奥を `focus.js` がレンズのようにぼかす。
描くのは、画面が 120Hz でも毎秒 60 コマまで（`core/cap.js`）。描画が追いつかない端末では `pace.js` が解像度を段階的に下げる（`quality` を固定したときは働かない）。

## 出典

木・布・岩・苔などのスキャンは Poly Haven（CC0）。壁紙、本の背、写真、編み目の模様は `textures/prep.py` が描く。

壁の絵の 3 枚は、メトロポリタン美術館が著作権なし（パブリックドメイン、CC0）で公開している画像から: 葛飾北斎「神奈川沖浪裏」（[45434](https://www.metmuseum.org/art/collection/search/45434)）、ゴッホ「糸杉のある麦畑」（[436535](https://www.metmuseum.org/art/collection/search/436535)）、ブリューゲル「穀物の収穫」（[435809](https://www.metmuseum.org/art/collection/search/435809)）。額に合わせて端を切ってある。ほかの 5 枚はこのキットのために描いた。
