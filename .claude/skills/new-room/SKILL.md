---
name: new-room
description: パソコンの AI エージェント（Claude Code など）が、このプロジェクトを、別のキャラクター（Jolly の亜種・色違い・自分の子）や別の部屋に作り替える手順。キャラの体型・耳・しっぽ・服・毛・小物、部屋の形・間取り・家具・背景・光、テクスチャ、行動やセリフのどれか 1 つでも変えるとき、「自分のキャラの部屋にしたい」「模様替えしたい」「家具を足したい・動かしたい」「この子で作って」と言われたとき、GLB の作り直しや光の焼き直しが要るか迷ったときは、必ずこのスキルから始める。
---

# 別のキャラクター・別の部屋に作り替える

**Blender と GPU のあるパソコンで、だれかの部屋を作る人のための手順。** あなたがその部屋に住む本人（Muse など）なら、ここではなく `SETUP.md` に従う。

動く仕組み（`app/js/`）はそのままで、**パック**（JSON と GLB）を差し替えて別の部屋にする。
GLB とテクスチャは手でモデリングせず、すべて `assets/studio/` の Python が作る。だから変えるのは数値とコードで、Blender の画面を開く必要はない。

## まず読む表: どこまで変えるか

| 変えたいもの | 触る場所 | 作り直し | 難しさ | 写せる見本 |
|---|---|---|---|---|
| 毛・頬の色、家具と壁の色・質感 | キャラと部屋の `pack.json`（`fur` `face` `"materials"`） | なし（家具は照り返しの色だけ古いまま残る） | 低 | `characters/mint` `rooms/mint` |
| 椅子・本棚・机・ベッドを、用意してある別の物に替える | `scripts/furnish.py`（[references/room.md](references/room.md) の「家具を選ぶ」） | なし（光も形も用意してある） | 低 | `app/packs/furniture` |
| 名前、画面の言葉 | `instances/<id>.json` | なし | 低 | `instances/mint.json` |
| 個性（歩くテンポ、しぐさ、性格） | `behaviors/<id>-day` の `motion` `idle` `day`（[references/behavior.md](references/behavior.md) の「個性」） | なし | 低 | 同じ節の例 |
| 起きる時刻、好み、口調 | `behaviors/<id>-day` | なし | 低 | `behaviors/late-riser` |
| しない行動を外す（釣り、ギターなど） | `scripts/behavior_pack.py` | なし | 低 | `behaviors/bear-day` |
| 思い出、写真、記念の品 | `memories/<id>-diary` | なし | 低 | `memories/sample-diary`、写真は `scripts/sample_photos.sh` |
| 空・雲・時間帯の色、季節、天気 | 部屋の `pack.json` の `looks` `seasons` `weather` | なし | 低〜中 | `rooms/loft` |
| 体型、耳、しっぽ、顔の配置 | `figures/<id>.py` | キャラ GLB（1 分以内） | 中 | `figures/cat.py` `figures/bear.py` |
| もこもこの服、フード、くちばし、足の指 | `figures/<id>.py` + `kit/plush.py` | キャラ GLB | 中 | `figures/bear.py` |
| 編んだ服 | `figures/<id>.py` + `kit/knitwear.py` | キャラ GLB | 中 | `figures/cat.py` |
| 決まった形にない服や小物 | 自分で形のコードを書く | キャラ GLB | 高 | `kit/gear.py` |
| 家具を動かす・外す | `rooms/<id>/room.py` と部屋の `pack.json` | 部屋 GLB と**光を全部** | 中 | `rooms/loft` |
| 自分で作った小道具・置き物 | `rooms/<id>/shapes.js` と部屋の `pack.json`（`"shapes"` `props`） | なし | 低〜中 | references/room.md「自作の小道具」。手に持って使うなら references/behavior.md「自分の道具を使う行動」 |
| 新しい家具 | `rooms/<id>/` に形のコード | 部屋 GLB と光を全部 | 中〜高 | `rooms/loft` |
| 部屋の形、窓・ドアの位置、窓の外 | `rooms/<id>/shell.py` | 部屋 GLB と光を全部 | 高 | `rooms/loft` |
| 新しい素材感（布・木・石） | `textures/` | テクスチャ → 部屋 GLB と光 | 中 | `textures/prep.py` の `SETS` |
| 今ない動き（泳ぐ、料理など） | `behaviors/` のクリップと役割 | なし | 高 | `behaviors/everyday` の `motion.clips` |

