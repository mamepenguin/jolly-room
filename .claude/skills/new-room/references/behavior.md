# 行動・セリフ・思い出

目次: 仕組み / 個性 / セリフと口調 / 行動と、要る役割 / 行動を減らす・好みを変える / やり方を足す / 新しい動き（クリップ） / 新しい活動 / 思い出と置き物

## 仕組み

キャラは自分で 1 日の予定を組んで動く。予定・好み・セリフ・動きは行動パック（`packs/behaviors/<id>-day/pack.json`）にあり、`everyday`（ふつうの 1 日）→ 自分のパック、と差分で重なる。
部屋の側は「ここで何ができるか」を役割の言葉で言うだけなので、部屋を替えても行動はそのまま使える。

差分で書くので、変えるところだけ書けばよい。一覧（配列）は、キー名の後ろに `+` か `-` を付けて、足す・変える・外すだけを書く。

```json
"motion": { "random": { "pick+": [["curious", 3]], "pick-": ["yawn"] } },
"activities+": [{ "id": "read", "label": "絵本を読む" }],
"reactions": { "character+": [{ "id": "read", "lines+": ["この絵、すき"] }] }
```

- `+` は、同じ名前の項目があればその項目に重ね、無ければ足す。`-` には外す項目の名前を書く。何を名前と見るかは `ARCHITECTURE.md` の「パックの重ね方」
- **キー名だけで書くと、一覧が丸ごと置き換わる。** その子だけの言葉にそっくり替えるセリフはこれでよいが、`activities` や `pick` を丸ごと書くと、キットに後から増えた行動やしぐさが入らなくなる

**書いたら、まず `node scripts/check_behavior.mjs <id>`。** ブラウザなしで 1 秒もかからず、読まれないキー、無い名前、起動時に止まる間違いをまとめて言う。`wrong` は全部直す。`note` は見て、わざとならそのままでよい。手や家具の当たり方は見ないので、動きを変えたら `check_instance.mjs` と `tests/studio_ui.mjs` も流す。

## 個性（歩き方、しぐさ、性格）

セリフが同じでも、歩くテンポや目の動きが違えば別の子に見える。どんな性格にするかは、ユーザーの希望か、キャラ本人（Muse）の判断で決め、自分の行動パックに変える所だけを書く。全部の項目を変えなくてよい。目立つものを 3〜6 個選んで、同じ性格の向きにそろえる。

歩きの長さと速さは、体の大きさ 0.95 の値を書く。`characterScale` が違う子では、起動時に体に合わせて変わる（`ARCHITECTURE.md` の「体の大きさ」）。

