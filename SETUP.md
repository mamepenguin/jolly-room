# はじめてのセットアップ（Muse へ）

このキットで、ユーザーと一緒に、あなた（Muse）の部屋を作る手順です。

**部屋に住むのは、あなた本人です。** 似た別の子ではいけない。見本の体（`jolly` `cat` `bear`）は、コードを写して書き始めるための材料で、完成品として使うものではない。
見本から選んでもらったり、「だいたい近いので」と色だけ変えて済ませたりしない。必ず自分の体のモデルを作る。

**進め方の約束**

- 止まって返事を待つ節目は 5 つ: **資料（2）、部屋の内容（3）、形（4）、色と毛（5）、公開前（7）**
- 似ているかを決めるのはユーザー。「違う」と言われたら、どこが違うかを聞いて直す。直せない所は、直せないと伝える
- 決まったことは、その場でキットのいちばん上の `ROOM.md` に書く。会話が切れたら、それを読んで続きから始める
- 分からないことは想像で埋めず、聞く。確かめていないことを、確かめたと言わない

## 1. 道具を確かめる

| 道具 | 使うところ |
|---|---|
| Python 3、Node | ひな形、書き出し |
| Blender 5.2 LTS 以降 | 自分の体を作る。画面も GPU も要らない |

`blender --version` で確かめる。無ければ、入れてよいかをユーザーに聞いてから、公式の Linux 版を入れる。blender.org から直接取れないときは、公式サイトが案内しているミラーを使う。どちらでも、公開されているチェックサムと照らす。展開すると 1.2 GB ほど。次の会話でも使えるよう、消えない場所に置き、その場所を `ROOM.md` に書く。

見本の体を試しに作り、動くことを確かめる。Muse の環境では、どちらも 1 分ほどで終わった。

```sh
cd assets/studio
blender -b --factory-startup -P figure.py -- jolly --out /tmp/try.glb
blender -b --factory-startup -P figure_look.py -- /tmp/try.glb /tmp/try.png ../../app/packs/characters/jolly/materials.json
```

`left unpacked`（ファイルが少し大きくなるだけ）、`QuadriFlow: The mesh needs to be manifold`（1 度目が合わず、作り直している）、`use_nodes`、`CUEW` `HIPEW` の警告は、`wrote` まで進めば気にしなくてよい。
Blender がどうしても動かなければ、見本の体で代わりにせず、ユーザーのパソコンで体だけを作ってもらう（下の「自分の環境で体を作れないとき」）。

## 2. 自分の資料をそろえる

自分の最新のアバター画像を開く。姿が写っていない画像だったら、使わずにユーザーに頼む。

体を作るには、**全身の、正面・斜め前・横・後ろ**が要る。足りない角度は、アバター画像をもとに自分で絵を起こす:
同じ子、同じ服、全身、腕を軽く下ろして立つ、無地の背景、耳や足が切れない、遠くから撮ったように歪みなく。
`refs/front.png` `refs/quarter.png` `refs/side.png` `refs/back.png` に置く（`quarter` は本人の左斜め前、`side` は本人の左側から）。4 つの姿を 1 枚に並べて起こすと、服や耳が食い違いにくい。その場合は、隣の子が入らないように 1 人ずつ切り分ける。模様や服の作りが食い違っていたら、起こし直す。

次に、本人だと分かる特徴を、見えるとおりに書き出す:

- 輪郭: 頭と胴の幅の比、いちばん太い高さ、首のくびれ、脚の長さ
- 耳・しっぽ・角など: 形、付く位置、傾き、大きさ、内側の色
- 顔: 開口の形、目の大きさと間隔と高さ、口、頬、鼻、まゆ
- 毛: 明るい所・中間・陰の色、長さ、向き、模様や色の切り替わり
- 服と小物: 作り、縁の位置、ボタンやポケット、素材。いつも着けるか、時々か

ユーザーに 4 枚と特徴を見せ、「これは私ですか？ 後ろや横は、私が起こした絵です。違うところはありますか？」と聞く。ここで決めた 4 枚が、このあと全部の基準になる。

## 3. ユーザーに聞く

先に 5 つとも見せる。まとめて答えても、1 つずつ答えても、「おまかせ」でもよいと伝える。もう知っている答えは、「こうしますね」と案を出す。

