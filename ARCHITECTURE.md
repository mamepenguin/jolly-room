# 部屋の仕組み — コアとパックの構成

この文書では、部屋に住むキャラクターを Muse と呼ぶ。どの Muse にも使える**コア**と、Muse ごとに差し替える**パック**でできている。日常の変更（色・光・時間割・表示文・構図）は JSON を書き換えるだけで済み、Blender もコードの変更も要らない。

```
app/
├─ index.html                     画面の枠、読み込み中・失敗の表示。<meta name="muse-instance"> で開くインスタンスを決める
├─ instances/<名前>.json          インスタンス設定（1 Muse = 1 ファイル）
├─ packs/
│  ├─ characters/<id>/pack.json   キャラクターパック（＋GLB、材質表）
│  ├─ rooms/<id>/pack.json        ルームパック（＋GLB、材質表、焼いた光 light/）
│  ├─ behaviors/<id>/pack.json    ビヘイビアパック
│  └─ memories/<id>/pack.json     思い出パック（＋photos/ の写真）
├─ js/core/                       コア（Muse に依存しない）
├─ js/studio/                     部屋とキャラクターの描画（`module` が指すコード）
├─ textures/                      材質表が使うテクスチャ
└─ vendor/three/                  Three.js r162 と Draco デコーダー
```

## 層

| 層 | 置き場所 | 受け持つこと |
|---|---|---|
| インスタンス設定 | `instances/<名前>.json` | 名前、タイムゾーン、パックの選択（3 つと、使うなら思い出パック）、拡大率、カメラ、構図、ボタンの文言、タブの時刻、季節の区切りと天気の出やすさ（`climate`）、現実の天気を引く場所（`realWeather`）、天気表示の文言 |
| キャラクターパック | `packs/characters/<id>/` | GLB、材質表、部品名の約束、アクセサリー規則、毛の描き方、顔の形、体の大きさ、姿勢の数値、動かす部品と回す軸・範囲（`rig`）、道具を持つ手の位置（`rig.hands`） |
| ルームパック | `packs/rooms/<id>/` | 部屋 GLB、材質表、焼いた光、アンカー、居場所、時間帯ごとの空・雲・光、季節と天気による変わり方、雨と雪、季節の飾り、部屋の状態（布団・画面）、構図の基準となる箱、歩ける床（`walk`）、タップできる家具（`targets`）、道具の形・見た目・置き場所（`props`）、写真を飾るボード（`photos`）と記念の品の棚（`keepsakes`） |
| ビヘイビアパック | `packs/behaviors/<id>/` | 1 日の過ごし方（`day`: 活動の候補・時間帯・頻度・内部状態の増え方・天気の好み）、活動、居場所、姿勢、表示文、部屋への合図、待機中の動き（呼吸の揺れ）、動きの種類と頻度・歩き方（`motion`）、どの道具をどちらの手でどう持つか（`motion.props`）、寄り道（`motion.errands`）、反応とセリフ（`reactions`）、思い出を思い出す場面・頻度・写真の前でする動き（`memories`） |
| 思い出パック | `packs/memories/<id>/` | 思い出の中身: 日付、場所、日記の言葉、写真、思い出のひとこと、思い出しやすい場面、写真の前でする動き |
| コア | `js/core/` | カメラ、入力（ドラッグ・ズーム・タップ）、時計、季節と天気を決めること（`weather.js`、`real-weather.js`）、1 日の予定の組み立て（`life.js`）、その日に飾る思い出と思い出す思い出を選ぶこと（`memory.js`）、写真の札、読み込み、姿勢配置、アニメーション実行、移動、道具の位置の切り替え、条件の判定 |
| 描画 | `js/studio/` | パックの `module` が読み込むコード。部屋（`room.js`）とキャラクター（`character.js`）を、焼いた光、毛、空と雲、後処理（部屋モジュールが返す `postfx`）で描く |

`?instance=<名前>` を付けると、`<meta>` の指定より優先して `instances/<名前>.json` を開く。`?date=YYYY-MM-DD` はその日の予定を、`?at=HH:MM` はその時刻を表示する（どちらもプレビュー。時刻カードに「・プレビュー」が付くのは `?at` かタブのとき）。`?weather=sunny|cloudy|rain|snow` はその天気を 1 日中、`?season=spring|summer|autumn|winter` はその季節の見え方を出す（見た目の確認用。飾りの日付は `?date` で選ぶ）。それ以外の値は読み込みを止める。`?quality=phone|desk` は端末の判定に代わって描画の重さを選ぶ。

## パック間の名前の約束

パックどうしは名前でつながる。コアは名前を持たず、次の表のとおりに受け渡すだけ。

| 名前 | 決める側 | 使う側 |
|---|---|---|
| 居場所（`table` など） | ルーム `places`（→ 部屋 GLB のアンカー名）と `walk.stand` | ルーム `roles.places`、`framing.places.names`。ビヘイビアは居場所の名前を持たない（下の「役割と行動の組み合わせ」） |
| 役割の言葉（`read` など） | ビヘイビア `roles` | ルーム `roles.places` `roles.props.*.can`、ビヘイビア `ways[].at` `motion.props.*.role` `motion.errands.*.at` |
| 手の届き方（`front` `high` など） | キャラクター `reach` | コア（ルームの道具の置き場所と合わせる） |
| 姿勢（`sit` など） | キャラクター `poses` | ビヘイビア `activities[].pose` |
| 部屋の状態（`sleeping` など） | ルーム `states` | ビヘイビア `activities[].roomState` |
| 活動 ID（`pc` など） | ビヘイビア `activities[].id` | ビヘイビア `day.choices` `day.must`、キャラクター `accessories` の `activities`、インスタンス `framing.homes[].when.activities` |
| 内部状態（`hunger` など） | ビヘイビア `day.needs` | ビヘイビア `day.choices.*.wants` `effects`、条件の `needs`（セリフ・反応） |
| 時間帯の見え方（`morning` など） | ルーム `looks` | ルーム `lookByHour` `lookBySeason` `seasons` `weather` |
| 構図の箱（`breakfast` など） | ルーム `framing.boxes` | インスタンス `framing.homes[].box` |
| 部品・材質の名前 | キャラクター `names`（正規表現） | コアの読み込み・姿勢、`js/studio/character.js` |
| タブ ID（`morning` など） | `index.html` のボタン `#tab-<ID>` | インスタンス `ui.tabs` |
| 動きのチャンネル（`armR.lift` など） | キャラクター `rig.parts`（部品名.軸名）、`rig.bends`（`spine.*` `head.*` のような帯の名前.`pitch`\|`roll`\|`yaw`）と共通の `body.*` `eyes.open` `eyes.wink`（-1〜1。符号の側の目だけを閉じる） `gaze.*` `mouth.open` | ビヘイビア `motion.clips` の `tracks`、キャラクター `rig.walk` `rig.twitch` |
| 動き（`eat` など） | ビヘイビア `motion.clips` | ビヘイビア `motion.activities` `motion.random` `reactions` |
| タップ先（`tree` など） | ルーム `targets`（→ 部屋 GLB の部品名の正規表現）、`targetsLabel` | ビヘイビア `reactions.targets` `interactions.targets` |
| 歩く先の居場所（`window` `door` など） | ルーム `walk.stand`（居場所ごとの床の点）、`walk.face`（そこで向く角度） | ルーム `roles.places` の `stand` |
| 道具（`spoon` `mugSill` など） | ルーム `props` | ルーム `roles.props` |
| 道具の持ち手（`cup` `book` など） | ビヘイビア `motion.props` | クリップのチャンネル `<持ち手>.hold` `<持ち手>.pitch\|yaw\|roll` `<持ち手>.<部品>`、`ways[].uses` |
| 手（`L` `R`） | キャラクター `rig.hands`（→ キャラクター GLB のアンカー名） | ビヘイビア `motion.props.*.hand`（`both` は両手の中間） |
| 寄り道（使うなら） | ビヘイビア `motion.errands` | ビヘイビア `motion.activities.*.actions.pick` |
| 季節（`spring` `summer` `autumn` `winter`） | コア `weather.js` | インスタンス `climate.seasons` `climate.odds`、ルーム `seasons`、条件の `season` |
| 天気（`sunny` `cloudy` `rain` `snow`） | コア `weather.js` | インスタンス `climate.odds` `ui.weather`、ルーム `weather`、ビヘイビア `day.choices.*.weather` `weatherChance`、条件の `weather` |
| 飾り（`christmas` など） | ルーム `decorations`（→ 部屋 GLB の部品名） | 部屋のコード（コアは条件の合う名前を渡すだけ） |
| 写真の前でする動き（`shade` `shiver` など） | ビヘイビア `memories.gestures`（→ `motion.clips` の動き） | 思い出パック `memories[].moves` |
| 思い出の寄り道（`photos`） | ビヘイビア `motion.errands` | ビヘイビア `memories.visit.errand`。行き先はルーム `walk.stand.photos` |
| 写真のタップ先（`photos`） | ルーム `targets`（→ ボードの写真の名前 `Memory_Photo_<番号>`） | コア（タップされた写真の思い出を出す） |

起動時に、この表の名前がすべて相手のパックにあるかを確かめる。ほかに次も確かめる。

- 見え方に必要なキーがそろっているか
- `day` の形: 時刻が `"HH:MM"`、内部状態と活動の名前、0:00 に `must` があるか、どの活動にも `choices` があるか
- 条件のキーと値の形
- 見え方が使う焼いた光のレイヤー、`states` `decorations` `snowCover` `cutaway` の部品があるか
- 道具を持つチャンネル（`<道具>.hold`）が動作のクリップにだけあり、0 で始まって 0 で終わるか。反応のクリップが道具を持たないか

どれかが合わなければ「読み込めませんでした」と、どのファイルのどの名前かを表示する。読み込んだ後で表示の切り替えに失敗したときは「表示を更新できませんでした」と出す。前の状態のまま黙って止まることはない。

## インスタンス設定 `instances/<名前>.json`