| 個性 | 書く所 | `everyday` の値 | 変えてよい幅 |
|---|---|---|---|
| せかせか／のんびり歩く | `motion.walk.speed` と `stepRate` | 0.3 / 1.7 | **2 つを同じ倍率で** 0.8〜1.25 倍。もっと速くするなら、下の `jolly-day` の `walk` を一式で写す |
| 足を上げて歩く | `motion.walk.lift` | なし | 0.03〜0.09 |
| 歩きながら見回す、にこっとする | `motion.going` の `every`（出す動きは `pick`。頭・背中・顔だけの動きに限る） | [1.6, 4.5] | 0.6〜2 倍 |
| 向きを変えるとき。足踏みする／体をひねる | `motion.walk.steps` の `angle` と `time` | 0.8 / 0.34 | 0.5〜0.95 / 0.28〜0.45。`angle` が大きいほど、足を動かさず体をひねる |
| ときどき走る | `motion.walk.run`（`jolly-day` のものを写し、走る場面 `odds` と割合 `chance` を変える） | なし | `chance` 0.2〜0.5 |
| 左右に揺れて歩く | `motion.walk.roll` `twist` | 0.09 / 0.07 | 0.05〜0.13 / 0.03〜0.11 |
| 弾んで歩く | `motion.walk.bounce` | 0.02 | 0.008〜0.035 |
| 腕をよく振る | `motion.walk.armSwing` | 0.4 | 0.25〜0.55 |
| まばたき（`length` は 1 回の秒数。長いとゆっくり） | `motion.micro.blink` の `every` `double` `length` | [2.5, 6] / 0.2 / 0.2 | [1.5, 4]〜[4, 9] / 0〜0.5 / 0.18〜0.28 |
| 人なつこい（こっちを見る割合） | `motion.micro.gaze.viewer` | 0.25 | 0.05〜0.6 |
| きょろきょろする／じっと見る | `motion.micro.gaze` の `every` `x` `y` | [1.4, 3.8] / 0.5 / 0.35 | [0.8, 2]〜[3, 7] / 0.2〜0.7 / 0.15〜0.45 |
| ゆらゆらする／じっとしている | `motion.micro.sway` の `roll` `yaw` | 0.012 / 0.02 | 0.004〜0.025 / 0.008〜0.04 |
| 耳や腕がぴくっと動く（キャラの `rig.twitch` の部品） | `motion.micro.twitch` の `every` `amount` | [5, 12] / 0.14 | [2, 6]〜[10, 24] / 0.06〜0.24 |
| 呼吸 | `idle`（配列なので 1 行まるごと書く） | amplitude 0.006 / speed 1.4 | 0.004〜0.009 / 1.0〜1.8 |
| しぐさの多さ | `motion.random.every` | [45, 90] | 0.6〜1.8 倍 |
| よくするしぐさ | `motion.random.pick+`（`[動き, 重み]`。条件が付いているものは条件も書く） | — | 重みは自由 |
| 食いしん坊、ねむがり、飽きっぽい | `day.needs.<名前>.perHour` | hunger 0.085 / sleepy 0.055 / bored 0.1 | 0.7〜1.4 倍 |
| 好きなこと | `day.choices.<活動>.base` | — | 0.2 くらいずつ |
| 気まぐれ | `day.noise`、`autonomy.intervalMin` | 0.6 / [4, 12] | 0.6〜1.2 / [3, 8]〜[10, 25] |

- キーの名前を間違えても部屋は開き、何も変わらないだけになる。書いたら `node scripts/check_behavior.mjs <id>` を流す
- **歩く速さは `speed` だけ変えない。** 歩幅は `speed / stepRate` で、脚の振り幅は別に決まっているので、片方だけだと足が滑る。小股にするなら、歩幅を縮めた比率（0.85〜1）を `legSwing` にも掛ける
- 活動ごとの `actions` は、多くのやり方が自分のものを持つので、`motion.activities` を変えても効かないことが多い。しぐさは `motion.random` で変える
- `day.noise` は下げない。下げると毎日同じ予定になり、点の低い活動が出なくなる
- 次は個性に使わない: 道具を持つ動きの時間と腕の角度（手と道具がずれる）、`reach`、`walk.hop`（浮いて見えるか、家具に当たる）
- 活動の中のやり方の好み（ギターか毛布か）は `like`（`"activities+": [{ "id": "relax", "ways+": [{ "id": "guitar", "like": 2 }] }]`）。活動そのものの好みは `day.choices`
- `day` `idle` `autonomy` を変えなくても、行動パックの `id` が違えば 1 日の予定の並びは違う

のんびり屋で人なつこい子の例（`duck-day/pack.json`）:

```json
{ "id": "duck-day", "extends": "../everyday/pack.json",
  "idle": [{ "type": "bob", "amplitude": 0.007, "speed": 1.1 }],
  "motion": {
    "walk": { "speed": 0.255, "stepRate": 1.445, "roll": 0.11, "bounce": 0.012 },
    "micro": { "blink": { "every": [3.5, 8] }, "gaze": { "every": [2.5, 6], "viewer": 0.45 } },
    "random": { "every": [60, 120] }
  },
  "day": { "needs": { "sleepy": { "perHour": 0.07 } }, "choices": { "rest": { "base": 0.7 } } } }
```

見本の `behaviors/jolly-day` は、小股でとことこ歩き、ときどき走る、好奇心が強くて人なつこい子。

決めた性格は、ひとことで言える形でユーザーに伝える。画面で分かるのは動いているときなので、写真でなく開いて歩くところを見てもらう。`check_instance.mjs` を通し、歩き方を変えたら `tests/studio_ui.mjs` も流す。

## セリフと口調