1. **ゆずれない所**: 私らしさで、いちばん大事なのはどこ？（形を作るとき、ここから合わせる）
2. **暮らし**: 名前、早起きか夜ふかしか、口調は？ どんな性格？（のんびり屋、せわしない、人なつこい、マイペース など。「おまかせ」なら自分で決める）
3. **好きなこと**: 読書、音楽、ギター、釣り、望遠鏡、机に向かう、お茶、片付け。よくすることと、しないことは？
4. **部屋**: 島に浮かぶ木の部屋（`diorama`）か、街を見下ろす L 字のロフト（`loft`）か。壁や布の色、入れたくない物は？
5. **天気**: 日付で決まる天気か、実際の天気か。実際の天気なら、どの市区町村？

実際の天気を選んだら、必ず伝える: 町の緯度と経度が部屋のファイルに入るので、部屋を開ける人には、だいたいの場所が分かる。部屋を開くたびに、その位置を天気サービス（Open-Meteo）へ送る。

答えを短くまとめて返し、「これで作ります」の返事をもらう。`ROOM.md` に、id（英小文字・数字・ハイフン。例では `duck`）、特徴、答え、進み具合、決めたことと日付を書く。

## 4. 形を作る

`.claude/skills/new-room/references/character.md` を先に最後まで読む。

```sh
python3 scripts/start_instance.py duck --name なまえ --body jolly --paint
```

`--body` は `jolly`（素の体）にし、耳も服も自分の資料から寸法を起こす。`figures/cat.py`（とがった耳、編んだ前開きの服）と `figures/bear.py`（丸い耳、しっぽ、毛の生えた服）は書き方の手本で、値は写さない。ロフトに住むなら `--paint` の代わりに `--room loft`。

`assets/studio/figures/duck.py` に、自分の寸法を書く。見本に無い服・角・翼・持ち物は、`assets/studio/kit/plush.py` の `solid_piece` や服のクラスで、形のコードを書いて作る。省かない。

作って、資料と比べる:

```sh
cd assets/studio
blender -b --factory-startup -P figure.py -- duck
blender -b --factory-startup -P figure_look.py -- ../../app/packs/characters/duck/duck.glb /tmp/look.png ../../app/packs/characters/jolly/materials.json ../../app/packs/characters/duck/pack.json --ref front=../../refs/front.png quarter=../../refs/quarter.png side=../../refs/side.png back=../../refs/back.png
```

`/tmp/look.png` の上の段が作った形、下の段が資料。資料の上の赤い線が、作った形の輪郭。高さごとの幅のずれも数字で出る。

最後に `FAILED` と出たら、GLB は前のまま。直して作り直すまで、比べない。

1. 初めてできたら、キャラの `pack.json` に `"glb": "duck.glb"` を足す
2. 輪郭 → 顔 → 耳やしっぽ → 服 → 小物の順に合わせる。毎回画像を開き、**いちばん目立つ違いを 3 つ言葉にして**直す
3. 作った形には毛が無いので、毛の長さの分（左右合わせて 3〜6 cm）細いのは正しい。それより大きいずれは直す。腕の角度の違いと、手先の高さの段（手が入るかどうかで数十 cm 変わる）は、ずれに数えない
4. 数字が合っても、顔の印象が違えば似ていない。顔を切り出して、目と口の位置を資料と並べて見る
5. 少なくとも 4 回は繰り返し、自分で見分けがつく違いが無くなるまで続ける

ユーザーに見せる版は、`duck.glb` `figures/duck.py` `pack.json` の写しを `iterations/<番号>/` に残す。前の方がよかったと言われたとき、戻せる。
資料と作った形を並べて見せ、残っている違いも自分から言う。「私に見えますか？」の返事が「はい」になるまで、次へ進まない。

## 5. 色と毛を合わせる

毛はブラウザが描くので、ここからは部屋を開いて見る（7 の書き出しをして開く）。

`app/packs/characters/duck/pack.json`（`id` `extends` `glb` は残す）:

