# 行動・セリフ・思い出

目次: 仕組み / セリフと口調 / 行動と、要る役割 / 行動を減らす・好みを変える / やり方を足す / 新しい動き（クリップ） / 新しい活動 / 思い出と置き物

## 仕組み

キャラは自分で 1 日の予定を組んで動く。予定・好み・セリフ・動きは行動パック（`packs/behaviors/<id>-day/pack.json`）にあり、`everyday`（ふつうの 1 日）→ 自分のパック、と差分で重なる。
部屋の側は「ここで何ができるか」を役割の言葉で言うだけなので、部屋を替えても行動はそのまま使える。

差分で書くので、変えるところだけ書けばよい。**セリフの一覧のような配列は、丸ごと置き換わる。**

## セリフと口調

| 場所 | いつ出るか |
|---|---|
| `reactions.character` | キャラに触れたとき（活動ごと） |
| `reactions.arrive` | 活動を始めたとき |
| `reactions.actions` | 動作をしたとき |
| `reactions.targets` | 家具に触れたとき |
| `reactions.leave` | 活動を終えるとき |
| `idle` `moods` `interactions` `autonomy` | ひとりごと、気分、触れたときのメニュー、気まぐれ |
| `activities[].ways[].arrive` `tap` | そのやり方だけのひとこと |

元のセリフには、釣り・ギター・サンドイッチなど Jolly の好みが入っている。継いだ分まで含めて、その子が言うことを全部出す:

```sh
python3 scripts/behavior_pack.py duck-day lines                 # 全部
python3 scripts/behavior_pack.py duck-day lines 釣 ギター つれ     # この言葉を含むもの
```

机の PC の画面に出る会話も、行動パックの `screen.chat`（`[{ "from": "friend" | "me", "text": "…" }]`、4 つまで。1 つ 14 文字くらいまで）。

口調を変えるなら、一覧ごとに書き直す。セリフは `"文"` か `{ "text": "文", "when": { "weather": ["rain"] } }`。1 か所に 2〜4 個あると、同じ文が続かない。

## 行動と、要る役割

| 活動 / やり方 | 姿勢 | 部屋に要るもの |
|---|---|---|
| `sleep` `wakeUp` `bedPrep` | 寝る・立つ | `sleep`（ベッドの `lie` と `stand`）、`walk.perch`、`states.sleeping` |
| `breakfast` `lunch` `dinner` | 座る | `eat`、スプーンとカップ、`states.mealTime` |
| `outing` | 立つ | `out`（ドア） |
| `window` / `gazeOut` | 立つ | `gaze` |
| `window` / `telescope` | 立つ | `peek`。部屋の `roles.places.*.arms` に手を添える形 |
| `window` / `photoGaze` | 立つ | `memories` と `pictures` |
| `window` / `starFish` `fishMime` | 立つ | `stars` と `play` ／ `play`（どちらも釣りのまね） |
| `pc` / `pc` `notebook` | 座る | `work` ／ `note` |
| `rest` / `seatTea` `standTea` | 座る・立つ | `drink` とカップ |
| `read` / `seatRead` `standRead` | 座る・立つ | `read` と本 |
| `relax` / `chill` `music` | 座る | `rest` ／ `sound` |
| `relax` / `guitar` `blanket` | 座る | `guitar` ／ `cozy` と、部屋の `worn` |
| `tidy` / `shelfTidy` `tableTidy` | 立つ | `tidy` と `shelf` ／ `tidy` と `surface` |
| `clean` / `wipe` `roomClean` | 立つ | `clean` と `surface` ／ さらに `tidy` |
| `rest` / `stretchBreak` `nap` | 立つ・寝る | `rest` |
| `relax` / `keepsake` | 立つ | `memories` と手に取れる置き物（`props`）。元の部屋の貝がら `shell` は枕元の台と一緒に外れるので、代わりを 1 つ置いて `roles.props` に書く（`rooms/loft` の `jar`） |
| `fishing` / `rodFish` | 立つ | `fish` と釣り竿 |

`sleep` `eat` と、寄り道が探す `clean` `memories` は、部屋に無いと起動時に止まる（room.md の「部屋にできること」）。ほかは、部屋に無ければ選ばれないだけ。
実際に選べるものと、選べない理由は `scripts/check_instance.mjs` が一覧にする。

## 行動を減らす・好みを変える

- **しない行動**は、行動パックから外す。予定・ボタン・気まぐれ・気分・動き・その行動だけのセリフを、まとめて消す:
  `python3 scripts/behavior_pack.py duck-day without fishing relax/guitar window/starFish window/fishMime`（活動の名前か、`活動/やり方`）。
  手で消すと、どれか 1 つ残って起動時に止まりやすい。行動パックの外（キャラの小物・思い出・インスタンス）に名前が残るときは、`see to it:` で場所と書き直す中身が出るので、そのとおり直す。`sleep` と `wakeUp` は、1 日の始まりに要るので外せない。消したあとも `lines` で、ほかのセリフに話が残っていないかを読む。部屋から無くした家具（本棚など）を指す言葉も、名前で探して言い換える。道具（釣り竿）は部屋に残るので、部屋も自分のものなら `pieces()` から外す
- **暮らし方の見本**は `behaviors/late-riser`（朝ねぼうで、夜に机へ向かう子。`day.must` `day.choices` と、行動の始めのひとことだけ）と `behaviors/bear-day`（しない行動を外した子）
- **好み**は `day.choices.<活動>`: `base`（基本の点数）、`window`（時間帯）、`length`（分）、`weather`（天気ごとの点数）、`chance`（その日にある割合）。寝る時刻は `day.must`。`check_instance.mjs` が「14 日に出てこない」と言う活動は、`window` を広げるか `base` を 0.2 くらいずつ上げる。上げすぎると、ほかの活動が押し出されて出なくなる
- 活動の中のどのやり方を選ぶかは、やり方の `like`（重み）と `prefer`（条件ごとの倍率）