| 場所 | いつ出るか |
|---|---|
| `reactions.character` | キャラに触れたとき（活動ごと） |
| `reactions.arrive` | 活動を始めたとき |
| `reactions.actions` | 動作をしたとき |
| `reactions.targets` | 家具に触れたとき |
| `reactions.leave` | 活動を終えるとき |
| `outings` | 散歩に誘ったとき、帰ってきたとき、棚のおみやげに触れたとき |
| `parcels` | ノックが鳴ったとき、小包を置いたとき、開けたとき |
| `birds` | 鳥を呼ぶとき、鳥に気づいたとき、鳥に触れたとき |
| `idle` `moods` `interactions` `autonomy` | ひとりごと、気分、触れたときのメニュー、気まぐれ |
| `activities[].ways[].arrive` `tap` | そのやり方だけのひとこと |

元のセリフには、釣り・ギター・サンドイッチなど Jolly の好みが入っている。継いだ分まで含めて、その子が言うことを全部出す:

```sh
python3 scripts/behavior_pack.py duck-day lines                 # 全部
python3 scripts/behavior_pack.py duck-day lines 釣 guitar strum つれ     # この言葉を含むもの。楽器のセリフは {guitar} {strum}
```

楽器のセリフは `{guitar}を弾くよ` `{strum}` のように書いてある。`{ }` の中は、部屋に立てかけた楽器の名前と音になる（ARCHITECTURE.md の「言葉 `words`」）。

机の PC の画面に出る会話も、行動パックの `screen.chat`（`[{ "from": "friend" | "me", "text": "…" }]`、4 つまで。1 つ 14 文字くらいまで）。

口調を変えるなら、一覧ごとに書き直す。セリフは `"文"` か `{ "text": "文", "when": { "weather": ["rain"] } }`。1 か所に 2〜4 個あると、同じ文が続かない。

## 行動と、要る役割

| 活動 / やり方 | 姿勢 | 部屋に要るもの |
|---|---|---|
| `sleep` `wakeUp` `bedPrep` | 寝る・立つ | `sleep`（ベッドの `lie` と `stand`）、`walk.perch`、`states.sleeping` |
| `breakfast` `lunch` `dinner` | 座る | `eat`、スプーンとカップ、`states.mealTime` |
| `outing` | 立つ | `out`（ドア）。誘った散歩のおみやげには、ほかに棚（`keepsakes`） |
| `window` / `gazeOut` | 立つ | `gaze` |
| `window` / `telescope` | 立つ | `peek`。部屋の `roles.places.*.arms` に手を添える形 |
| `window` / `hobby` | 立つ | `hobby`（趣味の場所。何を置いても使える） |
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
`"activities+": [{ "id": "<活動>", "ways+": [ … ] }]` で、元のやり方を残したまま足す。自分で作る活動・やり方・動きの名前は `my-` で始める（キットは使わないので、後の版とぶつからない）。

例: 水晶玉をのぞく。部屋の居場所に `"stand": ["gaze"]` を付けるだけでも `gazeOut`（ながめる）は選ばれる。専用のセリフと動きを付けたいなら、行動パックの `roles` に言葉を足し（`"orb": "水晶玉をのぞける"`）、部屋の居場所にも同じ言葉を書いて、`window` の `ways+` に次を書く:

```json
{ "id": "my-orbGaze", "label": "水晶玉をのぞく", "pose": "stand", "at": ["orb"], "like": 1.2,
  "motion": { "loop": "gazeOut", "gaze": [0, -0.25], "actions": { "every": [6, 12], "pick": [["nod", 2], ["tilt", 2], ["curious", 1]] } },
  "arrive": { "chance": 0.7, "lines": ["今日はなにが見えるかな"] } }
```

## 新しい動き（クリップ）

`motion.clips` に、関節ごとの時間と値を書く。

```json
"bow": { "length": 2.4, "fade": 0.3, "tracks": { "body.pitch": [[0, 0], [0.7, 0.35], [1.5, 0.35], [2.4, 0]], "eyes.open": [[0, 1], [0.6, 0], [1.6, 0], [1.9, 1], [2.4, 1]] } }
```

