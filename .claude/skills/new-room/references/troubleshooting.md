# うまくいかないとき

起動時のエラーは、画面の「読み込めませんでした」とブラウザのコンソールに、**どのファイルのどの名前か**まで出る。`scripts/snap.mjs` も同じ文を `BAD` の行に出す。

## 起動時に止まる

| 出る文 | 原因と直し方 |
|---|---|
| `… needs furs.plush in the character pack` | 毛の生えた服があるのに、パックに `furs.<名前>` が無い |
| `no accessory Acc_Sunglasses` | 元のパックの小物を継いでいる。`"accessories": { "Sunglasses": null }` |
| `place "table" names a missing anchor …` | `room.py` の `ANCHORS` と `places` の名前が違う。`export` を忘れたときも出る |
| `stand place … needs walk.stand and walk.face` | 居場所に立つ点か向きが無い |
| `props.….on: nothing to put it on within …` | 道具の置き場所の下に面が無い。家具を動かして、居場所か `props` の位置が元のまま |
| `… is not a target of room pack …` | 外した家具に反応する行が残っている。`scripts/prune_pack.py <部屋> --behavior <行動>` |
| `… names "…", not one of the baked layers …` | `layers()` から消したレイヤーが残っている。同じく `prune_pack.py` |
| `texture set "…" is not in textures.json` | `prep.py` を通していない |
| `day.choices use "weather"; the instance has no climate` | `climate` は消さず、季節と天気を 1 つだけにする（light-and-sky.md） |
| `memory pack …: room pack … has no "photos"` | ボードの無い部屋に、写真のある思い出がある。`photo` を消すか、インスタンスの `packs.memory` を消す |
| `… nobody of "people" is {…}` | 文に書いた `{名前}` が、思い出パックの `people` に無い。`id` の綴りを直すか、`people` に足す。名前でなければ `{ }` を外す |
| `… {years} is filled in only in …` `{days} …` | `{years}` `{days}` は `anniversary` の中だけ。`{years}` は文だけの項目だけ。外すか、`anniversary` に移す |
| `… .since is "YYYY-MM-DD" …` | 人に `anniversary` を書いたら、始まりの日 `since` が要る |
| `note: … .about names "…"` で「思い出を聞く」が出ない | 部屋の `targets` に無い名前か、触ると札の出る `photos` `keepsakes`。`targets` の名前に直す |
| `material … is not in materials.json`（Blender） | 形のコードが使う材質を、部屋の `materials.json` か、部屋・キャラの `pack.json` の `"materials"` に足す |
| `motion.errands.photos: no place of room pack … offers memories` | 思い出のボードも置き物の棚も無い部屋。`behavior_pack.py <id>-day without photos`（`dust` なら `clean` が無い） |
| `… names fishing, not in the behaviour pack`、`… names unknown buff` | 活動を手で消して、名前がどこかに残っている。戻して `behavior_pack.py … without` でやり直す。`character pack …` `memory pack …` `instance:` で始まるなら、そのファイルの一覧から名前を消す（`without` が `see to it:` で場所を書き出している） |
| `… cut open by the box it is meshed in (z low)`（Blender） | `solid_piece` の箱 `lo` `hi` を、書いてある側へ広げる |
| インスタンスが開かない | 名前に使えるのは a-z 0-9 と `-` |

| `the skin could not be remeshed into quads`（Blender） | 体のどこかが 1 cm より薄いか、切れている。たいていは耳。`width` を広げる、`hollow` を浅くする、耳先に小さい玉を足す（`lumps`。玉は 2 つ要る） |
| `Cannot find package '@playwright/test'` | `snap.mjs` などの検査はブラウザの部品を使う。`npm ci` のあと `npx playwright install chromium`。部屋を開くだけなら要らない |

Blender の道具は、失敗すると最後に `FAILED` と出て、終了コード 1 で終わる。GLB は前のまま残っているので、そのまま見比べない。

## エラーは出ないが、おかしい

