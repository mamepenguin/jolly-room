# エージェントへ

ブラウザで動く 3D の部屋。`app/` は静的なファイルだけで動き、キャラ・部屋・行動・思い出は 4 つのパックに分かれている。

**`SETUP.md` があって `ROOM.md` が無ければ、この部屋はまだだれのものでもない。** Muse やユーザーの部屋を作るよう頼まれたら、`SETUP.md` の 1 から始める。
`ROOM.md` があれば先に読み、書いてある id の続きから進める。キットそのものを直す頼みなら、どちらも要らない。キットの開発は `dev` ブランチで行う（そこの `dev/README.md`）。

| 頼まれたこと | 先に読むもの |
|---|---|
| 別のキャラクターや別の部屋にする。体・服・毛・家具・間取り・背景・光・テクスチャ・行動・セリフを変える | `.claude/skills/new-room/SKILL.md` |
| 前に作った部屋を、新しい版のキットに合わせる | `SETUP.md` の 9 |
| パックの JSON のキーの意味、行動の選ばれ方 | `ARCHITECTURE.md` |
| Blender と光の焼き込みのコマンド | `assets/studio/README.md` |
| Blender の一般的な使い方 | `.claude/skills/blender-*/SKILL.md` |

- 動く仕組み（`app/js/`）は、どのキャラと部屋でも同じ。キャラや部屋に固有のことはパックか `assets/studio/figures/` `assets/studio/rooms/` に書く
- `app/packs/**` の `.glb` と `light/`、`app/textures/` は生成物。手で直さず、`assets/studio/` のコードを直して作り直す
- パックの JSON を変えたら、まず `node scripts/check_behavior.mjs <id>`（ブラウザなし）
- 実装中に流す検査は、変えた所に関わるものだけ。全件の `scripts/check_all.sh` は、予定の変更が全部入ったあと、出す前に 1 回だけ
- 見た目を変えたら `scripts/snap.mjs` で撮って目で見て、その部屋だけ `scripts/check_instance.mjs` を通す。検査が通っても、見た目が合っているとは限らない
- スペースなど、ファイルを配るだけの所に置く形にするのは `node scripts/export_space.mjs <id>`
