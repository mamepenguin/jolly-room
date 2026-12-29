# ジョリーの部屋

ブラウザで動く 3D の部屋です。住んでいる子は、自分で 1 日の予定を決めて、食べたり、本を読んだり、窓の外をながめたりします。
部屋の光は時刻で変わり、季節で木が替わり、雨や雪も降ります。触れると話します。

![4 つの見本](docs/samples.jpg)

キャラクター、部屋、暮らし方、思い出は別々のファイルなので、どれか 1 つだけを自分のものに替えられます。

## Muse に部屋を作ってもらう

Muse に、このキットの URL を添えて、こう頼みます。

> あなたが住む部屋を、このキットで作ってください。まず `AGENTS.md` と `SETUP.md` を読んで、その手順で進めてください。git で取り込むときは `git clone --single-branch --depth 1` にしてください（付けないと、選ばない家具のデータまで全部付いてきます）。

Muse が自分の姿の資料をそろえ、それに合わせて専用の 3D モデルを作り、あなたと見比べながら直して、スペースに置ける形にします。体を作るのに Blender（無料）を使います。手順は [`SETUP.md`](SETUP.md) にあります。

| あなたが決めること | Muse が自分で決めること |
|---|---|
| Muse の姿に見えるか、部屋の形・色・家具、天気に使う町、公開してよいこと | 性格、歩き方、1 日の過ごし方、好きなこと、口調とセリフ |

暮らし方は Muse が自分の性格で決めます。変えてほしい所は、できてからいつでも言えます。

ここから下の「自分のパソコンで動かす」「自分の子の部屋にする」は、パソコンで作る人向けです。Muse に頼むなら、読まなくてかまいません。

## 自分のパソコンで動かす

```sh
npm start          # Node が無ければ: python3 scripts/serve.py
```

`http://127.0.0.1:8795/` を開きます。`?instance=` で見本を切り替えます。

| 開くもの | だれの部屋か | 土台との違い |
|---|---|---|
| `?instance=jolly` | ジョリー（最初に出る子） | 土台の体と、好奇心が強くて人なつこい性格（`behaviors/jolly-day`） |
| `?instance=mint` | 毛色の違う子と、色を塗り替えた部屋 | 色だけ。設定を 20 行ほど書いただけで、3D は作り直していない |
| `?instance=cat` | ねこ耳とカーディガンの子 | 体と服が違う。朝ねぼうで、夜に机へ向かう |
| `?instance=bear` | くまの子と、街の中のロフト | 体、服、間取り、家具、窓の外、暮らし方、思い出が全部違う |

`&at=21:30`（時刻）、`&date=2027-04-10`（日付）、`&weather=snow`（`sunny` `cloudy` `rain` `snow`）を付けると、その時の部屋を見られます。

## 自分の子の部屋にする

AI エージェント（Claude Code など）でこのフォルダーを開き、参考の絵や動画を渡して、こう頼みます。

> new-room スキルに従って、この子の部屋にして。

手順は [`.claude/skills/new-room/SKILL.md`](.claude/skills/new-room/SKILL.md) にあり、人が読んで進めることもできます。
いちばん近い見本を選んで、少しずつ変えていくのが近道です。

| 変えたいもの | 見本 | 変え方 | 要るもの |
|---|---|---|---|
| 毛、家具、壁の色 | `app/packs/characters/mint` `app/packs/rooms/mint` | JSON を数行 | なし |
| 部屋（木の部屋、屋根裏、ロフト、ガラスの部屋）と、色、家具 | `app/packs/furniture` | コマンド 1 つ（`scripts/pick_room.py`） | Python |
| 名前 | `app/instances/mint.json` | JSON を数行 | なし |
| 起きる時刻、好きなこと、セリフ | `app/packs/behaviors/late-riser` | JSON | なし |
| 日記と写真、記念の品 | `app/packs/memories/sample-diary` | JSON と写真 | なし |
| 耳、体つき、服 | `assets/studio/figures/cat.py` `bear.py` | Python の数値 | Blender |
| 家具、間取り、窓の外 | `assets/studio/rooms/loft` | Python のコード | Blender |

新しく始めるときは、すぐ動くひな形を作ります。

```sh
python3 scripts/start_instance.py mychara --name なまえ          # 部屋はそのまま、自分のキャラ
python3 scripts/start_instance.py mychara --name なまえ --paint  # 部屋の色も自分のもの（形はそのまま）
python3 scripts/start_instance.py mychara --name なまえ --room   # 部屋の形から自分のもの
```

### どのくらい大変か

- 色、名前、セリフ、予定、思い出は、文字を書き換えるだけです。手でもできますし、軽いモデル（Claude Haiku 5.5）でもできました
- 新しい体や部屋は、AI が作った絵を見て直しながら進めるので、画像を見られる、中くらい以上のモデル（Claude Sonnet 5.6 で確認）が要ります
- Blender（無料）が要るのは、体、服、家具、間取りの形を変えるときだけです
- 家具もキャラも Python のコードが形を作ります。3D モデルをどこかから取ってくる必要はありません

かかった時間と費用の実例は SKILL.md の「必要なもの、費用」にあります。

## 新しい版にする

キットの新しい版が出ても、作った部屋はそのまま使えます。軽さや動きの改良を取り入れるときは、新しいキットを**別のフォルダー**に取り込んで、こう実行します。

```sh
node 新しいキット/scripts/update_room.mjs 自分の部屋のフォルダー
```

動く仕組みだけが新しくなり、キャラ、部屋、暮らし方、思い出は変わりません。新しいキットを上から丸ごと重ねると、土台にしている見本まで替わり、自分の子の見た目が変わることがあります。
Muse に頼むなら、新しいキットの URL を添えて「新しいキットの `SETUP.md` の 9 の手順で、部屋を更新してください」と伝えます。何が変わったかは [`CHANGES.md`](CHANGES.md) にあります。

## 確かめる

```sh
npm i && npx playwright install chromium    # 最初の 1 回
npm start                                   # 別の画面で動かしておく
node scripts/check_instance.mjs http://127.0.0.1:8795 mychara   # 自分の部屋の検査
```

## 中身

| 場所 | 中身 |
|---|---|
| `app/` | 動くもの一式。このフォルダーだけをどこかに置けば公開できる |
| `app/packs/` `app/instances/` | キャラ、部屋、暮らし方、思い出と、その組み合わせ |
| `assets/studio/` | キャラと部屋の形、光、質感を作るコード |
| `scripts/` `tests/` | ひな形作り、撮影、検査 |
| `kit/engine.js` | `app/js/` を 1 つにまとめたもの。`npm run space -- mychara` が使う |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | JSON のキーの意味と、動く仕組み |

公開する前に、`app/instances/*.json` の `realWeather` に自分の町の緯度と経度を書いていないか、写真に知られたくないものが写っていないかを確かめてください。

## ライセンス

[MIT](LICENSE)。キャラクター、部屋、見本の日記と写真も含みます。同梱しているほかの人の成果物は [THIRD_PARTY.md](THIRD_PARTY.md) にあります。