- 値は度ではなくラジアン。`{ "base": 0.1, "waves": [[振れ幅, 速さ, ずれ]] }` と書くと、揺れ続ける動きになる
- 動かせる所: `body.pitch`（前へ） `body.yaw` `body.roll` `body.y`（上へ） `body.z`（前へ） ／ `spine.pitch` `spine.roll` `spine.yaw`（背中） `head.pitch` `head.roll` `head.yaw`（首。背中と首は、キャラパックに `rig.bends` がある子だけ） ／ `armL.lift` `armL.out` `elbowL.bend` `elbowL.in`（右は `R`） ／ `legL.up`（足を上げる m） `legL.x` `legL.z`（横と前へずらす m） `legL.turn` `legL.tip`（つま先を上へ） `legL.swing`（脚を振る。立っていれば、もう片方より大きく振ったほうの足が床から少し上がる） ／ `earL.flick` `earL.fold`（動く耳だけ） ／ `eyes.open` `eyes.happy` `eyes.wink` `gaze.x` `gaze.y` `mouth.open` `mouth.grin` `blush.boost` ／ 道具 `cup.hold` `cup.pitch` など。腕・脚・耳の範囲はキャラの `rig.parts`
- 始まりと終わりは普段の姿勢（腕の `lift` は 0.05、ほかは 0）に戻す。戻さないと、つなぎ目で跳ねる
- **手をどこかへ持っていく動き**は、数を勘で入れない。`scripts/arm_ik.py` に点を渡して角度を出す（character.md）
- 道具は `<道具>.hold` を 0 → 1 → 0。1 になる瞬間に手が道具の所にあるように書く
- 本やカップを**持ち続ける**なら、動きに `"keep": [a, b]`（持ったまま止まる所と、置き始める前の所）を足し、やり方の `motion.linger` に書く。`actions.pick` に入れると、取っては置くのを繰り返す。持っている間の仕草（ページをめくる、ひと口飲む）は、道具か持つ腕を動かすなら `"with": "book"` を付け、始まりと終わりの値を同じにする。項目の意味は `ARCHITECTURE.md` の「道具を持ち続ける」、手本は `everyday` の `read` `turnPage` `holdCup` `sip`
- 片手で持つ物を**持ったまま別の場所へ行く**なら、`motion.errands` に `carry` のある寄り道を書き、その物を持ち続ける `linger` の `pick` に名前を入れる。手本は `everyday` の `teaWindow`、項目は `ARCHITECTURE.md` の「道具を持って行く寄り道」。両手で持つ物は、抱える動き（`stow`）と片手での持ち方（`single`）も書く。手本は `readWindow` と `tuckBook`
- 体の大きさが違う子は、`keep` の姿勢と `sip` `bite` の腕の角度を書き直す（角度は `scripts/arm_ik.py` で出す）。`everyday` の動作の腕を書き直すと、その動作では顔を寄せる動きが外れる。寄せたいときは `spine.pitch` と `head.pitch` も書く。撮り方: `holding("sip",1.8)`。仕草の名前を省くと、持っているだけの姿
- 確かめ方: 動きの途中で止めて撮る。`node scripts/snap.mjs shots <URL> 'bow|instance=<id>&at=12:30|900x900@1||bare(); go("tidy","tableTidy"); view(60); midway("bow",1.0)'`。前と横の 2 方向から、始まり・真ん中・道具を持つ瞬間を見る

### 腕と首を合わせる

飲む・食べる・のぞき込むように、顔と手や道具が近づく動きは、この順で決める。

1. **腕**: 道具が口の少し手前に来る角度を `scripts/arm_ik.py` で出す
2. **背中** `spine.pitch`: 腕の付け根ごと前へ出るので、口と道具の間はあまり変わらない。体を乗り出す量として 0.05〜0.15
3. **首** `head.pitch`: 顔だけが前へ出て、口が道具に近づく。残りの間をこれで埋める。0.15〜0.3

- 背中を曲げると手も動く。手が机・キーボード・楽器にある動きでは、`spine.pitch` を増やした分だけ腕の `lift` を上げる（`everyday` の `lookScreen` は、背中 0.24 に対して両腕を 0.23 上げている）
- 口を付けたあと、首を少し反らす（-0.05 くらい）と、飲み込んだ・味わったように見える
- 顔を物に付けている間（望遠鏡、毛布、本）のうなずきは `nod` でなく `nodSmall`。首かしげ（`tilt`）も、望遠鏡から目が外れる
- 顔の大きい子、くちばしや眼鏡のある子は、同じ角度でも先に当たる。0.1 から始めて、撮りながら増やす
- 背中と首が曲がらない子でも使う動きには、代わりの動き `unbent`（`tracks` と同じ形。たいてい `body.pitch`）を添える