見本の置き場所は、パックが `app/packs/`、形のコードが `assets/studio/`。`?instance=mint` `cat` `bear` で開くと、見本がそのまま動く。
自分の子にいちばん近い見本を選び、そのファイルを写して数字や言葉を変える。何もない所から書くより、動く状態を保ったまま進められる。

キャラと部屋は別々に、同時に進められる。色やセリフ、顔だけの変更なら、もう一方は作り直さない。
**体の太さ・服・足など形が変わったときは、最後に 2 つを合わせる**。別々に通った検査が、合わせると落ちることがある（1.7 cm 太いだけで、机の椅子の横を通れなくなった）。

1. `scripts/room_plan.py` をその子で流し、名指しされた家具から `walk.via` を離す
2. 部屋が自分のものなら `build` → `export` → `bake`（掛け布団と毛布を、その子の体の上に落とし直す）。元の部屋のままなら、寝ている所と毛布に入った所を撮って、突き抜けていないか見る
3. `check_instance.mjs` と `studio_ui.mjs` を流し直す

## 必要なもの、費用

| 道具 | 使うところ | 費用 |
|---|---|---|
| Blender 5.3（`blender` で起動できること） | キャラ・部屋の GLB、光の焼き込み | 無料 |
| `uv`（Python の実行。numpy・pillow・scipy を自動で入れる） | 光の圧縮、テクスチャ、図面、腕の計算 | 無料 |
| Node 22.15 以上と Playwright（`npm i && npx playwright install chromium`） | 撮影と検査 | 無料 |
| ふつうのブラウザ（WebGL2） | 見る | 無料 |
| Poly Haven のスキャン | テクスチャを作り直すときだけ | 無料（CC0、商用可） |

有料の 3D 生成サービスや素材は使わない。お金がかかるのは、AI エージェントに頼むときの利用量だけ。
Blender は Mac で `blender` が無ければ `alias blender=/Applications/Blender.app/Contents/MacOS/Blender`（スクリプトでは絶対パス）。

光の焼き込みは GPU があれば自動で使う（Metal / OptiX / CUDA / HIP / oneAPI）。無ければ CPU で動くが遅い。Mac（Apple シリコン）以外での通し制作はまだ誰も確かめていない。

Apple M3 Max での実測: キャラ GLB 20〜40 秒、部屋の形は最初の 1 回だけ 3 分半（布を落とす計算。結果は残り、布を変えなければ次から数十秒）、光の全レイヤーは試し（`--spp 16`）4 分・本番（`--spp 160`）10 分。
ほかの作業で GPU が混んでいると延びる。

AI エージェントに頼んだときの実測（金額は 2026 年 12 月の API の料金表で直したもの）:

| 頼んだこと | モデル | 時間 | 料金 |
|---|---|---|---|
| 形は変えずに、毛と家具と壁の色、名前、早起きの予定、しない行動、触れたときのセリフ、日記 2 つ | Claude Haiku 5.5 | 21 分 | 約 0.5 ドル |
| 一回転する動画 1 本から、新しい体（服と小物つき）を 1 つ | Claude Sonnet 5.6 | 47 分 | 4〜5 ドル |
| その子に合わせた、形の違う部屋を 1 つ | Claude Sonnet 5.6 | 51 分 | 4〜5 ドル |
| 見本のくまの子とロフト。体は `figures/bear.py` の形を使い、L 字の部屋・行動・日記と、体に合わせる直しまで 1 人で通し | Claude Sonnet 5.6 | 79 分 | 約 8 ドル |

どれも 1 回ずつの記録なので、目安として見る。定額の契約なら、その利用枠から減る。
形を変えないなら軽いモデルで足りる。体や部屋の形を変えるときは、絵を見て直す回数が仕上がりを決めるので、中くらい以上のモデルにする（軽いモデルでは試していない）。
輪郭・色・服の作りは参考と分かるところまで届くが、布のしわや毛並みまで同じにはならない。似せる度合いは、撮って直す回数でほぼ決まる。

