import { BALL_EFFECTS, PITCHING_FORM_EFFECTS, normalizeAbility } from '../utils/constants.js';
import { naturalGrowthText } from '../utils/naturalGrowth.js';
import { teamLabel } from './gameText.js';
import { getDeception } from '../game/deception.js';
import { describeBatterShape } from '../game/batterZone.js';
import { getBatterType, BATTER_TYPE_LABEL } from '../game/batterType.js';
const n = (value) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;
/** 選手の詳細の「球種」で使う短い名前（項目名の欄に収まらない球種だけ） */
const ARSENAL_SHORT_NAMES = { changeup: 'Cアップ', splitter: 'スプリット' };
const handed = (value) =>
  ({ left: '左', right: '右', switch: '両' })[value] || '—';
// ============================================================
// 能力の並べ方は**効き方で分ける**（いしだ指摘 2026-11-08: 体幹などの細かい値が
// 結局何に効いているのか分からない）。試合に効くもの・疲れと勝負強さ・成長にだけ効くもの。
// 項目ごとの一言の説明は `ABILITY_HELP`（アプリの同じ文は mobile/tools/gen-tables.mjs が Tables.kt に書き出す）。
// ============================================================
export const ABILITY_GROUPS = [
  ['batting', '打撃・走塁'],
  ['pitching', '投球'],
  ['arsenal', '球種'],
  ['fielding', '守備'],
  ['positions', '守備適性'],
  ['body', '体力・精神'],
  ['growth', '成長の素質'],
  ['zone', '打撃の特徴'],
  ['profile', 'プロフィール'],
];

/**
 * 能力の一言の説明（何に・どう効くか）。PC版は項目名に触れる・押すと出し、アプリは押すと出す。
 *
 * アプリの同じ文は `mobile/tools/gen-tables.mjs` がここから Tables.kt に書き出す（直したら書き出し直す。
 *    `app-gen-tables` が食い違いを見る）。
 * ⚠ 数字はゲームの実際の値から書く（マニュアルの数字は古い箇所がある）。出どころ:
 *    - 体力・回復: src/game/autoSimulation.js（試合後の疲労・休養日の回復）
 *    - 精神力: src/game/autoSimulation.js（得点圏の補正）
 *    - 体幹・器用さ: src/season/growthUtils.js（`physiqueMultFor`・`dexterityMult`）
 *    - プロ意識: src/season/campTraining.js（`disciplineMult`・覚醒・衰え始め）
 *    - 守備適性: src/game/autoSimulation.js（`buildDefense` の `fitnessMult`）
 *    ゲーム側の値を変えたら、ここも合わせて直すこと。
 */