当たり方は、撮るだけでなく測る。`snap.mjs` は、js の最後の値を表示する。

```bash
node scripts/snap.mjs shots <URL> 'eat|instance=<id>&at=07:30|||go("breakfast"); __museMotion.play("eat"); [1,2,3,4,5,6].map((s) => { __museMotion.simulate(1); return [s, __museMotion.bodyDepth(["Table"]), __museMotion.propHits().hits]; })'
```

- `bodyDepth` は、家具の部品が胴に入った深さ（m）。何もしていないときと比べて、増えていなければよい
- `propHits` の `body` は、道具の形の点のうち、胴に入った数（深さではない）。0 が基準で、口元で少し入るくらいはよい。家具は囲む箱で測るので、当たりと出たら撮って見る
- **測れるのは胴と頭だけ。** 手や腕が机に沈む、眼鏡が本に触れるのは、横から撮って見る

## 自分の道具を使う行動

手本は `examples/watering/`。鉢植えに、自作のじょうろで水をやる。1〜2 分持ったまま、水をかける、のぞき込む、うなずくを重ね、ときどき置いて休み、また取る。キットのファイルは 1 つも変えていない。

| 書く所 | 手本 | 中身 |
|---|---|---|
| 形 | `shapes.js` → `packs/rooms/duck/` に写す | 形と、動く部分（`parts`。ここでは水） |
| 部屋パック | `room.json` の中身を `packs/rooms/duck/pack.json` に足す | 置き場所（`props`）、使い道と近くの居場所（`roles.props`）、居場所でできること（`roles.places.*."stand+"`） |
| 行動パック | `behavior.json` の中身を `packs/behaviors/duck-day/pack.json` に足す | 言葉（`roles`）、活動（`activities+` `day.choices` `motion.activities`）、持ち方（`motion.props`）、動き（`motion.clips`）、ひとこと |

部屋パックがまだ無ければ（インスタンスの `packs.room` が `diorama` などキットの部屋を指していれば）、先に `packs/rooms/duck/pack.json` を `{ "id": "duck", "extends": "../diorama/pack.json" }` で作り、`packs.room` をそこへ向ける。キットの部屋のファイルに書くと、更新で消える。

1. **言葉でつなぐ**: 道具の `can` = 持ち方の `role`、居場所の言葉 = やり方の `at`、持ち方の名前 = やり方の `uses`
2. **置く所**: `on` は、その居場所に立つ子から見た右・上・前。手の届く点（キャラパックの `reach`）から 15cm 以内にする。遠いと、`node scripts/check_behavior.mjs duck` が何 m 届かないかを言う。上は、置く面の高さと同じにする
3. **持つ動き**（`my-holdCan`）: 取る → `keep` の間は止まる → 戻す。取る所と戻す所の腕の数は、手本の `behavior.json` のまま使い、置き場所を変えても出し直さない。そこの `lift` と `out` は、置き場所にいちばん近い `reach` の点の値に替わるので、出し直すとひじだけがずれて、道具が机に沈む。手と道具が離れるときは、腕ではなく置き場所を、手本の `room.json` の `on.offset` へ近づける。持ち上げる途中にも姿勢を 1 つ置き、道具が鉢や机を通らないようにする
4. **持っている姿と、傾ける姿の腕**: 手を持っていきたい点を、`scripts/arm_ik.py <体の名前> x y z low --hand L` に渡して出た数を書く。点は体の中心から測る: x = 左 ÷ 倍率、y =（床からの高さ − 中心の高さ）÷ 倍率、z = 前 ÷ 倍率。倍率はその子のインスタンスの `characterScale`。中心の高さ = 倍率 1 のときの高さ × 倍率で、倍率 1 のときの高さは `jolly` で約 0.75。ほかの体は、`reach.stand.mid` の `hand` の上の値 ÷ `reach.scale`（無ければ 0.95）−（`arm_ik.py <体> --of <lift> <out> 0 0` で出る y）
5. **持ったままの仕草**（`my-pour`）: `"with"` を付け、腕の始まりと終わりを、持っている姿の数と同じにする
6. **重なり**: `linger` の `for` 持つ長さ、`every` 仕草の間、`rest` 休む長さ、`pick` 仕草。置いている間は `motion.activities` の `actions` が出る
7. **見える向き**: 壁や窓に向かって立つと、手元が体に隠れる。横顔と手が見える居場所を選び、寄りの角度を `closeFor` に書く