| キー | 中身 | `jolly` の値 |
|---|---|---|
| `name`, `title` | 名前、ページの題名 | ジョリー、ジョリーの部屋 |
| `timeZone` | 時計とアクセサリー規則の日付に使う（IANA 名） | `Asia/Tokyo` |
| `packs.character` / `room` / `behavior` | パックの pack.json（このファイルからの相対パス） | jolly / diorama / everyday |
| `packs.memory` | 思い出パックの pack.json。無ければ写真を飾らず、思い出も話さない | sample-diary |
| `ui.closer` | 近接ボタンの文言 | ジョリーに寄る |
| `ui.tabs` | プレビュータブの時刻（キーは index.html のタブ ID） | 朝 7、昼 13、夕 17、夜 23 |
| `characterScale` | 部屋に置くときの拡大率 | 0.95 |
| `camera` | 画角 `fov`、ズームの `minDistance` `maxDistance`、真上側の限界角 `maxPolarDeg`、慣性 `damping` | 32°、1.2 m、40 m、88.2°、0.06 |
| `framing.overview` | 全景の `azimuthDeg` `elevationDeg`。`portrait` `landscape` は縦画面と横画面で使う箱（`room` 部屋全体／`places` 居場所を囲む箱／`here` 今いる場所の周り）。`clear`（`{ portrait \| landscape: { top, bottom } }`）は画面の上下に空ける割合 | −24°、33°、縦横とも `room`、横画面は上 0.13・下 0.1 |
| `framing.homes` | 条件付きのホーム構図 `[{ name, when, box, azimuthDeg, elevationDeg, shift }]`。最初に条件が合ったものを使う | 縦画面で朝ごはん中は `breakfast` の箱を −14°・24° から |
| `framing.close` | 近接の既定の向き（活動に `close` が無いとき） | −18°、10° |
| `climate` | 季節と疑似天気（下の「季節と天気」）。無ければ季節も天気もない | 3/1 春、6/1 夏、9/1 秋、12/1 冬。雪は冬だけ |
| `realWeather` | `{ lat, lon }`。両方あれば、その場所の予報を天気に使う（下の「現実の天気へ切り替えるとき」） | `{}`（疑似天気） |
| `ui.weather`, `ui.seasons` | 天気表示の記号と文、季節の文（`climate` があるとき要る） | ☀︎ 晴れ、☁︎ くもり、☂︎ 雨、❄︎ 雪／春 夏 秋 冬 |

## キャラクターパック `packs/characters/<id>/pack.json`

| キー | 中身 |
|---|---|
| `module` | 読み込みと描画のコード `../../../js/studio/character.js`。必須 |
| `glb` | GLB（pack.json からの相対パス）。根の部品は `Character_Root` |
| `materialsFile`, `materials` | 材質表と、その上に重ねる差分 `{ 材質: { 違うキー } }`。表にも GLB にも無い名前は起動時に止まる |
| `names` | 部品名の約束。`body` `face` `anchorPrefix` `accessoryPrefix` `seatAnchor` は名前、`legs` `eyes` `eyeHighlights` `decal` は正規表現 |
| `accessories` | `{ 小物名: 条件 }`。条件の書き方は下の「条件」。GLB に無い小物名を書くと起動時に止まる |
| `fur` | 毛の描き方。色 `color` `tip` `shade`、層の数 `layers`、長さ `length`、寝かせ方 `lie`、毛束の強さ `lock` と数 `locks`、つや `shine`、密度 `density`、毛の細かさ `hairs`、輪郭の 1 本ずつの毛の数 `strands` と太さ `strandWidth`、`sheeny`、`form`、`pressedBy`（`{ 小物名: [[x, y, z, 半径, 端の x, y, z?], …] }` 身に着けた小物が毛を寝かせる所。同時に 4 か所まで） |
| `furs` | `{ 名前: fur の差分 }`。材質名 `fur_<名前>` の皮膚（毛の生えた服）をこの毛で描く。無ければ起動時に止まる |
| `face` | 顔の枠 `y` `hx` `hy` `narrow`、頬の位置 `blushAt` `[x, y, 半径]` と色 `blush` |
| `occluders` | 部屋の光を遮る体の球 `[[関節, x, y, z, 半径, 手なら 1], …]` |
| `fill`, `adapt` | 暗い側の起こし方と、部屋の光への順応の強さ |
| `body` | `closeBox`（近接で収める頭と肩の箱）、`bodyBox`（全身の箱）、`seatFallback`（座るアンカーが無いときの座面） |
| `poses` | `{ 名前: { kind: "seat" \| "lie" \| "stand", legPitch, backDepth, eyesClosed, rest } }`。`rest` はクリップが動かしていないときのチャンネルの値。歩くには `stand`（kind `stand`）が要る。`eyesClosed` の姿勢でいる間は眠っている扱い（昼寝も）で、ランダムな動き・思い出のひとこと・写真を見に行く寄り道をしない |
| `reach` | 手の届き方（下の「役割と行動の組み合わせ」）。`tolerance`（m）、`arms`（`{ R: 部品, L: 部品 }` 手ごとに動かす腕）、姿勢の種類ごとの `{ 名前: { lift, out, pitch, yaw, hand: { R, L, both: [右, 上, 前] } } }` |
| `eyesClosedScale` | 目を閉じたときの縦の縮み |
| `rig` | 動かせる部品。`parts`（`{ 部品: { node, axes: { 軸: [節点の軸 x\|y\|z, 向き ±1, 最小, 最大] }, with? } }`、範囲は袖や継ぎ目が割れない角度。`with` はその部品が動くと自分の `rest` も解ける相手。肘と腕）、`gaze`（目が動く幅 m）、`mouth` と `mouthOpen`（口の部品と開けたときの縦の倍率）、`head`（セリフを出すアンカー）、`pivots`（姿勢の種類ごとに体を傾ける支点のアンカー）、`hipCarry`（`[上, 前]` m。座って脚を上げるときに体をずらす量）、`stroke`（閉じた目などの線の太さ）、`lidAt`（目の開きがこれ以下で閉じた線に替える）、`lidYaw` `lidDepth`（閉じた目の線の向きと奥行き）、`walk`（歩くときに振る脚と腕のチャンネル `[左, 右]`）、`twitch`（ときどきぴくっと動く部品のチャンネル。`jolly` は腕、`cat` は耳と腕）、`absent`（この体に部品が無くてもビヘイビアが書いてよいチャンネル）、`bends`（腰と首で曲がる胴。下の「胴の曲げ」）、`hands`（`{ 手: { anchor, offset?: [x, y, z] } }` 道具を持つ点。`offset` はキャラクター自身の向きで、縮尺をかける前の m） |

### 胴の曲げ `rig.bends`

```json
"bends": {
  "spine": { "from": -0.42, "to": 0.02, "pitch": [-0.3, 0.5], "roll": [-0.3, 0.3], "yaw": [-0.4, 0.4] },
  "head":  { "from": -0.05, "to": 0.15, "pitch": [-0.3, 0.4], "roll": [-0.3, 0.3], "yaw": [-0.4, 0.4] },
  "arms": -0.03
}
```

| キー | 意味 |
|---|---|
| `arms` 以外のキー | 曲がる帯。名前がチャンネルの前半になる（`spine.roll` `head.pitch`） |
| `from` `to` | 曲がり始める高さと曲がり終わる高さ（m、`characterScale` の前）。間はなめらかに増え、`to` より上はまとめて運ばれる |
| `pitch` `roll` `yaw` | その向きに曲がる範囲 `[最小, 最大]`（rad、0 を含む）。符号は `body.*` と同じ。範囲外は切り詰める |
| `arms` | 腕が、どの高さの曲がりについていくか |

- いちばん高い `to` は、顔の見えている下端（`face.y - face.hy` のあたり）とフードの縁より下に置く。顔は曲がらない 1 つの塊のままにする。超えると `check_behavior.mjs` が note を出す。
- 高さごとの向きと位置を 1 つの表にし（`studio/bend.js`）、皮膚・毛・服のシェーダーと、目・口・描く線・耳・`Acc_*`・頭のアンカー・腕が同じ表を読む。`Seat` `Feet` `Chest` は支点なので根元に残る。曲げが全部 0 のときは曲げの計算を通さない。
- 手足は、自分の点の高さではなく付け根の高さの曲がりを受ける。
- `rig.bends` を書いた体を曲げられないキャラクターモジュールは、読み込み時にエラーになる。無い体では `spine.*` などのチャンネルは無い。そういう体に曲げを書くビヘイビアを使うなら `absent` に挙げる（その動きは出ない）。見本の動作は、曲げの無い体で代わりに使うチャンネルを `unbent`（`tracks` と同じ形）に持つ。`unbent` に腕がある動作の腕を自分の行動パックで書き直すと、曲がる体でも見本の `spine.*` `head.*` は外れ、`unbent` のほうが使われる。
- `jolly` を継ぐキャラクターは受け継ぐ。顔が低い体は帯と範囲を上書きする。
- `bodyHits` `bodyDepth` `propHits` は、曲がった胴で測る。腕と手は測らないので、絵で確かめる。

## ルームパック `packs/rooms/<id>/pack.json`

コアとの約束になるキー。