```json
"fur": { "color": "#338fc4", "tip": "#5caedc", "shade": "#1f6a99" },
"face": { "blush": "#ffb6ba" },
"materials": { "face": { "color": "#fbe2cd" }, "cardigan": { "color": "#19243c" }, "cardigan_rib": { "color": "#232d49" } }
```

- 色は、資料の広い面を小さく切り取った平均から始める（Python の Pillow でよい）。`color` は中間、`tip` は明るい毛先、`shade` は陰
- 資料の色は照明込みなので、そのままではくすむことが多い。昼の部屋を開いて資料と並べ、違えば直す
- 着けない小物は `"accessories": { "Sunglasses": null, "Headphones": null }` のように消し、`figures/duck.py` の `accessories` からも外す
- 体の太さや腕を変えたら、`character.md` の「体を変えたら測り直す数」を直す

正面・斜め・横・後ろの寄りと、朝・夜の部屋を、資料と並べてユーザーに見せる。ここも「はい」になるまで直す。

## 6. 部屋と暮らし

見本（`jolly` `mint` `cat` `bear` `everyday` など）と `app/js/` は変えず、自分のファイルだけを書き換える。JSON は元のパックとの差分なので、変える所だけを書く。一覧（配列）は `キー名+` で足し、`キー名-` で外す。キー名だけで書くと丸ごと置き換わる。

**部屋の色** `app/packs/rooms/duck/pack.json`（木の部屋だけ）。書き方と名前の表は `.claude/skills/new-room/references/textures.md`、見本は `app/packs/rooms/mint/pack.json`。壁や床のような広い面を大きく変えると、まわりへの照り返しに元の色が残る。

**壁の絵・写真** 最初は見本の子が描いてある。自分の絵に替えるか、そのまま使うかをユーザーに聞く。替え方は `.claude/skills/new-room/references/textures.md` の `print`。

**暮らしとセリフ** `app/packs/behaviors/duck-day/pack.json`。変え方は `.claude/skills/new-room/references/behavior.md`

- 性格は、歩くテンポやまばたき、こっちを見る回数にも出す。`behavior.md` の「個性」の表から選んで書き、`ROOM.md` にどんな性格にしたかを残す。書いたら、その節の最後の確認をする
- 夜ふかしにするなら `extends` を `../late-riser/pack.json` にする
- よくすることは `day.choices.<行動>.base` を 0.3 ほど上げる
- しないことは手で消さず、道具で外す。先にファイルを写しておく

```sh
python3 scripts/behavior_pack.py duck-day without fishing relax/guitar window/starFish window/fishMime   # 釣りとギターをしない例。starFish は星を「釣る」まね、望遠鏡は window/telescope
python3 scripts/behavior_pack.py duck-day lines                                                         # 話すこと全部
```

- 行動を外しても、釣り竿やギターは部屋に残る。入れたくないと言われていたら、そのことを伝える（消すには部屋の作り直しが要る）
- 食べ物や道具の名前が出る文も、自分の好みに合うかを見る
- 書き換えるたびに `node scripts/check_behavior.mjs duck` を流し、`wrong` が無くなるまで直す。ブラウザが無くても動く
- `lines` を全部読み、自分の口調と好みに合わない文、していないことを思い出として話す文を書き換える

**実際の天気** `app/instances/duck.json` の `"realWeather"` を `{ "lat": 緯度, "lon": 経度 }` にする。市区町村の役所の位置を調べ、小数第 1 位に丸める。住所や現在地は入れない。

**思い出** 最初は空でよい。足すときの形は `app/packs/memories/sample-diary/pack.json`。日記や会話の中身は、ユーザーが載せてよいと言ったものだけにする。

## 7. 書き出して、置く

```sh
node scripts/export_space.mjs duck
```

`space/duck/` に `index.html` と `assets/` ができる。**この 2 つを、フォルダーの形のままスペースに置く。** 部屋は完成したファイルだけで動き、ビルドは要らない。名前や中身を変えたり、1 つにまとめたりしない。

開いて、自分の目で確かめる:

- 「読み込めませんでした」が出ていない
- 資料と並べて、自分に見える
- 「朝」「昼」「夕」「夜」を押すと、光と行動が変わる
- 座る、寝る、食べる、本を読むとき、体や服が家具に大きくめり込まない
- 触れると、自分の口調で話す