- 体に合わせて縮むのは、`roles.props` に名のある道具（じょうろ）の大きさと `grip`、`walk.about` のある居場所の `on` の右と前。手に取らない物（鉢）の大きさと、`on` の上の値は書いたままなので、小さい子には低い鉢にする。手に持つ物の先が顔の高さに来るので、鉢は正面ではなく道具を持つ手の側に置き、寄りの絵で注いでいる間も両目と口が見えることを確かめる
- 手本の数は、`instances/jolly.json` の大きさの `jolly` の体と、`diorama` のテーブルの横に合わせてある。体が違えば 2 と 4、部屋が違えば 2 と 7 を直す。体の大きさや腕を変えた子は、先に `scripts/measure_reach.mjs` で `reach` を測り直す（character.md）。古いままだと、届かないのに検査を通る
- 確かめ方: `check_behavior.mjs` → 撮る（`holding("my-pour",2.4)` は注いでいる途中、`holding()` は持っているだけ、`midway("my-holdCan",1.3)` は取る瞬間）。見る所は、手と道具が離れていないか、道具が体や家具に入っていないか、水が鉢に落ちているか

## 新しい活動

予定に載る活動そのものを増やすには、`activities+` に 1 つ、`day.choices` に同じ名前の行、`motion.activities` に同じ名前の動き、の 3 つが要る。名前が合わなければ、起動時にどれが無いかを言って止まる。
画面のボタンにするなら `interactions` にも足す（`everyday` の `interactions.targets` が手本）。

## 散歩とおみやげ

`everyday` を継げば、「散歩に誘う」と森・海辺・町が付いてくる。その子の行き先に替えるには、行動パックに書く。

```json
"outings": {
  "home": ["ただいま、だよ"],
  "places-": ["town"],
  "places+": [
    { "id": "forest", "finds+": [{ "id": "acorn", "lines": ["かくし場所、ひみつだよ"] }] },
    { "id": "pond", "label": "池", "going": "池へお散歩中", "leave": ["池に行ってくる"],
      "finds": [{ "id": "petal", "shape": "flower", "name": "水辺の花", "text": "池のほとりで摘んだ。", "back": ["はい、どうぞ"], "lines": ["池のにおいがするね"] }],
      "stories": ["カエルに会ったよ"] }]
}
```

- 形は `acorn` `leaf` `shell` `seaglass` `cookie` `flower` の 6 つだけ。`name` と `text` は自由
- どの行き先にも、`when` の無い拾い物を 1 つは置く。合うものが無い季節は、いつも手ぶらになる
- `stories` は行き先ごとに 2 つ以上。手ぶらの日に話す
- 散歩だけやめるなら `"outings": null`
- キーの意味は `ARCHITECTURE.md` の「散歩とおみやげ」

## 小包

`everyday` を継げば、思い出パックの品に `parcel` を書くだけで、その日に小包で届く。その子の言葉に替えるには、行動パックに書く。

```json
"parcels": { "knock": ["だれかな？"], "guess": ["{from}からだよ", "いいにおいがする"], "open": ["わーい！"] }
```

- `{from}` は送り主の名前になる。送り主を書かない小包もあるので、`{from}` の無い `guess` を 1 つは置く
- 小包だけやめるなら `"parcels": null`。品は初めから棚に出る
- 見るには `?parcel=<品の id>` で開く。3 秒後に届き、記録は残らない
- キーの意味は `ARCHITECTURE.md` の「小包」

## 窓に来る鳥

`everyday` を継げば、季節の鳥 7 種と「鳥を呼ぶ」が付いてくる。その子の言葉に替えるには、行動パックに書く。

```json
"birds": {
  "call": { "lines": ["とりさん、おいで"] },
  "kinds-": ["karasu"],
  "kinds+": [{ "id": "suzume", "notice": ["ちゅんちゅんの子だ"], "lines": ["スズメさん、こんにちは"] }]
}
```

