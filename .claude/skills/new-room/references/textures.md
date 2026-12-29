# テクスチャと材質

目次: まず色だけで試す / 材質の書き方 / 同梱のテクスチャ / 新しいテクスチャ / 絵と写真を自分の子にする

## まず色だけで試す

テクスチャは「質感」で、色は材質が決める。`color` が**面の平均の色**になるように掛かるので、同じ `linen` から生成りのカーテンも紺のクッションも作れる。
新しいテクスチャが要るのは、質感が同梱に無いときだけ（デニム、大理石、タイル、氷など）。

色を変えて再読み込みすれば、画面にすぐ出る。焼いた照り返しの色だけは古いままなので、大きい面（床・壁・掛け布団）の色を大きく変えたら、GPU のあるパソコンでは最後に光を焼き直す。焼かなくても部屋は動き、違いは小さい。

## 材質の書き方

部屋やキャラの `materials.json` が元の表。**色や質感を少し変えるだけなら、表は写さず、`pack.json` の `"materials"` に違うところだけ書く**（名前もキーも、書いたものだけが元の表に重なる）:

```json
{ "id": "mint", "extends": "../diorama/pack.json",
  "materials": { "velvet_green": { "color": "#d98a7a" }, "wallpaper": { "map": "paint", "color": "#cfe3da" } } }
```

見本の部屋（`diorama`）で、大きい面を持つ名前:

| 名前 | 場所 |
|---|---|
| `wallpaper` `wainscot` `siding` | 内側の壁の上、内側の壁の腰板、外側の壁 |
| `paint_red` | 壁の上端の縁。屋根は無いので、屋根の色にあたるのはここ |
| `floor` `wood_table` | 床、机・棚・時計などの木 |
| `velvet_green` `chair_blue` | ひじ掛けのソファ、机の椅子 |
| `duvet_blue` `duvet_light` `pillow` `throw` | 掛け布団の 2 色、まくら、ひざ掛け |
| `linen_curtain` `linen_sage` | カーテン、カーテンの留め紐・ソファのクッション・食事の敷物 |

GLB も光もない、この数行だけで部屋になる。名前を書き間違えると、起動時に `materials names "…"` で止まる。1 つの材質の全部のキー:

```json
"velvet_green": { "map": "velvet", "color": "#3f7048", "rough": 0.9, "sheen": 0.55, "soft": true }
```

| キー | 意味 |
|---|---|
| `map` | テクスチャの名前。無ければ単色 |
| `color` | 面の平均の色 |
| `size` | 1 枚が何 m にあたるか。書かなければテクスチャ自身の値。大きくすると目が粗く見える |
| `rough` | 0 で鏡、1 でつや消し。布 1.0、木 0.6、塗装 0.4、ガラス 0.05 |
| `normal` | 凹凸の強さ（既定 1） |
| `sheen` | 布の縁の白い光。ベルベット 0.5、綿 0.15 |
| `metal` `spec` `coat` | 金属、映り込みの強さ、ニス |
| `translucent` | 裏からの光が透ける量（カーテン 0.45、葉 0.35、笠 0.6） |
| `twoSided` | 裏からも見える薄い物（布、葉、紙） |
| `soft` | 座ると沈む |
| `glow` `glowColor` `glowGain` `most` | 光る物。`glow` は `looks.*.glow` の組の名前、`most` は白飛びを止める上限（笠に付ける） |
| `crystal` | 透きとおった玉や氷（room.md の「光る物」）。中が見え、縁に部屋が映る |
| `shell` | `"grass"` 芝、`"shag"` 毛足の長い敷物 |
| `snow` | 雪の陰影 |
| `vertexColor` | 形ごとの色を掛ける |
| `uvTexture` | 絵や葉のように、画像の決まった所を貼る |
| `fine` | 弦のように細い物の半径 m |

残りは `ARCHITECTURE.md` の `materialsFile`。色は sRGB の `#rrggbb`。真っ白と真っ黒は避け、`#f2ede2` と `#1b1c20` あたりを端にする（光が当たる余地が残る）。
ガラス・画面・光る物の名前は、部屋の `pack.json` の `unbaked` にも書く。

## 同梱のテクスチャ（`app/textures/`）