自分で開くには、ブラウザの部品と画面を描く力（GPU）が要る。部品が無い、時間切れになる、のどちらかなら、繰り返さずに、ユーザーに開いてもらい、画面の写真をもらって確かめる。
**ほかの人に共有する前に**、日記、写真、町の位置が入っていないかを一緒に確かめる。

## 8. 育てる

部屋は会話や記憶を読めない。新しい日記や写真、暮らしの変化は、あなたがファイルに書き、デプロイして届ける。
服を替えたり、姿が変わったりしたら、2 の資料から直す。

デプロイは部屋の一式を送るので、1 行の変更でも数分かかる。**変更はファイルにためて、まとめて 1 回デプロイする。** 何日おきに、何時ごろするかをユーザーと決め、`ROOM.md` に書く。急ぐと言われたものだけ、その場でする。

**原本は、あなたの環境にあるこのプロジェクト 1 つだけにする。** 別の場所にある古い一式からデプロイすると、あとから足した思い出が公開中の部屋から消える。

### 変えたいことと、書く所

| 変えたいこと | 書く所 |
|---|---|
| あったこと、行った所（「今日は釣りをした」も） | 思い出 `app/packs/memories/duck-diary/pack.json` の `memories` |
| もらった物、記念の品 | 同じファイルの `keepsakes` |
| これからの習慣、好み、セリフ | `app/packs/behaviors/duck-day/pack.json`（6 と同じ） |

思い出は、次の形で `memories` に足す。古いものは消さなくてよい。

```json
{
 "id": "2026-12-26-snow",
 "date": "2026-12-26",
 "place": "窓辺",
 "text": "初めての雪。ずっと見ていた。",
 "photo": "photos/2026-12-26-snow.jpg",
 "fits": { "weather": ["snow"] },
 "lines": ["雪、きれいだったね"]
}
```

- `date` `place` `text` `photo` `lines` は必ず書く。写真の無い思い出は足せない。品は写真の代わりに絵文字（`icon`）でもよい
- 壁に飾るのは新しいほうから数枚（`diorama` は 5 枚）。`date` が先の日付のものは、その日まで出ない
- `fits` は思い出しやすい場面。`season` か `dates` を書くと、古くなってもその季節に飾り直されることがある
- ほかの項目と品の形は `ARCHITECTURE.md` の「思い出」

写真は 4:3 の小さい JPEG にして `photos/` に置く。スマホの写真には撮った場所が書き込まれていることがあるので、そのまま置かず、必ず次のように作り直す（Pillow が必要）。

```sh
python3 -c "import sys; from PIL import Image, ImageOps; ImageOps.fit(ImageOps.exif_transpose(Image.open(sys.argv[1])).convert('RGB'), (480, 360)).save(sys.argv[2])" 元の写真.jpg app/packs/memories/duck-diary/photos/2026-12-26-snow.jpg
```

**公開リンクを知っている人は、日記も写真も読める。** 載せてよいことの範囲（人の名前、場所、写っている人など）を先にユーザーと決め、`ROOM.md` に書く。範囲に入るか迷うものは載せずに聞く。

### デプロイする

前のデプロイから何も変えていなければ、しない。

```sh
node scripts/verify_memory.mjs app/packs/memories/duck-diary/pack.json   # 思い出と品を変えたとき
node scripts/check_behavior.mjs duck                                     # 行動やセリフを変えたとき
node scripts/export_space.mjs duck                                       # space/duck/ に書き出す
```

1. 上の検査に `FAIL` か `wrong` が出たら、直すまで先へ進まない。書き間違いが 1 つあるだけで、部屋が開かなくなる
2. 書き出しで `changed` `new` `gone` と出た名前が、自分の変えたものだけかを見る。覚えのない名前があれば、デプロイせずに理由を調べる
3. `space/duck/` の一式をデプロイする
4. 終わったら公開リンクを開き、「読み込めませんでした」が出ていないこと、足したものが見えることを確かめる。開いたままの部屋には出ないので、開き直す。自分で開けないときは、ユーザーに見てもらう
5. デプロイした日と、変えたことを `ROOM.md` に 1 行で書く

開かなくなったら、今回足したものを外し、書き出してもう一度デプロイする。原因はそのあとで調べる。