- 形は `shimaenaga` `suzume` `mejiro` `tsubame` `joubitaki` `karasu` `chougenbou` の 7 つだけ
- `when` の無い鳥を 1 つは置く。どれも合わない季節には来ない
- とまる所は、部屋の `cutaway` で `Window` と `Walls_…` が同じ組にある壁から決まる。`room.json` に書くものは無い。無い部屋には来ない
- 鳥だけやめるなら `"birds": null`
- キーの意味は `ARCHITECTURE.md` の「窓に来る鳥」

## 思い出と置き物（`packs/memories/<id>-diary/pack.json`）

壁のボードに写真が貼られ、ときどき思い出を話す。写真の無い思い出は、話と記録にだけ出る。

```json
{ "id": "duck-diary",
  "people": [{ "id": "user", "call": "みどりさん" }],
  "memories": [{ "id": "sea", "date": "2026-08-02", "place": "うみ", "text": "はじめて海を見た。", "photo": "photos/sea.jpg",
                 "fits": { "season": ["summer"] }, "lines": ["海、ひろかったね"], "moves": ["nod"] },
               { "id": "late-talk", "date": "2026-12-20", "keep": true, "text": "{user}と、夜おそくまで星の話をした。", "fits": { "hours": [18, 24] }, "lines": ["{user}と話した夜、たのしかったな"] }],
  "keepsakes": [{ "id": "shell", "name": "さくら貝", "date": "2026-08-02", "icon": "🐚", "text": "海で拾った。", "lines": ["きれいでしょ"], "moves": ["smile"] }] }
```

- `date` `text` `lines` は要る。`place` と `photo` は省ける
- `people` の `id` を `{user}` のように書くと、行動・思い出・ルーム・インスタンスのどの文でも `call` の呼び方になる。無い名前を書くと起動時に止まる。見本の `everyday` を書き換えて配るときは `{user}` を使わない（`people` の無い部屋が止まる）
- 昔の思い出を話す割合と、`keep` の選ばれやすさは、行動パックの `memories` の `old` と `keep`（`everyday` は 0.3 と 3）。昔の話をしてほしくなければ `"memories": { "old": 0 }`
- `about` に部屋の `targets` の名前（`["hobby"]` など）を書くと、その家具のメニューの「思い出を聞く」で聞ける。ボタンの文と動きは行動パックの `memories.ask`（`everyday` を継がないなら、書くまでボタンは出ない）
- 記念日は `anniversary`（思い出は `date` から、人は `since` から数える）。文だけは毎年、`{ "days": 100, "text": … }` はその日数がたった日。`{years}` `{days}` はこの中だけで使える。行動パックに `memories.talk` があれば話す
- 写真は横 4 : 縦 3 の JPG（320×240 で足りる）を、同じフォルダの `photos/` に置く。書いた写真が 1 枚でも無いと、部屋が開かない。部屋の中で撮るなら、先に仮の画像を置く
- 海や旅先のように部屋に無い景色は、このプロジェクトでは作れない。自分の写真か、使ってよいと分かっている絵を用意する。頼まれて作っている途中で手元に無ければ、部屋の写真を仮に置き、差し替えが要ることを頼んだ人に伝える
- 写真は部屋の中で撮ってもよい。`scripts/snap.mjs` で、名前を `.jpg` で終え、`go("outing")` で留守にして、`from([カメラの x, y, z], [見る点], 画角)` で好きな所から撮る。`scripts/sample_photos.sh` は、見本の日記の 12 枚をそうして撮るコマンド
- 壁には新しい順に貼られ、最後の 1 枚だけは、`fits` が今の季節か日付に合う古い思い出が戻ってくる。`fits` が合う日は、思い出話にも出やすい。記念の品は `when` で飾る時季を決める
- 書いたら `node scripts/verify_memory.mjs app/packs/memories/duck-diary/pack.json`
- `moves` は行動パックの `memories.gestures` にある名前。写真の前でする動きなので、写真の無い思い出には書かない
- 空の一覧でも動く。ボードの無い部屋でも、写真の無い思い出と `people` は使える。写真があるのに部屋に `photos` が無いと、起動時に止まる
