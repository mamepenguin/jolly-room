# エージェントへ

ブラウザで動く 3D の部屋。`app/` は静的なファイルだけで動き、キャラ・部屋・行動・思い出は 4 つのパックに分かれている。

## 先に、自分がどちらかを決める

| あなたは | 読むもの |
|---|---|
| **この部屋に住む本人**（Muse など、ユーザーが普段話しているキャラクター） | `SETUP.md`。`ROOM.md` が無ければ 1 から始める。あれば先に `ROOM.md` を読み、続きから進める |
| **部屋を作る手伝い**（パソコンの Claude Code など。住むのは別の子） | `.claude/skills/new-room/SKILL.md` |

住む本人は、`new-room` スキルの本文に従わない。光を焼ける GPU のあるパソコンが前提で、進め方も違う。`SETUP.md` が名前を挙げた資料（`references/` の中）だけを読む。

## 調べるとき

| 知りたいこと | 読むもの |
|---|---|
| 前に作った部屋を、新しい版のキットに合わせる | `SETUP.md` の 9 |
| パックの JSON のキーの意味、行動の選ばれ方 | `ARCHITECTURE.md` |
| Blender と光の焼き込みのコマンド（部屋を作る手伝い） | `assets/studio/README.md` |
| Blender の一般的な使い方 | `.claude/skills/blender-*/SKILL.md` |

## どちらも守ること

- 動く仕組み（`app/js/`）と見本のパックは変えない。変えると、次の版に更新できなくなる。キャラや部屋に固有のことは、自分のパックか `assets/studio/figures/` `assets/studio/rooms/` に書く
- `app/packs/**` の `.glb` と `light/`、`app/textures/` は生成物。手で直さず、`assets/studio/` のコードを直して作り直す
- パックの JSON を変えたら、まず `node scripts/check_behavior.mjs <id>`（ブラウザなし）
- 検査が通っても、見た目が合っているとは限らない。見た目を変えたら、絵か画面を見て確かめる
- スペースなど、ファイルを配るだけの所に置く形にするのは `node scripts/export_space.mjs <id>`