export const ABILITY_HELP = {
  ミート: 'ボールに当てる力。安打の出やすさに効く。',
  パワー: '打球の強さ。長打と本塁打に効く。',
  選球眼: 'ボール球を見送る力。四球と三振に効く。',
  走力: '足の速さ。内野安打・走塁・盗塁と、守備の範囲に効く。',
  盗塁技術: '盗塁の成功しやすさ。',
  バント: 'バントの決まりやすさ。',
  打者型: '能力から決まる待ち方の型。相手投手の配球の読み合いに使われる。',
  球速: '速いほど打者が振り遅れる。疲れやスタミナ切れで落ちる。',
  制球: '狙ったコースに投げる力。四球と甘い球の出やすさに効く。',
  スタミナ: '1試合で投げられる量。減るほど球速と制球が落ちる。',
  回転: '直球のノビと変化球のキレ。高いほど空振りが取れ、球種の実際の効きが上がる。練習で伸ばせる。',
  球質: '重い球: 生まれつき回転の少ない直球。直球・ツーシーム・カッターを打たれても芯を外し、打球が弱くゴロになりやすい（空振りは増えない）。回転が20以下で生まれた投手だけが持ち、あとで回転を伸ばしても失わない。',
  出どころ: '球の見えにくさ。打者がタイミングを取りにくく、球種も見分けにくい。生まれつきで変わらない。',
  打撃フォーム: 'オープン・スクエア・クローズの3つ。オープンは内角が得意で外角が苦手、クローズはその逆、スクエアは偏りなし。体格も同じ向きに効く（小柄は内角・大柄は外角が得意）。キャンプの「フォーム改造」で変えられる（成功率は器用さで上下し、成否にかかわらずフォームは変わる）。苦手を消すか、得意を伸ばすかの選択。',
  フォーム: '球速の出方（オーバー1.00倍〜アンダー0.92倍）と、球速・制球の伸びやすさが変わる。',
  守備: '打球の処理のうまさ。失策と、捕れる範囲に効く。',
  肩力: '送球の強さ。外野からの返球・内野の送球・捕手の盗塁阻止に効く。',
  捕手リード: '配球のうまさ。球種の選び方と失投の少なさに効く。制球の良い投手には際どいコースを多く求める。',
  体力: '疲れにくさ。野手は3打席以上出た日の疲れが体力80で12・50で15・20で27（50を下回ると急に増える）、投手は球数あたりの疲れが減る。休んだ日の回復量にも掛かる。目安は体力80で休まず全試合、50で10数試合に1回、20で1試合ごとに休み。',
  回復: '休んだ日に疲れが抜ける量。野手は「体力×25〜85%」、投手は0.7〜1.3倍。野手は疲れが80を超えると抜けにくくなり、120で0.7倍になる（引っぱるほど休ませても抜けにくい）。',
  精神力: '得点圏に走者がいるときだけ効く。打者はミート・パワー、投手は制球が「(精神力−50)÷10」だけ上下する。',
  体幹: 'パワー・肩力・走力・球速・体力の伸びやすさ（0.5〜1.5倍。50で等倍）。試合には効かない。',
  器用さ: 'ミート・選球眼・守備・制球・盗塁・バントの伸びやすさ（0.5〜1.5倍）。フォーム改造・新球種・両打ち・別の守備位置の覚えやすさにも効く。試合には効かない。',
  プロ意識: 'キャンプの伸び（0.5〜1.5倍）、覚醒の起きやすさ（30未満は起きない）、キャンプの伸びが止まる年齢（80で+1歳、100で+2歳）、年度替わりの自然成長の山の位置（50が基準。上は10ごとに0.5歳遅く＝100で2.5歳遅く、下は10ごとに1.15歳早く＝20で3.5歳早く衰え始める）。試合には効かない。',
  成長係数: '能力の伸びやすさの素（0.30〜1.80・年齢を含まない）。出場で積み・疲れたまま出ると削れる変動こみ。年度替わりの年齢曲線を0.1ごとに0.8歳ずらす（1.4なら3.2歳うしろ）ほか、キャンプの伸び（0.7＋0.3×係数）と、キャンプの伸びが止まる年齢（1.0で26歳・1.4で32歳）を決める。',
  自然成長: '年度替わりに、練習しなくても自然に動く分（主な能力1つあたり・1年）。+1.00なら主な能力が平均1上がり、0.00で横ばい、マイナスは衰え。高卒から23〜25歳まで上がって山になり、26歳から徐々に下がって30代前半で0を割る。素質が高い・プロ意識が高い・試合に出て大事に使われている選手は、この山が後ろにずれて長持ちする。キャンプの伸びはこれとは別に乗る。',
  守備適性: 'その位置で守ると、守備・走力・肩力が「0.5＋適性÷200」倍で効く（100で等倍、60で0.8倍）。',
};

/**
 * 能力のデータバーの長さ（0〜100%）。段位と同じ物差し（`normalizeAbility`: 球速は115〜155km/h、
 * スタミナは0〜200を0〜100に直す）。⚠ アプリの `abilityBarFraction`（shared の Text.kt）と同じ式
 */
export function abilityBarPercent(value, label) {
  const v = normalizeAbility(value, label === '球速', label === 'スタミナ');
  return Math.max(0, Math.min(100, Math.round(v)));
}