| キー | 中身 |
|---|---|
| `glb`, `module` | 部屋 GLB と、部屋を組むコード `../../../js/studio/room.js`（`loadRoom()` を export する）。`module` は必須 |
| `anchors` | アンカーの接頭辞 `prefix`、全景の箱の 2 隅 `frameMin` `frameMax` |
| `places` | `{ 居場所: アンカー名 \| { anchor, offset: [x, y, z] } \| { at: [x, y, z], yawDeg } }`。`offset` はアンカーからのずらし（m、部屋の向き）。`diorama` の `table` は `Room_Seat_Table` から前へ 0.15 m。`{ at, yawDeg }` は GLB にアンカーの無い座る場所（クッション、ベッドの縁）。`yawDeg` は座ったキャラクターが向く方角 |
| `roles` | 居場所と道具の役割（下の「役割と行動の組み合わせ」）。`places`（`{ 居場所: { name?, seat?, lie?, stand?: [言葉], close? } }`）、`props`（`{ 道具: { can: [言葉], near: [居場所] } }`） |
| `lookByHour` | `[[開始時, 見え方], …]`。最初の開始時より前は最後の見え方 |
| `states` | `{ 状態: { show, hide, light } }`。活動の `roomState` で切り替わる。`show` と `hide` に書けるのは、GLB で `default_visible` を持つ部品と `Prop_<小物>`。`show` に書いた小物は、その状態のあいだだけ出る（食事のスプーン）。`light` は点けるレイヤー `{ レイヤー: [色, 強さ] }` |
| `framing` | 居場所を囲む箱 `places`（`names` `pad` `y`）、今いる場所の周りの箱 `here`（`half` `y`）、名前付きの箱 `boxes`（`breakfast` など） |
| `walk` | 歩ける床。`floorY`、`stand`（居場所ごとに立つ床の点 `[x, z]`）、`hub`（経由する開けた点）、`direct`（ハブを通らずまっすぐ歩ける居場所の組）、`perch`（寝る前に腰掛ける縁 `{ 居場所: { at: [x, y, z], yaw: 度 } }`）、`face`（立って着いたときに向く方角 `{ 居場所: 度 }`）、`via`（その居場所への行き帰りに通る点 `{ 居場所: [[x, z], …] }`） |
| `swivel` | 回る椅子 `{ 居場所: { node, drawn, outDeg? } }`。その居場所（`places` と `walk.stand` にあるもの）に座っている間は机向き、いなければ外向きで、行き来に合わせて回る。`node` は回る部品で、原点（回る軸）は席の点の真下（起動時に検査）。`drawn` は GLB の中での向き（`"out"` 外向き、`"seat"` 机向き。影はこの向きで焼いてある。部品の表面は焼いた光を使わず、その場の光で照らす）。`outDeg` は机向きから外向きまでの角度で、無ければ席から `walk.stand` の点への向き。`places` の向きは机向きのまま書く |
| `targets`, `targetsLabel` | タップで反応する家具 `{ ID: 部品名の正規表現 }` と、その表示名 `{ ID: 文 }`。部品か、その親のどれかの名前に合えばその ID。どの部品にも合わない正規表現は起動時に止まる |
| `photos` | 写真を飾るボード（`js/studio/cards.js` が組む）。`board`（`at` 中心 `[x, y, z]`、`size` `[幅, 高さ]`、`yawDeg` 表の向き、`cork` `frame` の色、`frameWidth`）、`photo`（`size` 写真の `[幅, 高さ]`、`border` 白い縁、`pin` 画鋲の色の一覧、`reach` 写真の周りでタップを受ける幅 m）、`slots`（写真の位置 `[{ at: [x, y] ボード中心から, tiltDeg }]`、この数だけ飾る）、`names`（ボードと写真の部品名。`#` が写真の番号） |
| `keepsakes` | 記念の品の棚。`board`（`at` `yawDeg`）、`slots`（`[{ at: [x, y] }]`、この数だけ飾る）、`item`（`size` `border` `reach`）、`names.slot`、壁の棚なら `names.board`（`cutaway` に書く名前） |
| `decorations` | 季節の飾り `{ 名前: { when, show } }`。`when` は条件（日付・季節・天気だけ。`dates: ["MM-DD", "MM-DD"]` は年をまたげる）。日付で決まる飾りにも季節を書くと、`?season=` で別の季節を見るときに、同じ場所に 2 つの飾りが重ならない。`show` は条件が合うあいだだけ出す GLB の部品名 |
| `props` | 道具 `{ 名前: { shape, at: [x, y, z] \| on: { place, kind: "seat" \| "stand", offset: [右, 上, 前] }, rot: [x, y, z] 度, grip: [x, y, z], clear?, …形ごとのキー } }`。`at` と `rot` は置いてあるときの位置と向き。`on` は居場所に対する置き場所で、その居場所にいるキャラクターから見た右・上・前（m）に置き、下の面へ下ろす（面が無ければ起動時に止まる）。`上` には、居場所の基準から置く面までの実際の高さを書く。手が届くかどうかは書いた値で判定し、置く高さは面で決まるので、値が面とずれると判定と見た目が合わなくなる。向きも居場所に合わせて回る。`grip` は手が持つ点（道具の向きで）、`clear` は手との行き来で置き場所の上を浮かせる高さ（m）。`shape` は `spoon`（`length` `bowl` `material`）、`book`（`size` `cover` `paper`、部品 `open` `page`）、`rod`（`length` `line` `materials`）、`mug`（`radius` `height` `body` `drink` `steam`）、`tablet`（`size` `body` `screen`）、`shell`（`size` `material`）。材質は材質表の名前か `{ color, metal, rough }` のような指定 |
| `clockFace`, `calendarFace` | 壁の時計とカレンダーの色（省ける）。GLB に `Wall_Clock` `Clock_Face`、`Calendar_Page` があれば、アプリの時刻と日付を描く |

色だけ違う部屋は `extends` で元の部屋を指し、`materials` だけを書く（`rooms/mint`）。光だけ違う部屋は `looks` の違う所を書く。

別の部屋 GLB を使うなら `glb`・`anchors`・`places`・`framing`・`walk`・`targets`・`states`・`decorations` を新しい GLB に合わせ、焼いた光（`light`）も作り直す。次の名前は起動時に検査しないので、合わないと黙って効かなくなる。

- `unbaked` の材質名
- 時計とカレンダーの部品名

`decorations` `snowCover` `photos` `keepsakes` `targetsLabel` `cloudSea` `mist` `cutaway` `worn` `touch` は省ける（`photos` は思い出パックを使うなら要る）。

### 焼いた光で描く部屋（`module` が `js/studio/room.js` のパック）

どの部屋もこの方式で描く（`rooms/diorama`）。上の約束に加えて、見た目のキーを書く。作り方は `assets/studio/README.md`。

| キー | 意味 |
|---|---|
| `materialsFile` | 材質表。`map`（`app/textures/` の名前）、`color`（面の平均色）、`rough` `normal` `sheen` `translucent` `coat`、`shell`（`grass` `shag`: 立った草や毛足）、`snow`（雪の陰影: 光の側は白く、反対側は青い）、`stroke`（線の半径 m。遠くても目で追える太さを保つ）、`fine`（針金の半径 m。1 画素より細くなる距離では、1 画素の太さのまま薄くなる。弦に使う。重なるものは、奥のフレットを先、手前の弦を後の順に表へ書く）、`soft`（座ると沈む）、`metal` `spec`（金属、映り込みの強さ）、`alpha: "clip"`（葉や房の抜き）、`twoSided`、`crystal: true`（透きとおった玉。`color` `glow` `glowColor` `glowGain` だけを使い、`unbaked` にも書く）、`glass`（窓ガラス）、`screen`（机の画面）、`spot`（光のしみ）、`fade`（縁が消える透過）、`size`（テクスチャ 1 枚の大きさ m）、`uvTexture`（部品の UV のまま貼る）、`raw`（テクスチャの色をそのまま使う）、`foil`（箔）、`vertexColor`、`shellLength`（立った毛足の長さ）、`glow` `glowColor` `glowGain`（光る組の名前、その色と強さ）、`most`（受ける光の上限。電球を囲む笠が白く飛ばず、形と色が残る） |
| `shapes` | 自作の小道具の形のファイル（パックの隣の `shapes.js`）。`export const shapes = { 名前(P, kit) { … } }`。`props.*.shape` から名前で使う。`extends` した部屋の形も使え、同じ名前は上のパック、次にキットの順で勝つ。`null` で下の形を使わない。`import` は書かない |
| `materials` | `materialsFile` の表に重ねる差分 `{ 材質: { 違うキー } }`。表にも GLB にも無い名前は起動時に止まる |
| `light` | 焼いた光の一覧 `light/light.json` |
| `looks.*.light` | `{ レイヤー: [色, 強さ] }`。書かないレイヤーは消える。焼いていない名前を書くと起動時に止まる |
| `looks.*.glow` | 光る材質の組ごとの明るさ |
| `looks.*.sky` / `film` | 空と雲海の色 `zenith` `horizon` `abyss` `cloudLit` `cloudShade` `sunGlow` と `gain` `cover` `stars`、仕上げ `exposure` `bloom` `vignette` `contrast` `saturation` `balance` `lift`。`relief`（0〜1）は雲の陰影の深さで、昼は大きく夜は小さく。`starFloor` は星を描く下の端（0 が水平、−1 が真下、既定 0）。`moor: [x, z]` は雲海のどこを眺めるかで、見え方ごとに変えると雲の並びが変わる（始めの見え方のものが効く）。`ramp: [手前, 奥]` は島の手前と奥の雲の明るさの倍率 / 露出・コントラスト・彩度・にじみ・周辺減光。にじみ（`bloom`）は画面が白く飛ぶほど明るい物のまわりにだけ出る |
| `looks.*.sunDir` / `sunLayer` | 太陽の向き `[x, y, z]` と、太陽にあたるレイヤー名 |
| `looks.*.fallColor` / `fallGain` / `screen` | 雨と雪の色と明るさ、机の画面の明るさ（`states` が `monitor` を点けたとき） |
| `looks.*.like` | 別の見え方の名前。`sky` `glow` `film` は書いた所だけがその見え方の上に重なり、`light` `sunDir` `sunLayer` は自分のものを使う。季節と天気の変え方も、その見え方のものが効く（午前と午後は `"like": "noon"` で太陽の向きだけ違う） |
| `cloudSea` | 雲海の形 `{ topY, billow, banks, thin, windDeg, streakDeg }`。`topY` は上面の高さ、`billow` は雲ひとつの大きさ（m）、`banks` は大きな塊と切れ間の強さ、`thin` は遠くを薄くする量、`windDeg` は雲の流れる向き、`streakDeg` は薄い雲（`relief` が小さいとき）が筋になって伸びる向き |
| `mist` | 島の足元を流れる雲のちぎれ `{ ring: [x, z], y, count, size: [幅, 高さ], share, deck: [x, z] }`。`deck` は床の半分の寸法で、床を見下ろす視線には掛からない。省くと出ない |
| `seasons` `weather` | `{ 季節か天気: { "*" か見え方: { light: { レイヤー: { color, scale, on } }, glow, sky, film } } }`。`on: [色, 強さ]` は、その見え方で消えているレイヤーを足す（雨の昼にランプを点ける）。天気の変え方は、その天気の割合だけ効く（曇りへ移る途中は半分など）。`sky` の色は `["#rrggbb", 混ぜる割合]`、`glow` は足す量。レイヤー名の代わりに `sun` と書くと、その見え方の `sunLayer` を指す。`sky` と `film` の数は置き換えではなく倍率で、`"*"` と見え方の両方に書けば両方が掛かる（`cover` だけは足し算） |
| `lookBySeason` | 季節ごとの `lookByHour` |
| `interior` | 映り込みを撮る位置と箱 |
| `unbaked` | 光を焼かず、その場の光で描く材質の名前（ガラス、画面、電球など） |
| `layerNeeds` | `{ レイヤー: 部品 }`。その部品が隠れているあいだ、レイヤーの光も消える（ツリーの電球） |
| `sparks` | 映り込みを撮るあいだ暗くする光の組。小さく明るい物が映り込みに点々と残るのを防ぐ |
| `fall` | 雨と雪の降る範囲 `area` と、降り込まない部屋の箱 `shelter`（どちらも `{ lo, hi }`） |
| `mistTop` | この高さ（m）より下にある物は雲に溶ける。省くと溶けない |
| `cutaway` | カメラが裏へ回ったときに外す壁 `[{ axis, beyond, nodes }]`。`x` はカメラが `beyond` より大きい側、`z` は小さい側へ出たときに外れる（壁は +x と -z の側に置く） |
| `snowCover` | `from`（積もり始める量）、`season`（`{ 季節: 量 }`、雪の天気の割合と足す）、`show`（出す部品）、`hide`（隠す部品）。芝の葉先には自動で付く |
| `steam` | 湯気の出る場所 `[{ node, at, size }]` |
| `meal` | 食事の間に減る料理。`{ node, keep, dishes, foods, order }`。`node` の焼いた形のうち `keep` の材質だけを出し、器（`dishes`: `{ shape: "plate" \| "bowl", at, scale? }`）と料理（`foods`: `{ 名前: { type, shape, at, turn? } }`）はページで描く。`type` は `level`（液面が下がる）、`pieces`（粒が 1 つずつ消える。`at` は点の一覧、`sizes` `turns` は粒ごとの値）、`cut`（端から欠ける）。料理の節点は `Meal_<名前>`（`steam` で指せる）。`order` は `[[経過割合, 料理, 残り], …]` で、食事の区間のうちその割合を過ぎると料理がその残り（`level` と `cut` は割合、`pieces` は粒の数）になる。無ければ焼いた料理をそのまま出す |
| `worn` | 身に着けて使う部品（ギター、毛布）とその位置。`armsOver: [左, 右]`（m）は、その部品を使うあいだ腕を奥行きだけ手前に描く量。短い腕が部品の縁に潜るのを防ぐ。`solid` は `touch` と同じ箱を部品の座標で並べたもの |
| `touch` | 体が触れる動かない物 `[{ at, half, round, yawDeg }]`。箱の中心と半分の大きさ（m）、`round` は上から見た角の丸み（半径と同じなら円）。触れた所の毛が寝て、影が落ちる。`props` は形から自動で加わる |
| `sink` | 材質に `soft: true` のある物が、座った体のまわりで沈む深さ（m、既定 0.05） |