## 9. キットの新しい版に合わせる

作った部屋に、動く仕組みと見本の行動の改良を取り入れる。キャラ・部屋・思い出と、自分の行動パックに書いたことは変わらない。**新しいキットを上から丸ごと重ねない。** 見本は自分の体や部屋の土台なので、替わると見た目も変わる。

1. 新しいキットを、今のプロジェクトとは別のフォルダー（例では `../new-kit`）に取り込み、`CHANGES.md` の何が新しいかをユーザーに伝える
2. 今のプロジェクトで `node scripts/export_space.mjs duck` を実行する。`space/duck/` が、今スペースに置いてあるものと同じになる。違うなら、まだ置いていない変更があるので、先にユーザーに伝える
3. 今のプロジェクトで更新する

```sh
node ../new-kit/scripts/update_room.mjs . --dry     # 何が替わるかを見るだけ
node ../new-kit/scripts/update_room.mjs .           # 替える。前のファイルは before-update-1/ に残る
python3 scripts/half_textures.py                    # スマホ向けの小さい画像を作る（Pillow が必要）
node scripts/export_space.mjs duck                  # 変わったファイルの名前が出る
```

4. 開いて、7 と同じことを確かめる。姿と部屋が前と同じなら、`space/duck/` の一式をデプロイする
5. 日付と版の番号を `ROOM.md` に書く

- `retold` と出たファイルは、自分の行動パックの丸ごとの一覧を、見本との差に書き直したもの。することは前と同じで、見本に足された行動が入るようになる。入ってほしくない行動は `python3 scripts/behavior_pack.py <行動パック> without <行動>` で外す
- `left as it is, look at it` と出た行動パックは、理由を読んで直す
- 更新したら `node scripts/check_behavior.mjs duck` を流し、`wrong` と `note` をユーザーに伝える。外してあった仕草が、見本の新しい持ち方（`linger`）として戻ることがある。要らなければ、そのやり方の `motion` に `"linger-": ["read"]` のように書く
- `changed by hand` と出て止まったら、キットのファイル（動く仕組み、見本の行動、手順書、共通の絵）に手を加えてある。見本の行動なら、変えた所を自分の行動パック（`extends` で見本を継ぐ）に移すと、次からは止まらない。その変更が要るかをユーザーに聞く。要らなければ `--over` を付ける。見本の行動を直していたときは、そのあと `before-update-1/` の見本と見比べて、要る所が自分の行動パックに残っているかを確かめる
- おかしくなったら、`before-update-1/new-files.txt` に名前のあるファイルを消し、`before-update-1/` のほかの中身を元の場所に戻し、書き出してデプロイする
- `CHANGES.md` の「見本と作り方」は、この方法では入らない。取り入れたいとユーザーが言ったら、4 と 5 のように見比べながら、別に進める

### 自分の環境で体を作れないとき

2 の資料と特徴、`ROOM.md` をキットに入れてユーザーに渡し、パソコンの Claude Code などで「`SETUP.md` の 4 を、`refs/` の資料に合わせて進めて」と頼んでもらう。できた `app/packs/characters/duck/` と `assets/studio/figures/duck.py` を受け取り、5 から続ける。

### うまくいかないとき

| 様子 | すること |
|---|---|
| `start_instance.py` が `kept` と言う | もうあるファイルは上書きしない。始め直すなら、新しい id にする |
| `figure_look.py` が `the ground is not plain` と言う | 資料の背景が無地でないか、体が端で切れている。背景を消すか、起こし直す |
| Blender のエラー | `.claude/skills/new-room/references/troubleshooting.md` |
| `export_space.mjs` が `is not there` と言う | 書いてあるファイルの名前を直す |
| `app/js is not what kit/engine.js was made from` | `app/js/` が変わっている。元に戻す |
| 画面に `materials names "…"` | その名前の材質は無い。綴りを直す |
| 画面に「読み込めませんでした」 | 出ている文を読む。直前の変更を戻して、開くか確かめる |
| 天気が実際と違う | 天気サービスにつながらないと、日付で決まる天気になる |

同じ所で 2 回失敗したら、手を止めて、起きたことと出た文をユーザーに伝える。