export function abilityRows(player, group) {
  const b = player.batting || {},
    p = player.pitching || {},
    f = player.physical || {};
  const rows = {
    batting: [
      ['ミート', n(b.meet)],
      ['パワー', n(b.power)],
      ['選球眼', n(b.eye)],
      ['走力', n(f.speed)],
      ['盗塁技術', n(b.steal)],
      ['バント', n(b.bunt)],
      [
        '打者型',
        player.batting ? BATTER_TYPE_LABEL[getBatterType(player)] : null,
      ],
      // ⚠ 打撃フォーム（オープン/スクエア/クローズ）。内外角の得手不得手を動かす
      //    （`src/game/batterZone.js` の `BATTING_STANCES`）。体格も同じ向きに効く。
      //    ⚠ **能力の数字より後ろに置くこと**。先頭に置くと、先頭の行を能力と見て
      //       並べ替える画面（`abilityRows(...)[0]`）が文字を掴む
      ['打撃フォーム', player.batting ? describeBatterShape(player) : null],
    ],
    pitching: [
      ['球速', n(p.velocity)],
      ['制球', n(p.control)],
      ['スタミナ', n(p.stamina)],
      ['回転', n(p.spinRate)],
      ['出どころ', player.pitching ? getDeception(player) : null],
      ['フォーム', PITCHING_FORM_EFFECTS[p.form]?.name || p.form || null],
      // 重い球（生まれつきの低回転。持っている投手だけ出す。`src/game/heavyBall.js`）
      ['球質', p.heavyBall ? '重い球' : null],
    ],
    // ⚠ 走力は「打撃・走塁」、肩力は「守備」に1回だけ出す（以前は身体と守備に2回ずつ出ていた）
    fielding: [
      ['守備', n(player.fielding?.defense)],
      ['肩力', n(f.arm)],
      ['捕手リード', n(player.catching?.lead)],
    ],
    // 試合に効く身体と精神（疲れと、得点圏の勝負強さ）
    body: [
      ['体力', n(f.bodyStamina)],
      ['回復', n(f.recovery)],
      ['精神力', n(player.personality?.mental)],
    ],
    positions: [
      'pitcher',
      'catcher',
      'first',
      'second',
      'third',
      'short',
      'left',
      'center',
      'right',
    ].map((id, i) => [
      ['投手', '捕手', '一塁', '二塁', '三塁', '遊撃', '左翼', '中堅', '右翼'][
        i
      ],
      n(player.positionFitness?.[id]),
    ]),
    // 成長にだけ効く素質。試合の強さには効かない
    growth: [
      ['体幹', n(f.muscle)],
      ['器用さ', n(f.dexterity)],
      ['プロ意識', n(player.personality?.discipline)],
      // ⚠ **素の成長係数も出す**（いしだ 2026-11-22「各選手の詳細能力の成長の素質に、
      //    成長係数を表示してください」）。下の「自然成長」は年齢・出場量こみの
      //    1能力あたりの伸びで、**年齢で変わる**。こちらは年齢を含まない素の個性で、
      //    年齢曲線を何年ずらすか（0.1ごとに0.8歳）を決めている値。
      //    ⚠ 出場による変動（`growthModifier`）を足したうえで 0.3〜1.8 に収める
      //       （`gpClamp` と同じ）。他球団の選手には渡さない値なので、そのときは出さない
      [
        '成長係数',
        n(player.growthPotential) === null
          ? null
          : Math.max(
              0.3,
              Math.min(1.8, player.growthPotential + (player.growthModifier || 0)),
            ).toFixed(2),
      ],
      // ⚠ **出すのは「今年の自然な伸び」**（いしだ 2026-11-20「表示を自然成長の平均と
      //    合わせたい」）。素質（`growthPotential` 0.3〜1.8）は素の個性で、
      //    「平均いくつ伸びるか」を表さない。サーバーが出した値（`naturalGrowth`）は
      //    年齢・出場量・プロ意識・調子まで含めた1能力あたりの伸び。
      //    ⚠ 古いサーバーは渡さないので、そのときは出さない
      //    ⚠ 符号の付け方は一人用と同じ関数（`naturalGrowthText`）。アプリ（`PlayerSheet.kt`）も同じ形
      [
        '自然成長',
        n(player.naturalGrowth) === null
          ? null
          : `${naturalGrowthText(player.naturalGrowth)}/年`,
      ],
    ],
    profile: [
      ['背番号', player.number ?? null],
      ['年齢', n(player.age)],
      ['投げ', handed(f.throws)],
      ['打ち', handed(b.bats)],
      [
        '体格',
        { large: '大柄', medium: '中肉', normal: '中肉', small: '小柄' }[
          f.build
        ] ||
          f.build ||
          null,
      ],
      ['出身高校', player.origin?.highSchool || null],
      ['出身大学', player.origin?.university || null],
      // ⚠ 前所属は内部名。いまの球団名に引き直す（名前を変えた球団が前の名前で出ていた。2026-11-24 監査）
      ['前所属', player.origin?.previousTeam ? teamLabel(player.origin.previousTeam) : null],
    ],
    // ⚠ チェンジアップは「Cアップ」、スプリッターは「スプリット」と畳む（いしだ 2026-11-29。6〜7文字だと項目名の欄（`online.css` の
    //    `min-width`。いまは 5.4em）からはみ出し、その行だけバーと段位の札が右へずれていた）
    arsenal: (p.arsenal || []).map((pitch) => [
      ARSENAL_SHORT_NAMES[pitch.type] || BALL_EFFECTS[pitch.type]?.name || pitch.type,
      n(pitch.level),
    ]),
  };
  return rows[group] || [];
}