## ビヘイビアパック `packs/behaviors/<id>/pack.json`

| キー | 中身 |
|---|---|
| `roles` | 役割の言葉 `{ 言葉: 意味 }`（下の「役割と行動の組み合わせ」）。ほかのパックの役割の言葉はこの中から選ぶ |
| `activities` | `[{ id, label, soon, endLabel?, at, pose \| ways, roomState?, close?, away? }]`。`at` と `pose` は、やり方が 1 つの活動の書き方。`ways` は下の「役割と行動の組み合わせ」。`label` は「いま」の文で、文字列か `[{ text, when }, …, 文]`（条件が合う最初のもの）。`soon` は「つぎ」に出す文。`endLabel` はこの活動が終わるときの「つぎ」の文（お出かけの「帰宅」など）。`close` は近接の角度 `{ azimuthDeg, elevationDeg }` か、`when` 付きの一覧。`away: true` の活動は、着くと姿を消し（お出かけ）、終わると戻って `reactions.leave` のひとことを言う。その間はタップに反応しない。居場所は書かない（`at` の役割を持つ居場所から選ばれる） |
| `day` | 1 日の過ごし方（下の「1 日の予定」） |
| `screen` | 机の画面に出る会話 `{ chat: [{ from: "me" \| "friend", text }] }`（4 つまで） |
| `idle` | 呼吸の上下の揺れ `[{ type: "bob", amplitude, speed }]` |
| `motion.clips` | 動き `{ 名前: { length 秒 \| loop: true, fade 秒, tracks: { チャンネル: 数値 \| [[秒, 値], …] \| { base, waves: [[振幅, rad/秒, 位相]] } } } }`。キーの間はなめらかにつなぎ、両端で止まる。動作（`loop` でないもの）は `fade` で溶け込み、溶け出す。動作が腕だけを動かし、その先の部品（`rig.parts.*.with` で腕につながる肘）を書かないとき、肘は伸びた姿勢に戻る。道具を持ち続ける動作は `keep`、その間の仕草は `with` `marks` を書く（下の「道具を持ち続ける」） |
| `motion.activities` | 活動ごとの動き `{ 活動 ID: { loop, gaze?: [x, y], sway?: 揺れの倍率, twitch?: 耳や腕のぴくっとする動きの倍率（0 で止める）, actions?: { every: [最短, 最長] 秒, pick: [[動き, 重み, 条件?]] }, linger?: 道具を持ち続ける動作（下の「道具を持ち続ける」）, layers?: ほかの仕草の下で続く動き（下の「仕草を重ねる」） } }`。全活動に要る |
| `motion.random` | どの活動でもときどき出る動き（首かしげ・伸び・あくびなど）。`every`、`pick`、`skip`（出さない活動） |
| `motion.micro` | 小さな動き。`blink`（間隔・長さ・二度まばたきの割合）、`gaze`（視線を移す間隔・幅・こちらを見る割合）、`sway`（体の揺れの角度と周期）、`twitch`（キャラクターの `rig.twitch` を動かす間隔・大きさ・長さ） |
| `motion.walk` | 歩き方。速さ m/秒、歩数/秒、加速と減速の秒、向きを変える速さ、脚と腕の振り、左右の揺れ、ひねり、弾み、着地の沈み、`lift`（省ける。前へ運ぶ足を床から上げる高さ m）、`run`（省ける。走り方。歩きと違う値だけを書き、ほかに `lean` 前へ傾ける角度 rad、`min` これより短い道のりは歩く m、`odds` 走る場面 `[{ when?, chance }]` の、行き先の活動で見て最初に合ったもの。寝ている姿勢から出るときと寄り道では走らない）、`hop`（椅子やベッドへの上り下りの秒・高さ・沈み、`settle` 縁から横になる秒）。`join`（省ける）があると、座る席を離れる・着く動きが歩きとつながる（目・頭・背中の順に向き、止まらずに歩き出し、歩きながら腰を下ろす）。`lead`（頭と目が体より先に向く秒）、`turnRate`（体を回す速さ rad/秒）、`slide`（席から滑り降りる・腰を下ろす秒）、`lean`（前かがみの量 rad）、`headTurn`（行き先を見る首の角度の上限 rad）。席の近くに降りて残りを歩く。ただし回らない席で、立つ点へ向かう道の脇に部屋の物（肘掛けなど）がある席は、立つ点で降りて立つ点から腰を下ろす。無ければ `hop` と向き直りで上り下りする |
| `reactions.character` | キャラクターをタップしたとき `[{ when?, clip?, lines }]`。条件が合う最初のもの。`clip` は 1 つか、選ぶ候補の一覧 |
| `reactions.targets` | 家具をタップしたとき `{ ルームの target ID \| "*": 反応 か [反応, …] }`、反応は `{ when?, clip?, lines }`。`when` が成り立つ最初の反応を使う。順番は「`when` のある `"*"`」→「その家具の反応」→「`when` のない `"*"`」。寝ている間の家具タップのように、どの家具でも同じ反応にしたいときは `"*"` に `when` を付ける。`clip` にループは書けない（起動時に止まる） |
| `motion.props` | 道具の持ち手 `{ 持ち手: { role, hand: 手 \| "both", held: [x, y, z] 度, parts? } }`。`role` の役割を持つルームの道具を、その場所で持つ。`parts` はクリップが書く部品のチャンネル（本の `open` `page`。タブレットのように部品の無い道具では動かない）。`held` は持ったときの向きで、腕ではなく体に対して決める（腕は伸ばした棒なので、手を伸ばすときと上げるときで大きく回り、道具が傾いてしまう） |
| `motion.errands` | 寄り道 `{ 名前: { at, pose, clip, loop?, close? } }`。活動の場所を離れて、`at` の役割を持つ居場所（複数あれば今いない所から 1 つ）まで歩き、`pose`（kind `stand`）で `clip` を一度して戻る。`loop` はその間のループ。`close` はそこでの近接の角度（近接中はカメラがついていく）。活動の `actions.pick` に動きと同じように名前で入れるか、`memories.visit.errand` に書く。道具を持って行く寄り道は「道具を持って行く寄り道 `carry`」 |
| `memories` | 思い出の出し方（下の「思い出」）。`fit`、`talk`、`visit`、`gestures`、`tap` |
| `day.choices.*.weather` | 天気の好み `{ 天気: 点数 }`（下の「1 日の予定」） |
| `day.choices.*.weatherChance` | 天気でその活動のある日の割合を変える `{ 天気: 倍率 }` |
| `reactions.arrive` | 歩いて着いたときのひとこと `{ 活動 ID: { chance, lines } }` |
| `reactions.leave` | その活動を離れるときのひとこと（同じ形）。`away` の活動から戻ったときに使う |
| `reactions.actions` | 動作をしたときのひとこと `{ 動き: { chance, lines } }`。活動の動作・ランダムな動作・寄り道のクリップで出る（タップの反応では出ない） |
| `reactions.bubbleSeconds` | セリフを出しておく秒 |
| `moods` | 気分と一時的な気分の素（`default` `moods` `buffs` `weatherBuffs` `activityBuffs` `eventBuffs`）。条件の `mood` `buffs` が見る |
| `interactions` | タップで選べる行動 `character`、`targets`（家具の ID か `"*"`）、眠っている間の `asleep`（`mumble` `wake`） |
| `autonomy` | 予定の合間に自分から始める行動 `intervalMin`（分の範囲）、`protected`（割り込まない活動）、`repeatFactor`、`choices`（`activity` `way` `weight` `when` `moodBoost` `weatherBoost`） |

セリフは `"文"` か `{ "text": 文, "when": 条件 }`。同じ相手に同じセリフを続けては出さない。天気・季節・日付のセリフは `when` に `weather` `season` `dates` を書く（「雨の音、落ち着くね」は `{ "weather": ["rain"] }`）。

道具を持つ動作は、クリップの `<道具>.hold` を 0 から 1 に上げて手に取り、0 に戻して置く。手に取る瞬間に手が道具の `grip` の近くにあるよう、`tracks` の腕の値を合わせて書く。

### 首と背中がついていく `follow`

```json
"follow": { "free": 0.18, "head": 0.32, "spine": 0.14, "lag": [0.3, 0.6] }
```

- `motion.follow` に書く。視線が `free`（rad）を超えた分を、首が `head`（rad）まで、さらに超えた分を背中が `spine`（rad）まで受け持つ。`lag` は首と背中の遅れ（秒）
- `loop` の動作に `"follow"` を書くと、その動作の間にどこまでついていくかが決まる。`"body"`（首と背中）、`"head"`（首だけ。書かないとき）、`"none"`（目だけ）。手が机や楽器にある動作は `"head"`、顔を物に合わせている動作（望遠鏡など）は `"none"` にする
- 道具を持っている間は首の左右だけ、道具を取る・戻す・口へ運ぶ間は目だけになる
- キャラクターの `rig.bends` に `head` と `spine` が無いと働かない。止めるには `"follow": null`

### 仕草を重ねる `flow` と `layers`

```json
"flow": { "over": 0.4, "next": 0.35, "settle": { "head": 0.06, "spine": 0.04, "legs": 0.1 } }
```