木 `floor_oak`（床板） `herring`（寄せ木） `oak` `cherry` `veneer` ／ 布 `linen` `jersey` `velvet` `quilt`（キルト） `terry`（タオル） `boucle`（もこもこ） `leather`（革） `chairwool` `hessian`（麻袋） `knit` `handknit`（細かく不ぞろい） `rib`（編み） ／
壁 `wallpaper`（縦じま） `paint` ／ 焼き物 `ceramic` `terracotta` ／ 外 `rock` `moss` `snow` `soil` `bark` ／ 抜き `leaf` `fir` `sprig`（桜・レモン・楓・松） ／ ほか `cork` `wicker` `books`（背表紙） `print`（絵）

それぞれ `_d.webp`（色）と `_n.webp`（凹凸とつや）の 2 枚で、`textures.json` に 1 枚の大きさ（m）と平均の色がある。画像だけ置いても使えない。必ず `prep.py` で作る。スマホとタブレットは `half/` の半分の大きさを読む。`prep.py` が一緒に作る（手で画像を差し替えたときは `python3 scripts/half_textures.py`）。

## 新しいテクスチャ

[Poly Haven](https://polyhaven.com/textures) のスキャン（CC0。登録不要、商用可、表示義務なし）から作る。ページの URL の最後が素材の名前。

```sh
cd assets/studio
python3 textures/fetch.py /tmp/scans denim_fabric                  # Diffuse nor_gl Rough の 3 枚
# textures/prep.py の SETS に 1 行足す:
#   'denim': lambda: scan('denim', 'denim_fabric', 0.3, 1024, gray=1, contrast=1.2),
uv run --with numpy --with pillow --with scipy python3 textures/prep.py /tmp/scans ../../app/textures denim
```

`scan(名前, 素材, 1 枚の大きさ m, 画素数, …)`:

- `gray=1` で色を抜く。1 枚でいろいろな色に使う布に。木や岩は抜かない
- `flat=0.6` で大きな明るさのむらを取る。並べたとき、同じ模様の繰り返しが目立つのを防ぐ
- `rot=True` は木目が縦の素材を横にする（木目は画像の横が基準）
- `contrast` は 1.0〜1.5。`rough=(0.2, 0.75)` はつやの幅
- `size` は実物の大きさ。素材のページに書いてある寸法から始める

名前を付けて作れば、ほかのテクスチャは変わらない。名前を省くと全部作り直す。元の素材を全部使うときは `fetch.py /tmp/scans`（引数なし、42 MB）。

自分の写真から作るときは、`/tmp/scans/<好きな名前>/` に同じ 3 枚を `Diffuse.jpg` `nor_gl.jpg` `Rough.jpg` として置く。継ぎ目の出ない写真で、凹凸が無ければ一色の `#8080ff`、つやが無ければ一色の灰色でよい。
配布元の利用条件を確かめ、出典を `assets/studio/README.md` の「出典」に足す。

模様を描くとき（壁紙、タイル、編み目、寄せ木の床）は、`prep.py` の `wallpaper()` か `knit()` を写して関数を書き、`SETS` に足す。画像の左右と上下がつながるように、ノイズは `tile_noise()` を使う。

## 絵と写真を自分の子にする

**壁の絵**は 1 枚だけ別にある（材質 `picture`）。キットの 8 枚は `pick_room.py` の `picture=`、自分の画像は `python3 scripts/wall_picture.py <id> 絵.png`。`prep.py` は要らない。写真の撮影場所や日時は入らないが、部屋を開ける人には誰でも見えるので、人の写真は先に確かめる。版 22 までに作った部屋は壁の絵も `print` の中にあり、下の手順の `hill.png`（横 5 : 縦 4）で替える（道具は `nothing was changed` と言う）。

棚の写真、カレンダー、机のメモは `print` という 1 枚に入っていて、クリーム色の子と桃色の子が描いてある。ほかの部屋もこの 1 枚を使うので、書き換えずに、自分の部屋だけの 1 枚（`print_<id>`）を作る。

1. 自分の子を撮る: `node scripts/snap.mjs /tmp/me <URL> 'garden|instance=<id>&at=12:30|1024x1024@1||bare(); go("window","gazeOut"); view(0)'`
2. `/tmp/scans/print_<id>/` に `garden.png`（棚の写真、正方形）、`snow.png`（カレンダー、横 5 : 縦 3）として置く。無いものは元の絵のまま
3. `prep.py /tmp/scans ../../app/textures print_<id>`
4. 部屋の `pack.json` に `"materials": { "print": { "map": "print_<id>" } }`

GLB も光も作り直さなくてよい。思い出のボードの写真は別で、思い出パックの `photos/` が使われる（behavior.md）。
