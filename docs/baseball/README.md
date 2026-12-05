# 野球シミュレーター 遊び方の説明書

合わせた版: main `0e8e1456`（2026-12-04）

遊ぶ人（使う人）向けの説明書です。原作者さんと、あとから入る共同開発者が「どの画面で何ができるか」を早くつかむためのもので、作りの説明は [開発ガイド](../../開発ガイド.md) と [CLAUDE.md](../../CLAUDE.md) にあります。

## 遊び方は3つ

| | どこで | 中身 | 説明 |
|---|---|---|---|
| 一人用 | ブラウザ（`npm run dev`） | 大学・社会人・独立リーグから1球団を選び、何年も育てる | [一人用を始める](solo-start.md) |
| オンライン | ブラウザ（PC・スマホ）の `/online` | 2部制12球団のリーグを、何人かで1週間に1シーズンずつ回す | [ホーム](online-home.md) から |
| アプリ「NEXT STAGE」 | Android | オンラインと同じリーグを手元で見る・指示を送る | [アプリ](app.md) |

## 導入（絵で見る）

| ページ | 何が分かるか |
|---|---|
| [一人用を始める](solo-start.md) | タイトル画面と、3つのモードの選び方 |
| [オンラインのホーム](online-home.md) | PC のホームの各部と、左メニューのまとまり |
| [スタメン設定・投手起用](online-lineup.md) | 打順・守備・控えの入れ替え方、投手の役割 |
| [1年の流れと手続き](online-moves.md) | シーズン→契約更改→トライアウト→キャンプの順番、トレード |
| [試合を見る](online-games.md) | 試合結果から開く成績・打席速報・動きで見る |
| [スマホで遊ぶ](online-phone.md) | スマホ幅のホームと入口 |
| [アプリ](app.md) | Android アプリの位置づけ（絵はまだ） |

## 詳しい資料（書き直さずにリンク）

| 資料 | 中身 |
|---|---|
| ゲーム内の「マニュアル」（[`src/components/manual/`](../../src/components/manual/)） | 能力・疲労・配球・キャンプ・成長・進路などの決まり。一人用のタイトル画面から開ける |
| [仕様書.md](../../仕様書.md)・[ゲームフロー.md](../../ゲームフロー.md) | 球種・物理・試合の進み方（一人用の試合の作り） |
| [docs/online/README.md](../online/README.md) | オンライン版の起動と運用 |
| [docs/online/PYRAMID_LEAGUE.md](../online/PYRAMID_LEAGUE.md) | オンラインのリーグの決まり（時間軸・トレード・自由契約など） |
| [docs/online/PC_GAMEPLAY.md](../online/PC_GAMEPLAY.md)・[MOBILE_LAYOUT.md](../online/MOBILE_LAYOUT.md) | オンラインの PC・スマホの画面の決め事 |
| [mobile/README.md](../../mobile/README.md) | Android アプリの作り |

## この説明書の直し方

- 絵は手で撮らない。[screens.tsv](screens.tsv)（撮る場面と操作）と [marks.tsv](marks.tsv)（赤い枠の場所）に書き、`npm run build` のあと `npm run docs:shots` で全部を撮り直す（約2分。名前を付けるとその絵だけ）。書き方は [tools/docs/capture-screens.mjs](../../tools/docs/capture-screens.mjs) の頭。
- 撮る場面を探すときは `npm run docs:survey -- online-pc --steps "nav:トレード" --every 500 --count 8`（一定間隔で撮って一覧の絵を `tools/doc-survey/` に作る）。
- オンラインの絵は、サーバーを立てずに検査の道具で作った「参加者1人・開幕から30ターン進めたリーグ」で撮る。乱数は種で固定してあるので、同じコードなら同じ絵になる（動きを撮る GIF だけは、コマの間合いで毎回少し違う）。
- 画面を変えたら `npm run docs:sync` で、合わせた版から後の「見える場所を変えたコミット」の一覧を見る。説明書に書いたら `npm run docs:sync -- --mark` で上の「合わせた版」を進める（総合監査のたびに流す。[docs/review-routine.md](../review-routine.md)）。