- `motion.flow` に書く。`over` は仕草の横にもう 1 つを重ねる割合、`next` は終わる前に次を始める割合（続くのは 2 つまで）、`settle` は仕草のあとに戻る姿勢が変わる幅（rad）。止めるには `"flow": null`
- 重ねる仕草は、その活動の `actions.pick` と `motion.random.pick` から選ぶ。書き足すものは無い
- 腕（ひじを含む）・脚・まぶた（`eyes.*`）・口（`mouth.*`）・道具は、同時に 1 つの動作だけが使う。同じ向きの `body.*` を使う動作どうしと、合わせて 0.3 rad より傾く動作どうしも重ねない
- `loop` の `follow` が `"body"` でない間は、腕・体・背中を使わない仕草だけを重ねる。`"none"` の間と、道具を取る・戻す間は重ねない

```json
"layers": [{ "clip": "hum", "weight": 1, "for": [14, 28], "rest": [20, 45] }]
```

- `motion.activities.<ID>` か `ways[].motion` に書く。`clip` は `"loop": true` の動作（道具は動かせない）、`for` は続ける秒、`rest` は休む秒、`when?` は条件
- 仕草の下で続く。仕草が同じ部分（口など）を使う間は、その部分だけ譲る。首や体の傾きは足される
- 歌う・鼻歌・拍子を取る・うとうとは、これで作る。体操やダンスは、腕と脚を `loop` に、口や首を `layers` に分ける

### 道具を持ち続ける `linger`

本やカップを一度手に取ったら数分持ち続け、その間に小さな仕草を重ね、活動を終えるときに置く。活動の `motion.activities.<ID>` か、やり方の `ways[].motion` に書く。

```json
"linger": [{ "clip": "read", "weight": 1, "for": [180, 360], "every": [10, 25], "rest": [30, 60],
             "pick": [["turnPage", 4], ["tilt", 1], ["nod", 1], ["lookUp", 2]] }]
```

| 項目 | 内容 |
|---|---|
| `clip` | 取って置くまでを 1 本にした動作。`motion.clips` のほうに `keep` が要る。同じ動作を `actions.pick` に入れない（休みの間にまた取ってしまう） |
| `weight` | 一覧に 2 つ以上あるときの選ばれやすさ。休むたびに選び直す |
| `for` | 持ち続ける秒 `[最短, 最長]` |
| `every` | 仕草と仕草の間の秒 |
| `rest` | 置いてから次に取るまでの秒。この間は `actions` の動作が出る |
| `pick` | 持っている間の仕草 `[[動き, 重み, 条件?]]`。道具を取る動作は書けない。`carry` のある寄り道の名前も書ける |

`motion.clips` の側に書くもの:

- `keep: [a, b]`（持ち続ける動作）: `a` 秒で止まり、置くときは `b` 秒の姿勢へ移って最後まで進む。`a` から `b` は `<道具>.hold` がずっと 1 で、取り終わりと置き始めから 0.3 秒以上離す。`linger` 以外から呼ぶと、止まらずに通して動く
- `with: "<持ち手>"`（仕草）: 道具を持っている腕や道具そのものを動かす仕草に付ける。始まりと終わりの値を同じにする。値は最初の値からのずれとして、持っている姿勢に重なる。`<道具>.hold` は書けない。`with` のない仕草は、頭・体・目・空いている手だけを動かす
- `marks: { 名前: 秒 }`（仕草）: その時刻を通った回数を数える。`__museMotion.linger().marks` で読める（食事の `bite` はひと口の数）

持っている間に行き先が変わったり寄り道（`carry` のないもの）が決まったりすると、先に道具を置く。持っている間のタップには、道具を持つ腕を動かさない仕草で応える。取る途中と置く途中のタップは、セリフと視線だけ。居場所に道具がない項目は外れ、全部外れればその活動は `actions` だけで動く。

### 道具を持って行く寄り道 `carry`

お茶の途中で、カップを持ったまま窓辺へ行き、外を見ながら飲んで、席に戻る。`motion.errands` に書き、その道具を持ち続ける `linger` の `pick` に名前を入れる。

```json
"teaWindow": { "at": ["gaze"], "pose": "stand", "carry": "cup", "back": 0.28, "loop": "gazeOut",
               "stay": [20, 32], "first": [1.5, 2.5], "every": [3, 6], "pick": [["sip", 4], ["savor", 2]] }
```

| 項目 | 内容 |
|---|---|
| `carry` | 持って行く道具（`motion.props` の持ち手の名前）。片手で持つものか、`single` のある両手持ちのもの。`clip` の代わりに書く |
| `stow` | 歩く間、道具をしまっておく動き（省ける。両手で持つものには要る）。下の「両手の道具を片手で抱える」 |
| `back` | 居場所から何 m 下がって立つか（省くと 0）。前に出した道具が窓台などに当たらないようにする |
| `stay` | 行った先にいる秒 `[最短, 最長]` |
| `every` / `first` | 仕草と仕草の間の秒 / 着いてから最初の仕草までの秒（省くと `every`） |
| `pick` | 行った先での仕草。決まりは `linger` の `pick` と同じ |

- 道具は、いつも取った場所に戻って置く。途中で次の活動が決まっても、先に戻って置いてから向かう
- 持って歩く間は、持つ腕を振らず、体の揺れを小さくし、立つ・座るをゆっくりにする
- `linger` の `pick` 以外（`random.pick` `actions.pick` `memories.visit`）には書けない（起動時に止まる）
- 頻度は `linger` の `pick` の重みで決める。`everyday` のお茶では 0.12 で、1 回のお茶に 1 度ほど

**両手の道具を片手で抱える**: 本は、閉じて片腕で胸に抱えて歩き、着いた先で開いて読む（`everyday` の `readWindow` と `tuckBook`）。

```json
"props": { "book": { "role": "read", "hand": "both", "held": [-70, 0, 0],
                     "single": { "hand": "L", "held": [83, 0, -8], "grip": [0.03, 0.08, 0.03] } } }
"clips": { "tuckBook": { "length": 4.4, "with": "book", "stow": 2.2, "tracks": { "book.single": [[0, 0], [0.95, 0], [1.65, 1], …], … } } }
```

- `single`: 1 つの手だけで持つときの、手・胸に対する向き（度）・道具の中心から手までの長さ（m）。`<道具>.single` が 0 → 1 で両手の持ち方から移る
- `stow`: その秒で止まり、着いたら続きを再生する。始まりは持ち続ける動作の `keep` の姿勢、終わりは始まりと同じ値にする。止まる時点で `<道具>.single` は 1
- 空いた腕は、歩くとき普通に振れる
- 持ち続ける動作の腕を自分の行動パックで書き直しても、抱えた姿勢は `stow` の動きに書いたとおりになる

## 役割と行動の組み合わせ

行動は家具や道具の名前ではなく、「できること」（役割）で決まる。部屋の中身を差し替えても、役割を付け直せば同じ行動が使える。

| 置く場所 | 中身 |
|---|---|
| ビヘイビア `roles` | 役割の言葉の一覧（`everyday`: `sleep` 寝られる、`eat` 食べられる、`drink` 飲める、`read` 読める、`rest` くつろげる、`work` 作業できる、`sound` 音を出せる、`gaze` ながめられる、`stars` 星を見られる、`play` 遊べる、`tidy` 片付けられる、`clean` 掃除できる、`fish` 釣りができる、`out` 出かけられる、`memories` 思い出を見られる、`peek` のぞける、`shelf` 高い棚がある、`surface` 手元に台がある、`pictures` 写真が飾ってある、`guitar` ギターを弾ける、`cozy` 毛布にくるまれる、`note` ノートに書ける） |
| ルーム `roles.places` | 居場所ごとに、姿勢の種類（`seat` `lie` `stand`）でできること。`name` は表示文の `{place}` に入る名前。`close` は姿勢の種類ごとの近接の角度。`closeFor`（`{ やり方: { azimuthDeg, elevationDeg } }`）はやり方ごとの角度で、ほかのどれよりも優先する。`arms`（`{ やり方: { "armL.lift": 値, … } }`）は、その居場所でそのやり方をしているあいだの腕の置き方で、動きの腕の軌道に代わる（机に手を置く、望遠鏡に手を添える）。`eyes.wink` も書ける（覗くときに片目を閉じる） |
| ルーム `roles.props` | 道具ごとの役割（`can`）と、手が届く居場所（`near`） |
| ルーム `props.*.on` | 居場所に対する道具の置き場所（その居場所にいるキャラクターから見た右・上・前） |
| キャラクター `reach` | 姿勢の種類ごとの手の届き方。腕の上げ方（`lift`）と開き方（`out`）、体の前傾（`pitch`）とひねり（`yaw`）、そのとき手が来る点（居場所から見た右・上・前）。名前は方向で付ける（`jolly`: 座って `front` `right` `left`、立って `low` `front` `mid` `high`）。`tolerance` は、置き場所と手の点がこの距離以内なら届くとみなす幅 |
| ビヘイビア `activities[].ways` | 活動のやり方。役割、道具、好み、条件、動き、セリフを組み合わせる（下の表） |

活動のやり方 `ways: [{ … }]`:

| キー | 中身 |
|---|---|
| `id` | やり方の名前（活動の中で 1 つ） |
| `label` | 「いま」の文（無ければ活動の文）。`{place}` は居場所の `name` に置き換わる |
| `pose` | 姿勢（キャラクター `poses`）。姿勢の種類で、居場所のどの役割を見るかが決まる |
| `at` | 要る役割。居場所がその姿勢の種類で全部を持つときだけ選べる |
| `uses` | 要る道具の持ち手（`motion.props`）。その居場所の近くに、役割の合う道具があり、手が届くときだけ選べる |
| `like` | 性格の好み（重み、既定 1） |
| `prefer` | `[{ when: 条件, times: 倍率 }]`。始まるときに条件が成り立てば、重みに倍率をかける（時刻・天気・季節・日付・内部状態。`times: 0` でその条件では選ばない） |
| `motion` | 活動の `motion.activities` に重ねる動き（`loop` `gaze` `sway` `actions` `linger` `layers`）。持てない道具を使う動作は、その居場所では外れる |
| `arrive` | 着いたときのひとこと（`reactions.arrive` の代わり） |
| `tap` | キャラクターをタップしたときの反応 `{ clip?, lines }`（昼寝の寝言など） |
| `effects` | 内部状態への影響（活動の `effects` に足す） |
| `close` | 近接の角度（居場所の `closeFor` が先。無ければ居場所の `close`、それも無ければ活動の `close`） |

コア（`js/core/roles.js`）は起動時に、やり方ごとに居場所を探す。