## 進め方

どの段階でも画面が出る状態を保ち、1 つ変えたら撮る。まとめて変えると、崩れたときにどれが原因か分からない。

### 1. ひな形を作る

```sh
npm i && npx playwright install chromium                          # 最初の 1 回だけ。撮影と検査に使う
python3 scripts/start_instance.py duck --name あひる          # 部屋はそのまま、キャラだけ
python3 scripts/start_instance.py duck --name あひる --paint   # 部屋の色と質感だけ自分のもの。形と光は元の部屋を継ぐので Blender は要らない（rooms/duck/pack.json の "materials"）
python3 scripts/start_instance.py duck --name あひる --room   # 部屋の形から自分のもの。部屋の名前を分けるなら --room pond。見本の部屋に住むなら --room loft
python3 scripts/pick_room.py duck --name あひる '[jolly-room room=diorama chair=wood]'   # 部屋の形と家具を選んで、まとめて作る。選べる物は引数なしで出る
python3 scripts/serve.py                                         # http://127.0.0.1:8795/?instance=duck
```

中身は Jolly の体と元の部屋のまま、すぐ動く。開くものの設定は `app/instances/duck.json`、パックは `app/packs/` の `characters` `rooms` `behaviors` `memories`。ここから 1 つずつ差し替える。どのひな形も、あとから足せる。形を変えないなら `figures/duck.py` は使わない（消してよい）。
**元の部屋（`rooms/diorama`）のパックには書き込まない。** ほかの見本の部屋まで変わる。
ひな形ができたら `git commit` しておく。`prune_pack.py` と `behavior_pack.py` はパックを書き換えるので、戻れる点が要る。
既定で開くものを変えるなら `app/index.html` の `<meta name="muse-instance">`。

### 2. 目標を言葉と数にする

参考の絵や動画があれば、先に正面・横・後ろを切り出して 1 枚に並べ、特徴を書き出す。一回転する動画なら、一覧を作って角度を選ぶ:
`ffmpeg -i in.mp4 -vf "fps=5,scale=240:-1,tile=6x5" -frames:v 1 sheet.png` → 番号 ÷ 5 が秒 → `ffmpeg -ss 2.4 -i in.mp4 -frames:v 1 side.png`

- 体: 頭と胴の幅の比、いちばん太い高さ、脚の長さ、耳・しっぽ・指
- 顔: 開口の形（丸い・四角い・V 字）、目の間隔と大きさ、口、頬
- 毛: 色を 3 つ（根元・毛先・陰）、長さ、つや、房のまとまり。部位で違うか
- 服と小物: 縁の位置を体の高さで、素材、いつも着けるか時々か
- 部屋: 床の形と寸法、壁 2 面に何が付くか、家具の一覧と「そこで何をするか」、窓の外

実在の作品・他人のキャラクターを写すときは、配ってよいかを先に確かめる。

### 3. 作る

| 作るもの | 読むもの |
|---|---|
| キャラの形・毛・服・小物 | [references/character.md](references/character.md) |
| 部屋の形・家具・置き場所・歩く道 | [references/room.md](references/room.md) |
| 光の焼き込み、時間帯、空・雲・島・庭・季節 | [references/light-and-sky.md](references/light-and-sky.md) |
| テクスチャと材質 | [references/textures.md](references/textures.md) |
| 行動、セリフ、動き、思い出 | [references/behavior.md](references/behavior.md) |
| エラーが出た、見た目がおかしい | [references/troubleshooting.md](references/troubleshooting.md) |

JSON の全キーの意味は `ARCHITECTURE.md`（部屋は「焼いた光で描く部屋」の節）、制作コマンドの一覧は `assets/studio/README.md`。

パックは `"extends": "../jolly/pack.json"` で差分だけ書く。オブジェクトは重なり、配列は置き換わり、`null` は消す。行動パックの一覧は `キー名+` で足し、`キー名-` で外せる（`references/behavior.md`）。GLB などのファイルは、書かなければ元のパックのものを使う。

### 4. 確かめる