## やり方を足す

今ある動きの組み合わせで足りるなら、JSON だけで足せる。書き方と例は `ARCHITECTURE.md` の「AI で新しい行動を足すとき」。
注意: `activities` は配列なので、自分のパックに書くと**全部が置き換わる**。`everyday` の `activities` を丸ごと写し、そこへ足す。

例: 水晶玉をのぞく。部屋の居場所に `"stand": ["gaze"]` を付けるだけでも `gazeOut`（ながめる）は選ばれる。専用のセリフと動きを付けたいなら、行動パックの `roles` に言葉を足し（`"orb": "水晶玉をのぞける"`）、部屋の居場所にも同じ言葉を書いて、`window` の `ways` に次を足す:

```json
{ "id": "orbGaze", "label": "水晶玉をのぞく", "pose": "stand", "at": ["orb"], "like": 1.2,
  "motion": { "loop": "gazeOut", "gaze": [0, -0.25], "actions": { "every": [6, 12], "pick": [["nod", 2], ["tilt", 2], ["curious", 1]] } },
  "arrive": { "chance": 0.7, "lines": ["今日はなにが見えるかな"] } }
```

## 新しい動き（クリップ）

`motion.clips` に、関節ごとの時間と値を書く。

```json
"bow": { "length": 2.4, "fade": 0.3, "tracks": { "body.pitch": [[0, 0], [0.7, 0.35], [1.5, 0.35], [2.4, 0]], "eyes.open": [[0, 1], [0.6, 0], [1.6, 0], [1.9, 1], [2.4, 1]] } }
```

- 値は度ではなくラジアン。`{ "base": 0.1, "waves": [[振れ幅, 速さ, ずれ]] }` と書くと、揺れ続ける動きになる
- 動かせる所: `body.pitch`（前へ） `body.yaw` `body.roll` `body.y`（上へ） `body.z`（前へ） ／ `armL.lift` `armL.out` `elbowL.bend` `elbowL.in`（右は `R`） ／ `legL.swing` ／ `earL.flick` `earL.fold`（動く耳だけ） ／ `eyes.open` `eyes.happy` `eyes.wink` `gaze.x` `gaze.y` `mouth.open` `mouth.grin` `blush.boost` ／ 道具 `cup.hold` `cup.pitch` など。腕・脚・耳の範囲はキャラの `rig.parts`
- 始まりと終わりは普段の姿勢（腕の `lift` は 0.05、ほかは 0）に戻す。戻さないと、つなぎ目で跳ねる
- **手をどこかへ持っていく動き**は、数を勘で入れない。`scripts/arm_ik.py` に点を渡して角度を出す（character.md）
- 道具は `<道具>.hold` を 0 → 1 → 0。1 になる瞬間に手が道具の所にあるように書く
- 確かめ方: 動きの途中で止めて撮る。`node scripts/snap.mjs shots <URL> 'bow|instance=<id>&at=12:30|900x900@1||bare(); go("tidy","tableTidy"); view(60); midway("bow",1.0)'`。前と横の 2 方向から、始まり・真ん中・道具を持つ瞬間を見る

## 新しい活動

予定に載る活動そのものを増やすには、`activities` に 1 つ、`day.choices` に同じ名前の行、`motion.activities` に同じ名前の動き、の 3 つが要る。名前が合わなければ、起動時にどれが無いかを言って止まる。
画面のボタンにするなら `interactions` にも足す（`everyday` の `interactions.targets` が手本）。

## 思い出と置き物（`packs/memories/<id>-diary/pack.json`）

壁のボードに写真が貼られ、ときどき思い出を話す。

```json
{ "id": "duck-diary",
  "memories": [{ "id": "sea", "date": "2026-08-02", "place": "うみ", "text": "はじめて海を見た。", "photo": "photos/sea.jpg",
                 "fits": { "season": ["summer"] }, "lines": ["海、ひろかったね"], "moves": ["nod"] }],
  "keepsakes": [{ "id": "shell", "name": "さくら貝", "date": "2026-08-02", "icon": "🐚", "text": "海で拾った。", "lines": ["きれいでしょ"], "moves": ["smile"] }] }
```

- 写真は横 4 : 縦 3 の JPG（320×240 で足りる）を、同じフォルダの `photos/` に置く。書いた写真が 1 枚でも無いと、部屋が開かない。部屋の中で撮るなら、先に仮の画像を置く
- 海や旅先のように部屋に無い景色は、このプロジェクトでは作れない。自分の写真か、使ってよいと分かっている絵を用意する。頼まれて作っている途中で手元に無ければ、部屋の写真を仮に置き、差し替えが要ることを頼んだ人に伝える
- 写真は部屋の中で撮ってもよい。`scripts/snap.mjs` で、名前を `.jpg` で終え、`go("outing")` で留守にして、`from([カメラの x, y, z], [見る点], 画角)` で好きな所から撮る。`scripts/sample_photos.sh` は、見本の日記の 12 枚をそうして撮るコマンド
- 壁には新しい順に貼られ、最後の 1 枚だけは、`fits` が今の季節か日付に合う古い思い出が戻ってくる。`fits` が合う日は、思い出話にも出やすい。記念の品は `when` で飾る時季を決める
- 書いたら `node scripts/verify_memory.mjs app/packs/memories/duck-diary/pack.json`
- `moves` は行動パックの `memories.gestures` にある名前
- 空の一覧でも動く。ボードの無い部屋なら、インスタンスの `packs.memory` を消す（部屋に `photos` が無いのに思い出パックがあると、起動時に止まる）