- 役割が全部そろう居場所それぞれが、1 つの選択肢になる。椅子がソファに変わっても、ソファに `seat: ["read"]` を付ければ「座って読む」が使える。本がタブレットに変わっても、タブレットに `can: ["read"]` を付ければ「読む」が残る。
- 道具は持ち運ばない。窓辺で読むには、窓辺の近くに読める道具が要る。
- `on` で置いた道具は、キャラクター `reach` のうち、手の点が置き場所にいちばん近い届き方で取る。`tolerance` より遠ければ、その居場所ではそのやり方を選ばない（`__museRoles.unreached()` に理由が出る）。家具を動かしたら、居場所の基準（座る位置・向き、立つ点・向き）と置き場所を合わせれば、同じ行動がそのまま使える。
- 道具を持つクリップは 1 つのまま、手に取るときと置くときだけ、届き方の姿勢へ曲げる（`js/core/reach.js`）。テーブルのように `at` で置いた道具は、クリップを書いたとおりに取る。
- 手と道具は数 cm ずれることがある。見ていて手に取ったと読めることを優先し、置き場所ごとに姿勢を詰めることはしない。
- 選べる居場所が 1 つも無い活動は予定に入れない。`must` `after` `requires` にある活動なら起動時に止まる。役割の言葉の書き間違い、無い居場所や道具の名前、道具の置き場所の下に面が無いことも、起動時に止まる。

1 日の予定は活動を選んだあと、その活動のやり方を `like` × `prefer` の重みで、活動ごとの別の乱数で選ぶ（やり方が 1 つなら乱数を使わない）。同じ場所に `stayMax` を超えていそうなら、ほかの場所のやり方を選ぶ。

### AI で新しい行動を足すとき

新しい行動は、既にある動き（`motion.clips`）を組み合わせたやり方として、活動の `ways` に 1 つ足す。足すのは JSON だけで、コアは変えない。

```json
{
  "id": "windowTea",
  "label": "{place}で温かいお茶",
  "pose": "stand",
  "at": ["drink"],
  "uses": ["cup"],
  "like": 0.6,
  "prefer": [{ "when": { "weather": ["snow"] }, "times": 2 }, { "when": { "hours": [22, 6] }, "times": 0 }],
  "motion": {
    "loop": "gazeOut", "gaze": [0, 0.3],
    "actions": { "every": [8, 15], "pick": [["nod", 1]] },
    "linger": [{ "clip": "holdCup", "weight": 1, "for": [90, 180], "every": [8, 18], "rest": [20, 50], "pick": [["sip", 3], ["nod", 1]] }]
  },
  "arrive": { "chance": 0.6, "lines": ["雪を見ながら、ひと息"] }
}
```

- 動きは `motion.clips` にある名前だけを使う。新しい形の動きが要るなら、先に `motion.clips` に足す（道具を持つなら `<持ち手>.hold` を 0→1→0 で書く）。道具を持つやり方は、`actions` ではなく `linger` に書く。`actions` に入れると、取っては置くのを繰り返す。
- 役割は `roles` にある言葉だけを使う。新しい言葉が要るなら `roles` に足し、それを持つ居場所か道具をルームパックに書く。
- 条件は時刻・天気・季節・日付・内部状態だけ（`prefer` に画面や活動の条件は書けない）。
- セリフはそのやり方の `arrive` `tap`、動作のひとことは `reactions.actions` に書く。
- 生成した JSON は、入れる前に記録として残し、`?instance=` で開いて起動時の検査を通す。どこで選ばれるかは `__museRoles.ways()`、選ばれない理由は `__museRoles.unreached()` で見られる。

## 1 日の予定 `day`

コア（`js/core/life.js`）は、日付とビヘイビアパックの ID から決まる乱数で、その日の予定を 0:00 から 24:00 まで `slot` 分刻みで組む。同じ日なら何度開いても同じ予定になり、「いま」「つぎ」とタブのプレビューもそれに従う。日が違えば同じ時刻でも違う活動になる。

各刻みで、まず `must`（その時間帯はこの活動だけ。`everyday` は 23:00〜6:00、`late-riser` は 23:55〜8:30 の睡眠）を見る。なければ、時間帯（`window`）に入っていて条件を満たす候補から、点数がいちばん高いものを選ぶ。

点数 = `base` + Σ（`wants` の重み × 内部状態の値）+ Σ（`weather` の点数 × その時刻の天気の割合）+ `noise` × 乱数

内部状態（`needs`）は 0:00 に `start` の値で始まり、1 時間に `perHour` ずつ増える。活動中は、その活動の `effects` が加わる（食事で空腹が下がる、など）。値は 0〜1 に収まる。選んだ活動は `length` の範囲の長さか、`until` の範囲の時刻まで続く。

| キー | 中身 |
|---|---|
| `slot` | 刻みの分 |
| `noise` | 点数に足す乱数の幅。0 なら毎日同じ予定 |
| `stayMax` | 同じ場所・姿勢に続けていられる分。超えると、そこでの候補は選ばれにくくなる（`must` と `due` は別）。同じ席に 1 日中座りっぱなしにしないため |
| `needs` | `{ 名前: { start, perHour } }` |
| `must` | `[{ activity, window }]`。0:00 にどれか 1 つが当たること |
| `choices` | `{ 活動 ID: { window, length \| until, base?, wants?, effects?, once?, due?, chance?, after?, requires?, when? } }`。全活動に要る。`once` は 1 日 1 回まで。`due` はその時刻までにまだなら、そこから必ず行う（食事のリズム）。`chance` はその活動がある日の割合（お出かけの日など）。`weatherChance` は `chance` に掛ける天気ごとの倍率で、その活動の時間帯の始めの天気で決まる（お出かけは、雨の朝には点数を下げても他に候補が少なく選ばれてしまうので、ある日そのものを減らす）。`weather` は天気の好み（`everyday` は雨の日が `relax` `pc` `rest` `read`、晴れが `outing` `fishing` `window`、雪が `window` `read` `rest` に点を足す）。`after` は直前の活動、`requires` はその日すでに済んだ活動。`when` は条件（`portrait` `activities` `needs` は使えない） |

予定はデータなので、`late-riser` のように `day` を書き換えるだけで、好み・頻度・起きる時刻・食事の時刻が変わる。

この予定の上に、ビヘイビア `interactions` で選んだ行動と `autonomy` の自発行動が一時的に割り込む。

## 条件（アクセサリー規則とホーム構図）

書いたキーがすべて合うときに成り立つ。`{}` は常に成り立ち、`false` は常に成り立たない。`needs` 以外のキーはアクセサリー規則でもホーム構図でも使える。表にないキーや形の違う値（`"activities": "pc"` など）は、起動時に止まる。

| キー | 意味 |
|---|---|
| `dayParity` | `"even"` / `"odd"`（日付。`?day=` で差し替え可） |
| `hours` | `[開始, 終了)`。開始 > 終了なら日をまたぐ |
| `activities` | 活動 ID の一覧 |
| `ways` | 活動のやり方の `id` の一覧 |
| `weekdays` | 0（日）〜 6（土） |
| `portrait` | 縦画面か |
| `needs` | `{ 内部状態: [下限, 上限] }`。いまの値がその範囲にあるか（セリフと反応で使う） |
| `season` | 季節の一覧 |
| `weather` | 天気の一覧（いちばん割合の大きい天気） |
| `dates` | `["MM-DD", "MM-DD"]`。始め > 終わりなら年をまたぐ |
| `mood` | 今の気分の ID の一覧（`moods.moods`） |
| `buffs` | 気分の素の ID の一覧。どれかが効いていれば成り立つ（`moods.buffs`） |

例（`jolly`）: サングラス `{ "dayParity": "even", "hours": [9, 17], "weather": ["sunny", "cloudy"] }`、ヘッドフォン `{ "activities": ["pc", "relax"], "ways": ["pc", "music"] }`。

## 季節と天気

季節と天気を決めるのはコアの `js/core/weather.js` だけ。部屋の見た目（ルームパック）、1 日の予定とセリフ（ビヘイビアパック）、天気表示は、その結果 `{ season, kind, sunny, cloudy, rain, snow }`（`kind` はいちばん大きい天気、4 つの割合の和は 1）だけを受け取る。天気をどう決めたかは知らない。

`realWeather` に `lat` `lon` が無ければ、天気は日付から決まる疑似天気で、外のサービスは使わない。

- 季節は `climate.seasons`（`["MM-DD", 季節]` を日付順に）で決まる
- その日の天気は、日付だけから決まる乱数で `climate.odds[季節]` の重みから選ぶ。同じ日なら何度開いても、どの Muse でも同じ
- `climate.change` の割合の日は、`climate.changeAt` の時刻の間のどこかで別の天気に変わる
- 変わるときは `climate.ease` 分かけてなめらかに移る。晴れ・雨・雪の間は曇りを通る（晴れからいきなり雨にはならない）
- 0:00 は前の日の終わりの天気から始まり、その日の天気へ移る。前の日の天気がその季節にないもの（冬の最後の雪のあとの 3/1）なら、曇りから始まる

ルームパックは、季節の変え方を全部、天気の変え方を割合の分だけ、時間帯の見え方に重ねる。天気の割合は時刻とともに少しずつ動くので、部屋の空と光も少しずつ変わる（タブで時刻を飛ばしたときはその時刻の見え方になる）。

### 現実の天気へ切り替えるとき

インスタンスに `"realWeather": { "lat": 緯度, "lon": 経度 }` を書く（`climate` も要る。市区町村の粒度でよい）。`js/core/real-weather.js` が起動時に Open-Meteo から今日と明日の時間ごとの予報を取り、晴れ・くもり・雨・雪のどれかに直して使う。

- 予報は部屋のファイルと並行して取る。取った予報は `localStorage` に置き、同じ日・同じ場所なら 3 時間は取り直さない。取り直しに失敗したら、その日の前の予報を使う
- 季節は `climate.seasons` で決まる
- 予報に無い日は疑似天気になる
- 取得に失敗したら全部疑似天気になり、天気表示に「疑似天気」と出る

別の元を使うなら、`weather.js` の `makeWeather(climate)` と同じ形 `{ season(date), day(date), at(date, minute) }` を返すものを作り、`main.js` で差し替える。1 日の予定はその日の 0:00 に 1 日分を組むので、`at()` はその日の残りの時刻にも答えられること。同じ日に同じ答えを返すこと。

## 思い出

その日に壁に飾る写真と、思い出す思い出を選ぶのはコアの `js/core/memory.js` だけ。思い出の中身は思い出パック、思い出す場面と頻度と動きはビヘイビアパック、ボードの場所と見た目はルームパックにある。