```sh
U=http://127.0.0.1:8795
node scripts/snap.mjs shots $U 'noon|instance=duck&at=12:30' 'face|instance=duck&at=12:30|900x900@2||bare(); go("relax","chill"); closer()' 'back|instance=duck&at=12:30|900x900@2||bare(); go("window","gazeOut"); view(180)'
node scripts/snap.mjs shots $U 'front|instance=duck&at=12:30|900x900@1||bare(); __still(); view(0); solo()' 'side|instance=duck&at=12:30|900x900@1||bare(); __still(); view(90); solo()'   # 体だけ、身ぶりを止めて。参考の絵と並べる
node scripts/snap.mjs shots $U 'spring|instance=duck&date=2027-04-10&at=17:30' 'behind|instance=duck&at=12:30|||bare(); room(200)'   # 別の季節、部屋の裏側
node scripts/check_behavior.mjs duck                     # 行動パックなどの書き間違い。ブラウザなしで 1 秒もかからない
node scripts/check_instance.mjs $U duck                  # 全部の空・時刻と 14 日分の予定。約 30 秒
node tests/studio_ui.mjs $U/index.html duck              # 全部の行動と全部の歩く道で、体が家具を突き抜けないか。1〜2 分
node tests/studio_pack.mjs duck                          # 部屋パック（部屋を変えたとき）
uv run --with numpy --with pillow --with scipy python3 scripts/room_plan.py duck plan.png   # 上から見た図面と、体が通れない道（部屋か体つきを変えたとき）
```

検査は「壊れていないこと」だけを見る。「似ていること」「きれいなこと」は撮った絵を見て決める。少なくとも次を撮る。

- 参考の絵と同じ角度の正面・横・後ろ（`solo()`。絵が柔らかい光なら `solo("#d8d4ce", 1.1)`）。並べて、違いを 3 つ言葉にしてから直す。4 回は繰り返す
- 部屋全体を朝・昼・夕・夜（`at=07:30 12:30 17:30 21:30`）、雨と雪（`weather=rain` `weather=snow`）、四季（`date=2027-04-10` など）。`date` と `weather` を書かなければ、12 月 19 日の晴れになる
- 座る・寝る・食べる・読む・机・窓辺の寄り。手が物に届き、腕が体や服に潜らない
- スマホの縦（`430x932@3`、クエリに `quality=phone`）

検査が見ないもの: 見ているのは胴だけで、**足・しっぽ・くちばしなど後から付けた部品は見ない**（低い角度と後ろから撮る。しっぽは椅子の背を突き抜けやすい）。持っている道具は箱の近似で、薄い板や細い棒は見落とす。壁との突き抜けも見ない。
`check_instance.mjs` の `out of reach: … bookBed 0.91 m` は元の部屋でも出る（ベッドの縁からは枕元の本に届かない）。直さなくてよい。

### 5. 配る前に

- 思い出と写真（`packs/memories/`）は作り話の見本。`start_instance.py` は空の思い出を作るので、自分の写真と文を入れる。スマホの写真には撮った場所が書き込まれていることがあるので、`uv run --with pillow python -c "from PIL import Image; import sys; Image.open(sys.argv[1]).convert('RGB').resize((480, 360)).save(sys.argv[2])" 元.jpg photos/sea.jpg` のように書き出し直す
- 棚の写真とカレンダー（テクスチャ `print`）には、クリーム色の子と桃色の子が描いてある。自分の子の絵にする。壁の絵は `scripts/wall_picture.py` で掛け替える（references/textures.md）
- セリフと PC の画面には釣りやギターの話が入っている。`python3 scripts/behavior_pack.py duck-day lines` で全部出して読む（references/behavior.md）
- `instances/*.json` の `realWeather` に緯度経度を書くと、住んでいる場所が分かる。公開するなら空にする
- 使わないパック（`rooms/diorama` など）は、`extends` の元（`characters/jolly` `behaviors/everyday`）と `app/textures/` を残せば消してよい

## うまくいかないとき

同じ所で 2 回失敗したら、値を変え続けずに [references/troubleshooting.md](references/troubleshooting.md) の症状を探す。
載っていない失敗を直したら、症状・原因・対処を 1 行で足しておく。次の人が同じ所で止まらずに済む。