| 症状 | 原因と直し方 |
|---|---|
| 直したのに画面が変わらない | ブラウザの再読み込みでキャッシュを使っている。強制再読み込み。GLB なら `"glb"` がまだ元のパックを指していないか |
| 光がまだらで、壁や床にでたらめな模様 | `room.glb` と `light/` が別の `build` のもの。`export` → `bake`（全レイヤー）→ `pack_light.py` をやり直す |
| 夜、棚の小物や体の一部だけが白く光る | 光を測る点が電球のすぐそばにある。`PROBES` をずらす（room.md） |
| 壁や笠のそばに明るい斑点 | 電球が面に近すぎる。`parts` で直接光と照り返しを分ける（light-and-sky.md） |
| 全体に粗い、ぼやけた光 | アトラスが足りない。大きくて目立たない物の `lm` を下げる |
| 面が黒い、透ける | 面が裏返っている。`look … --backfaces` で赤い所を探し、`.facing()` か `.outward()` |
| 物が床から浮いて見える | 影が無い。`TOGGLES` の物には `shell.floor_shade()` を足す |
| 裏へ回ると、壁の物だけ宙に残る | `cutaway[].nodes` に書き忘れ |
| 部屋が昼も暗い | 太陽が壁の裏から当たっている。方位を手前か左へ |
| 寝ると足やくちばしが布団を突き抜ける | 体を変えたあと部屋を作り直していない。部屋を `build` → `export` → `bake` |
| 前は通れた道で家具に当たる | 服や体つきで体が太くなった。`scripts/room_plan.py` をその子で流し、名指しされた家具から `via` を離す |
| 椅子の無い所に座る、家具を突き抜けて歩く | `places` `walk` が元のまま。`scripts/room_plan.py` の図で直す |
| ボタンや行動が出ない | 役割か道具が無い、手が届かない。`scripts/check_instance.mjs` の `out of reach` と一覧を見る |
| 手がカップや本に届かない、潜る | 体に従う数が古い（character.md の表）。`measure_reach.mjs` → `arm_ik.py` |
| 毛が顔に掛かる、顔のまわりに隙間 | `spec` の `face` とパックの `face` がずれている |
| 毛が服や小物を突き抜ける | `length` を下げるか、服の `offset` を 5 mm 増やすか、`fur.pressedBy` を足す |
| 小さな部品が消える、ぎざぎざ | `solid_piece` の `step` を細い所の 1/3 以下に |
| 黒い服に当てた白い布がくすむ | 部品が体まで埋まった塊になっていて、裏の陰が混ざっている。体の厚みを引いて薄い板にする（character.md のポケット） |
| しっぽが服に隠れる | `lumps` は服に包まれる。`solid_piece` にする |
| 夜なのに星が見えない | 全景は見下ろしている。`sky.starFloor`（light-and-sky.md） |
| 家具を外して時間帯を減らしたら朝が夜になる | `prune_pack.py` の `lookByHour is now …` の行。残った見え方の時刻を書き直す |
| 部品が毛に埋もれる | 毛の長さだけ手前に出す |
| 腕の付け根に隙間、膜 | 腕を動かしたのに `joints` が元のまま |
| 耳の片方だけ先が欠ける | 先が細すぎる。耳先に小さい玉を足す（`lumps`。左右とも、玉は 2 つずつ） |
| 耳の外側が頭の横まで流れる、根元がくびれる | `ears` の `root`（character.md） |
| 長い耳の縁が崩れる | `hollow` を小さくするか 0 に。高さとくぼみを両方大きくすることはできない |
| 黒い毛や服がただの黒い塊 | 色が暗すぎる。`color` を 2 段、`tip` を 4 段明るく |
| 白い毛が夜に橙色 | `adapt` を 0.5〜0.6 に |
| 白い物が光って飛ぶ | `film.bloom` か露出が高い。笠なら `most` |
| 弦や針金がちらつく | 材質に `fine`（半径 m）。重なる物は、奥のものを先に材質表へ書く |
| 雪が石に見える | 丸い玉ではなく横長のかたまりに。材質に `snow: true` |
| 夜の雲が岩に見える | その見え方の `sky.relief` を 0.6 に |
| スマホで重い | `faces` を増やしすぎ（体 8000、服 7000 が目安）、`fur.layers` を増やしている |

## 作業の途中で

| 症状 | 原因と直し方 |
|---|---|
| `build` が長い | 布を落とす計算。1 回目だけで、結果は `assets/studio/out/cloth/` に残る。`bedding.py` か `BED` を変えると計算し直す |
| `bake` がとても長い | GPU が使われていない（ログの最初に CPU と出る）。形の確認には `look`、試し焼きは `--spp 16` |
| 検査が `ERR_CONNECTION_TIMED_OUT` | Python の簡易サーバーに一度に集まりすぎた。もう一度流す |
| 焼き直すたびに光のファイルが変わる | 乱数の分だけ違う。見た目は同じ。`room.glb` と `light/` を必ず同じ回のもので保存する |