- 壁の写真は、その日（`?date=` ならその日）までの思い出から、ボードの写真の数（`diorama` は 5 枚）まで選ぶ。同じ日の思い出は思い出パックに書いた順。日付が未来の思い出はまだ飾らない。選び方: 枚数より多い思い出があるときは最後の 1 枠が**季節の飾り直し枠**になり、4 枠より古い思い出のうち `fits.season` か `fits.dates` が今の季節・日付に合う最新のものを飾る（合うものがなければ 5 番目に新しいものを飾る）。同じ日は同じ 5 枚になる
- 写真をタップすると、写真の上に日付・場所・日記の言葉の札が 8 秒出る（ほかをタップすると消える）。キャラクターはその写真のほうを向き、その思い出のひとことを言う。寝ている間（`tap.skip`）とお出かけ中は札だけ出る
- `talk.activities` の活動の間、`talk.every` 秒ごとに `talk.chance` の割合で、壁の思い出のひとことを言う。ほかのセリフが出ている間と、前のセリフから `talk.quiet` 秒の間は言わない
- `visit.activities` の活動の間、`visit.every` 秒ごとに `visit.chance` の割合で、ボードの前へ歩いて行き（寄り道 `visit.errand`）、写真を 1 枚見上げてひとことを言い、寄り道の動きとその思い出の `moves` をして、元の場所へ戻る
- どの思い出を思い出すかは、`fits` の条件（時刻・天気・季節・活動など）が今に合う思い出ほど `fit` 倍選ばれやすい。ひとことは `when` が合うものから選び、同じ思い出で同じひとことを続けない
- 思い出に使う乱数はほかの動きと別なので、思い出パックの有無で、ほかの動きは変わらない

| ビヘイビア `memories` のキー | 中身 | `everyday` の値 |
|---|---|---|
| `fit` | 今に合う思い出の選ばれやすさ（倍） | 4 |
| `talk` | `{ activities, every: [最短, 最長] 秒, chance, quiet 秒 }` | `window` `read` `relax` `rest`、120〜240 秒ごとに 30%、前のセリフから 20 秒 |
| `visit` | `{ errand, activities, every, chance }` | `photos`、`window` `relax` `rest`、300〜600 秒ごとに 25% |
| `gestures` | 思い出パックの `moves` が使う名前と、その動き（`motion.clips`） | `shade`→`shadeEyes`、`shiver`、`cast`→`castMime`、`sway`、`nod`、`smile`→`shy`、`point`、`stretch` |
| `tap` | `{ clip?, skip? }` 写真をタップしたときの動きと、答えない活動 | `tilt`、`sleep` は答えない |

### 思い出パック `packs/memories/<id>/pack.json`

```json
{
 "id": "sample-diary",
 "memories": [
  {
   "id": "maple",
   "date": "2026-11-14",
   "place": "ドアのそば",
   "text": "もみじがまっ赤になった。きのうより赤い、と毎日思う。",
   "photo": "photos/maple.jpg",
   "fits": { "season": ["autumn"] },
   "lines": ["もみじ、日ごとに赤くなったよね", { "text": "秋の色、いいなぁ", "when": { "season": ["autumn"] } }],
   "moves": ["point", ["point", "nod"]]
  }
 ]
}
```

| キー | 中身 |
|---|---|
| `id` | 思い出の名前（パックの中で一つ） |
| `date` | 日記の日 `"YYYY-MM-DD"`。札に出し、飾る順と、いつから飾るかを決める |
| `place` | 場所（札の見出し） |
| `text` | 日記の言葉（札の本文） |
| `photo` | 写真のファイル（pack.json からの相対パス）。読み込めない写真は、起動時なら読み込み失敗、日付が変わったときなら「表示を更新できませんでした」になる |
| `lines` | その思い出のひとこと。文字列か `{ text, when }`（`when` は下の「条件」） |
| `fits` | 思い出しやすい場面。条件か条件の一覧（どれか 1 つが合えばよい）。省くといつも同じ選ばれやすさ。`season` か `dates` があれば、**季節の飾り直し枠**にも使われる（`hours`・`weather` は飾り直し枠の判定には使わない） |
| `moves` | 写真の前でする動き。一覧から 1 つを選ぶ。一覧の中の一覧は順にする（`["point", "nod"]` は指さしてからうなずく）。名前はビヘイビア `memories.gestures` のもの |

`sample-diary` の思い出は 12 個（お正月から冬のツリーまで）。写真は `photos/` の 480×360 の JPEG。

### 写真を実写真へ差し替える

差し替えるには次のどちらか。

- 同じ名前のファイルで `photos/` の中を置き換える
- 新しいファイルを `photos/` に置き、その思い出の `photo` を書き換える

形式は JPEG か PNG（ブラウザが読めるもの）。写真は 4:3 の枠に引き伸ばして貼るので、4:3 に切り抜いておく。壁では 1 枚が数十ピクセルなので、長い辺 640 ピクセルあれば足りる（大きいと読み込みが遅くなる）。写真はパッケージの中に置く（外の URL は読まない。`img-src 'self'`）。

### 毎晩の日記から思い出を足すとき

AI で作る仕組みはない。日記や写真日記から作ったものを、思い出パックへ次の形で足せばよい（コードの変更は要らない）。

- **新しい思い出**: `memories` に 1 項目を足し、写真を `photos/` に置く。`date` が新しいものから飾られるので、足した翌日からは壁の 5 枚が 1 枚ずつ入れ替わる。古い思い出は消さなくてよい（`fits.season` か `fits.dates` があれば、季節の飾り直し枠に再び現れることがある。どちらもなければ壁から外れた後は話にも出なくなる）
- **新しいひとこと**: その思い出の `lines` に足す。季節・天気・時刻に合わせるなら `when` を付ける（例: `{ "text": "…", "when": { "weather": ["rain"] } }`）
- **新しい小さな行動**: その思い出の `moves` に、`memories.gestures` の名前の組み合わせを足す（例: `["shade", "nod"]`）。動きそのもの（腕の角度など）を新しく作るときだけ、ビヘイビア `motion.clips` に足して `gestures` に名前を付ける
- **思い出しやすさ**: `fits` に条件を足す

足したものは起動時に確かめる。日付の形、写真のパス（パックの外を指すもの）、`lines` の形、条件のキー、`moves` の名前が違うと、読み込みが止まってどこが違うかを出す。

### 記念の品 `keepsakes`（思い出パックの追加キー）

思い出パックの中の `keepsakes` 配列。棚に飾るカードを定義する。

| キー | 中身 |
|---|---|
| `id` | 品の名前（パックの中で一つ） |
| `name` | 品の名前（タップ札の見出し） |
| `date` | 受け取った日 `"YYYY-MM-DD"`。未来の日付は飾られない |
| `text` | タップ札の説明文 |
| `icon` | 写真がないときに出す絵文字 |
| `photo` | 写真のファイル（pack.json からの相対パス）。`icon` より優先 |
| `when` | 飾る条件（省くとつねに飾る）。`dates` による期間指定が主な用途 |
| `lines` | タップしたときのひとこと。文字列か `{ text, when }` |
| `moves` | タップしたときにする動き。名前はビヘイビア `memories.gestures` のもの |

`photo` と `icon` はどちらか一方が必要。棚の枠（`diorama` は 3 枠）を超えた分は、`date` が新しいものを優先して飾る。

条件（`when`）のキーは思い出の `fits` と同じ。棚の品は `dates` による期間指定が主な用途。

ノード名は `Keepsake_0`、`Keepsake_1`、`Keepsake_2`（棚の枠数ぶん）。ルームパックの `targets.keepsakes` と `keepsakes.names.slot` で命名する。

#### 記念の品の追加手順

1. `keepsakes` 配列に 1 項目を足す
2. 写真があれば `photos/` に置く
3. 検証: `node scripts/verify_memory.mjs app/packs/memories/<id>/pack.json`
4. 手元ではページを開き直す。公開した部屋へは `SETUP.md` の 8 のとおりデプロイする

## パックの作り方

1. 既存のパックのフォルダを複製して、`id` を変える。
2. GLB を差し替えるなら、`names` を GLB の部品名に合わせる（`assets/studio/README.md` の手順で作った GLB は、`jolly` の値のままでよい）。
3. `instances/<名前>.json` を作り、`packs` に 3 つの pack.json を指す（思い出を使うなら `memory` も）。
4. 違いが少ないパックは `"extends": "../<元>/pack.json"` と違うキーだけを書く（例: `characters/mint`）。受け継いだ `glb` `materialsFile` `light` `module` は、元のパックの場所から読む。表はキーごとに重ね、ほかの値は置き換え、`null` はキーを消す。一覧に足す・外すのは次の「パックの重ね方」。
   キットの行動の見本には `"preset": true` が付いている（`scripts/update_room.mjs` が替えるもの）。見本から来た項目のうち、この体や部屋に無い姿勢・関節・家具・場所を指すものは、読み込むときに外す（`core/preset.js`）。自分のパックに書いた分は外さず、起動時に止まる。自分のパックには付けない。

### パックの重ね方

`X` は一覧を丸ごと置き換え、`X-` は書いた名前の項目を外し、`X+` は同じ名前の項目に重ねるか、無ければ足す。同じ所に並べたら `X` → `X-` → `X+` の順に当てる。実装は `app/js/core/overlay.js` と `scripts/packs.py` の 2 つで、`node tests/overlay.mjs` が同じ結果になることを確かめる。

| 一覧 | 名前 | 新しい項目の位置 |
|---|---|---|
| `activities` `ways` `interactions.character` `interactions.targets.*` `memories` `keepsakes` | `id` | 後ろ |
| `reactions.character` `reactions.targets.*` | `id` | 前（合う最初のものを使うため） |
| `pick` | 1 つ目（動きの名前）。組ごと替わる | 後ろ |
| `linger` `layers` | `clip` | 後ろ |
| `autonomy.choices` | `"活動/やり方"` | 後ろ |
| `lines` `skip` `protected` `activities`（条件） `at` `roomState` `requires` `after` `uses` `parts` `season` `weather` `mood` `seat` `lie` `stand` `can` `near` | 文字列、または `text` | 後ろ |
| `label` `close`、条件付きの `clip` | なし（`-` は使えない） | 前 |
| `day.must` `prefer` | なし（`-` は使えない） | 後ろ |

ほかの一覧（時刻の組、`tracks`、`idle`、`screen.chat` など）に `+` `-` を書くと、起動時に止まる。
5. `?instance=<名前>` で開いて確かめる。運用で既定にするなら `index.html` の `<meta name="muse-instance">` を書き換える。

配布するサンプルが例になる。土台は `instances/jolly.json`（`characters/jolly` `rooms/diorama` `behaviors/everyday` `memories/sample-diary`、既定）。

| サンプル | 土台と違うもの | 見るファイル |
|---|---|---|
| `mint`（色違いの子と部屋） | 毛と頬の色、サングラスの枠とヘッドフォンの色。部屋の壁紙・布・木の色 | `instances/mint.json`、`packs/characters/mint/pack.json`、`packs/rooms/mint/pack.json` |
| `cat`（ねこ耳とカーディガン） | GLB、青い毛と頬の色、耳のチャンネル（`rig.parts` `rig.twitch`）、`adapt` | `instances/cat.json`、`packs/characters/cat/pack.json` |
| `late-riser`（朝ねぼう。`cat` が使う） | 起きる時刻と食事などの時間帯、着いたときのひとこと、画面の会話 | `packs/behaviors/late-riser/pack.json` |
| `bear` | くまの子とロフト。体・服・間取り・行動の全部を変えた例 | `instances/bear.json` |

## Muse だけでできる日常の変更

| 変えたいもの | 書き換える場所 |
|---|---|
| 毛・服の色 | キャラクター `fur`、`furs`、`materials` |
| 小物を出す日と時間 | キャラクター `accessories` |
| 時間帯の空や光 | ルーム `looks`、`lookByHour` |
| ランプ・窓の光の色や強さ | ルーム `looks.*.light`、`looks.*.glow` |
| 1 日の過ごし方（候補・時間帯・頻度・好み） | ビヘイビア `day` |
| 表示文 | ビヘイビア `activities` の `label` `soon` `endLabel` |
| 首と背中がついていく量 | ビヘイビア `motion.follow`。動作ごとは `loop` の動作の `follow` |
| 仕草の重なりと続き方 | ビヘイビア `motion.flow` |
| 鼻歌のように続く動き | ビヘイビア `motion.activities.*.layers`、`ways[].motion.layers` |
| 揺れの大きさと速さ | ビヘイビア `idle`、`motion.micro.sway` |
| 動きの種類・頻度 | ビヘイビア `motion.activities`、`motion.random`、`motion.micro` |
| 動きの形（腕の上げ方、首かしげの角度など） | ビヘイビア `motion.clips` |
| セリフと反応 | ビヘイビア `reactions` |
| 道具の置き場所・見た目 | ルーム `props` |
| どの活動でどの道具を使うか、持ち続ける長さ | ビヘイビア `motion.activities.*.linger`、`ways[].motion.linger`。寄り道の頻度は `actions.pick` の重み |
| 道具の持ち方・使う動き | ビヘイビア `motion.props`、`motion.clips`、キャラクター `rig.hands` |
| 道具を使うときのセリフ | ビヘイビア `reactions.actions` |
| 歩く速さ・揺れ方 | ビヘイビア `motion.walk` |
| 歩く道筋、タップできる家具 | ルーム `walk`、`targets` |
| 腕や耳の動く範囲 | キャラクター `rig.parts` |
| 構図・ズームの範囲・近接の角度 | インスタンス `framing`、`camera`、ビヘイビアの `close` |
| 名前・題名・ボタンの文言・タブの時刻 | インスタンス `name`、`title`、`ui` |
| 壁の写真と日記の言葉、思い出のひとこと | 思い出パック `memories` |
| 思い出す活動・頻度、写真の前の動き | ビヘイビア `memories`、`motion.clips` |
| ボードの場所・大きさ・飾る枚数 | ルーム `photos`、`walk.stand.photos` |
| 棚の記念の品、タップしたときのひとこと | 思い出パック `keepsakes` |
| 棚の場所・カードの大きさ・枠数 | ルーム `keepsakes`、`targets.keepsakes` |

形（体、服、家具の造形）を変えるときだけ、Blender で GLB を作り直す。

## 未分離・未実装

| もの | 今の状態 |
|---|---|
| 呼吸の揺れ | `idle` は上下の揺れ（`bob`）だけ。ほかの種類は書くと起動時に止まる |
| 姿勢の種類 | `seat`、`lie`、`stand` の 3 種類がコアにある |
| 歩く道筋 | 床の点とハブを結ぶ折れ線（角は丸める）。家具をよける経路探索はない。新しい部屋では `walk` の点を家具にかからない所に置く |
| 部屋の状態の切り替え | 布団などは着いた瞬間に切り替わる（ふわっと変わらない） |
| 毛の描き方 | 数値はパックにあるが、描画コードは `js/studio/fur.js` と `strands.js` にある。`fur` `face` `occluders` `names` は省けない |
| 画面の文言 | 「いま：」「つぎ」「・プレビュー」、日付の書き方、タブの文字（いま・朝・昼・夕・夜）、「視点を戻す」はコアと index.html にある（日本語の画面として共通）。読み込みが終わるまでの数秒、題名は「部屋」、近接ボタンは「近くで見る」と出る（インスタンスを読むまで名前がわからないため） |
| `?day=` | 日付の数字だけを差し替える（サングラスの偶数日など）。曜日は今日のまま。予定の日付は `?date=` |
| 1 日の予定 | `day` の予定は当日の中で変わらない（天気はその日の天気として 0:00 に予定へ入る）。内部状態は予定を組むためのもので、0:00 にはいつも同じ値から始まる（前の日の疲れは持ち越さない） |
| お出かけ | ドアの前で姿を消すだけ。ドアは開かない |
| 寄り道 | `everyday` は写真を見る `photos`、拭き掃除の `dust`、カップを持って窓辺へ行く `teaWindow`、本を抱えて窓辺へ行く `readWindow` |
| 写真の札 | 写真の上に、時刻カードと同じ見た目の札で出す |
| 思い出の生成 | AI で日記から思い出を作る仕組みはない。思い出パックを手で書き換える（上の「毎晩の日記から思い出を足すとき」）。壁から外れた思い出は話さない（`fits.season` か `fits.dates` があれば季節の飾り直し枠で再び現れる） |
| 季節の飾り直し枠：タイブレーク | 飾り直し枠に合う思い出が複数あると、常に最も新しいものが選ばれる。順に入れ替える仕組みはない |
| 思い出と予定 | 思い出は 1 日の予定を変えない（写真を見に行くのは活動の途中の寄り道） |
| スマホ朝構図 | `framing.homes` は朝ごはんの活動に付いているので、朝ごはんを終えると全景に戻る |
| タブ | ボタンは index.html に 5 つ固定。インスタンスが変えられるのは時刻だけ |
| 既定のインスタンス | `index.html` の `<meta name="muse-instance" content="jolly">` |
| 部屋のコード | 空・雲・雨と雪の作り方は `js/studio/`（`room.js`、`sky.js`）。数値と色は JSON にあるが、形を変えるにはコードを書き換える |
| 道具の形 | 道具の形は `js/studio/props.js` が数値から組む。ほかの形を足すにはコードを書く |
| 道具とのぶつかり | 道具が体や家具にめり込まないことは、クリップの腕の動きと `clear` で合わせている。実行時のぶつかり判定はない |
| 天気 | 日付から決まる疑似天気か、`realWeather` の予報（上の「現実の天気へ切り替えるとき」） |
| 季節の飾り | GLB の部品の出し入れだけ。新しい飾りは GLB に足す |
| 天気表示 | 時刻カードの右に、カードと同じ見た目の小さな札で出す |
| 計測用フック | `window.__museInfo`、`window.__museMotion`、`window.__museLife`（予定の読み出しと時刻のプレビュー）、`window.__museSky`（季節と天気の読み出し、雨と雪を止める・隠す）、`window.__museMemory`（飾った思い出、写真を見に行かせる、札の読み出し）などの検証用関数がコア（`js/core/hooks.js`）に、`window.__studio` が部屋のコードにある。画面からは呼ばれない |

## 動き

コアの動きは 7 つのファイルに分かれる。どれも動きの名前・部品名・セリフを持たず、パックに書かれたとおりに動かす。

| ファイル | 受け持つこと |
|---|---|
| `rig.js` | キャラクターの `rig` からチャンネルを作り、毎フレーム部品を回す。胴の曲げ（`rig.bends`）の角度はここで切り詰めて体に渡す。体の傾きは姿勢の種類ごとの支点で回す（座っていればお尻、立っていれば足、寝ていれば胸）。支点が変わるときは 0.3 秒かけて移す |
| `animator.js` | 動きの再生。活動のループの上に動作を重ね、溶け込ませる。ループの切り替えは 0.8 秒かけて混ぜ、止めた動作も `fade` で溶け出す |
| `locomotion.js` | 歩行。椅子やベッドから降りる、向きを変える、ハブを経由して歩く、向きを変える、上がる（`motion.walk.join` があれば、降りる・上がるは歩きと一続き）。ルームの `swivel` の椅子の向きは、座っているかどうかから毎回決める。速さは両端でなめらかに増減し、歩いている途中で行き先が変わったら、減速して止まってから向きを変える |
| `director.js` | 活動の動作、ランダムな動作、瞬き・視線・揺れ・耳、タップへの反応とセリフ、着いたときのひとこと。乱数は `?seed=` で固定できる |
| `follow.js` | 視線に首と背中がついていく動き（`motion.follow`、動作の `follow`） |
| `flow.js` | 仕草の横と後に別の仕草を選ぶ決まり、仕草のあとに戻る姿勢（`motion.flow`） |
| `layers.js` | ほかの仕草の下で続く動き（`layers`） |
| `linger.js` | 道具を持ち続ける段階（取る・持つ・置く・休む）と、その長さと仕草の時刻。`linger` `keep` `with` `marks` の起動時の検査 |
| `meal.js` | 食事の経過割合から料理の残りを決め、1 段の変化はひと口（`bite`）か 60 秒を待って出す |
| `props.js` | 道具の位置。手のアンカー（両手なら中間）に体の向きと `held` とクリップの回転をかけた位置と、置き場所の間を `<道具>.hold` で行き来する |
| `interact.js` | タップの判定（指が 8 px 以内・0.45 秒以内で離れたものだけ。ドラッグや長押しは数えない）、何をタップしたか（体の箱か、ルームの `targets`）、セリフの吹き出しの位置 |

道具を持つ動作の途中で行き先が変わったら、動作を終えて道具を置いてから歩く。道具を持って行く寄り道（`carry`）の途中なら、取った場所へ戻って置いてから歩く。寄り道の途中で活動が変わったら、道具を置いてから新しい活動の場所へ歩く。道具を持っている間のタップは、`linger` で持ち続けているときは腕を動かさない仕草とセリフ、それ以外はセリフだけ。

活動が変わって居場所が変わると歩く。立つ活動（窓・本棚・ドア・テーブル脇・竿の前）は、ルーム `walk.stand` の点まで歩いて `walk.face` の向きで止まる。ルーム `walk.direct` にある 2 点の間はハブを通らずに直接歩き、`walk.via` はその点に出入りするときに通る点。同じ居場所で姿勢だけ変わるとき（ベッドで寝る→起きて伸び）は、その場で立ち上がる。歩いている間の部屋の状態と小物は、出発した活動と行き先の活動の両方にあるものだけ。行き先のものは着いたときに切り替わる。近接ボタン（`ui.closer`）は着いたときに新しい居場所で構図を取り直す。
