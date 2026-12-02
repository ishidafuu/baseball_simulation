#!/usr/bin/env node
// ============================================================
// 多年次プログレッション検証
//
// 独立リーグモードのフルワールド（ユーザーリーグ + 社会人179 + 他独立 +
// 大学234校 + 高校生プール、計約560チーム/15,000選手）を構築し、実物の年次進行
// （表彰→ドラフト→advanceToNextYear→翌年高校生生成）をN年回して、世界の
// 長期健全性を検証する。
//
// これが捕まえるバグの種別:
//   - プール漏れ/爆発（例: 過去にあった「大学卒業生のリリースプール消失」）
//     → 人口保存の帯で検出
//   - デモグラフィ崩壊（若年層が痩せる/老人だらけになる）→ 年齢ピラミッドで検出
//   - 多年次のクラブ過剰指名 → クラブ指名シェアで検出
//   - 年次進行のクラッシュ（成長/引退/大学/ドラフトのどこかで落ちる）→ 完走で検出
//   - ドラフト規模の暴走 → 総指名数の帯で検出
//
// 使い方:
//   node tools/sim-harness/progression-check.mjs [年数]
//
// 終了コード: 全PASSで0、FAILで1。所要 ≈ 1 + 0.5×年数 秒。
// ============================================================

import './lib/bootstrap.mjs';
import { Report } from './lib/report.mjs';
import { bootstrapWorld, advanceYear, TEAMS_DATA } from './lib/world.mjs';

const YEARS = Number(process.argv[2]) || 5;
console.log(`\n▶ 多年次プログレッション検証: フルワールドを ${YEARS} 年進行`);

const { seasonData: initial } = bootstrapWorld();

// 大会成績の予算ボーナスが年度更新（advanceToNextYear）で入るか: 1年目に社会人4チームの
// 都市対抗本戦を置き、ほかの社会人チームには前年の分（9999）を残しておく。
// 計算の中身は corporate-roster-check が見る。ここは「年度更新から呼ばれ、毎年置き換わる」だけ
const { SRC } = await import('./lib/bootstrap.mjs');
const { createBracket, recordResult } = await import(SRC + '/corporate/toshitaikou.js');
const corpNames = Object.keys(TEAMS_DATA).filter(n => TEAMS_DATA[n]?.corporateData && !TEAMS_DATA[n].independentLeagueId
  && TEAMS_DATA[n].corporateData.type !== 'club');
const bonusTeams = corpNames.slice(0, 4);
const bonusOutsider = corpNames[4];
{
  const b = createBracket(bonusTeams);
  for (let r = 0; r < b.rounds.length; r++) {
    b.rounds[r].forEach((m, i) => {
      if (!m.isBye && m.team1 && m.team2) recordResult(b, r, i, bonusTeams.indexOf(m.team1) < bonusTeams.indexOf(m.team2) ? m.team1 : m.team2, '1-0');
    });
  }
  initial.toshitaikou = { generated: true, mainTournament: { bracket: b, champion: b.champion } };
  TEAMS_DATA[bonusOutsider].corporateData.tournamentBudgetBonus = 9999;
}
const bonusOf = n => TEAMS_DATA[n]?.corporateData?.tournamentBudgetBonus;
let bonusAfterY1 = null, bonusAfterY2 = null;

const history = [];
let crashed = null;
const twoTeams = [];
let sd = initial;
for (let y = 1; y <= YEARS; y++) {
  sd.year = y;
  try {
    const m = advanceYear(sd);
    history.push(m);
    if (y === 1) bonusAfterY1 = [...bonusTeams, bonusOutsider].map(bonusOf);
    if (y === 2) bonusAfterY2 = [...bonusTeams, bonusOutsider].map(bonusOf);
    sd = m.nextSeasonData;
    // 同じ選手 id が2球団に居ないか（年度更新の後）
    const owner = new Map();
    for (const [name, t] of Object.entries(TEAMS_DATA))
      for (const p of t?.players || []) {
        if (owner.has(p.id) && owner.get(p.id) !== name) twoTeams.push(`Y${y} ${p.id} ${p.name} ${owner.get(p.id)}/${name}`);
        owner.set(p.id, name);
      }
  } catch (e) {
    crashed = { year: y, error: e?.message || String(e) };
    break;
  }
}

// --- 年次サマリを表示 ---
console.log('\n  年 | 指名 [高% 大% 社% 独% クラブ] | 人口   引退');
console.log('  ' + '─'.repeat(52));
for (const m of history) {
  const t = m.draftTotal || 1;
  const p = (x) => String(Math.round(x / t * 100)).padStart(2);
  console.log(`  Y${String(m.year).padStart(2)}| ${String(m.draftTotal).padStart(3)} ` +
    `[高${p(m.bySource.highschool)} 大${p(m.bySource.university)} 社${p(m.bySource.corporate)} 独${p(m.bySource.independent)} ク${m.draftClub}] | ` +
    `${String(m.population).padStart(5)}  ${m.retirements}`);
}

const first = history[0], last = history[history.length - 1];
const startPopulation = first?.population || 0;
const maxClubShare = Math.max(...history.map(m => m.draftTotal ? m.draftClub / m.draftTotal * 100 : 0));
const draftMin = Math.min(...history.map(m => m.draftTotal));
const draftMax = Math.max(...history.map(m => m.draftTotal));
const retMin = Math.min(...history.map(m => m.retirements));
const retMax = Math.max(...history.map(m => m.retirements));
const g = last?.ageGroups || {};

const r = new Report(`■ 長期健全性（${history.length}年）`);
r.assert(`${YEARS}年間クラッシュせず完走`, crashed === null,
  crashed ? `Y${crashed.year}: ${crashed.error}` : `${history.length}年完走`);
// 人口保存: 初年比 ±12% を超える増減はプール漏れ/爆発の兆候
r.band('人口保存(最終/初年)', last ? last.population / startPopulation : 0, 0.88, 1.12,
  v => (v * 100).toFixed(1) + '%');
r.band('年間指名数(最小)', draftMin, 60, 140, v => v.toFixed(0) + '名');
r.band('年間指名数(最大)', draftMax, 60, 140, v => v.toFixed(0) + '名');
r.band('クラブ指名シェア(最大)', maxClubShare, 0, 8, v => v.toFixed(1) + '%');
// ⚠ 上限 600 は独立・クラブの新陳代謝（`processLowerTierTurnover`）を入れる前の実測。
//    独立は25歳から年4〜8割が去り、クラブも年齢で引退するので、年550〜620名が正しい姿
//    （人口保存は 99% 台のまま）。帯が落ちたらまず人口保存を見ること
r.band('年間引退数(最小)', retMin, 150, 750, v => v.toFixed(0) + '名');
r.band('年間引退数(最大)', retMax, 150, 750, v => v.toFixed(0) + '名');
// 年齢ピラミッド健全性: 若年層ほど厚い（単調減少）であること
r.assert('年齢ピラミッドが単調減少',
  g['18-21'] > g['22-25'] && g['22-25'] > g['26-29'] &&
  g['26-29'] > g['30-33'] && g['30-33'] > g['34+'],
  `18-21:${g['18-21']} 22-25:${g['22-25']} 26-29:${g['26-29']} 30-33:${g['30-33']} 34+:${g['34+']}`);
r.assert('若年層(18-21)が最大層', g['18-21'] === Math.max(...Object.values(g)), '');
// ポジションバランス: 全年で投手過多/捕手不足に陥っていないか
//
// ⚠ **かつてここに「初期の健全値: 投手~30%」と書いて帯を 22〜42% にしていたが、
//    腐っていた**。その後 高校生プールの投手比率を 41%→51% に、大学プールを
//    19%→50.5% に是正してある（CLAUDE.md「大学プールの投手比率が19%しかなかった」）
//    ので、**世界全体の投手シェアは 45% 台が正しい姿**。実測すると1年目から
//    45.7% で、6年進めても 45.5% と**ドリフトではなく生成時点の値**だった
//    （投手45.6 / 捕手8.3 / 内野24.1 / 外野22.0）。
//    ⚠ 帯だけ見て「投手過多の回帰が起きた」と読まないこと——**検査の方が古かった**。
const posMaxPitcher = Math.max(...history.map(m => m.positions.pitcher));
const posMinCatcher = Math.min(...history.map(m => m.positions.catcher));
r.band('投手シェア(最大)', posMaxPitcher, 40, 50, v => v.toFixed(1) + '%');
r.band('捕手シェア(最小)', posMinCatcher, 5, 12, v => v.toFixed(1) + '%');

// ⚠ **OB名鑑（`npbAlumni`）のレコードが壊れていないこと**。
//    かつて `npbDraft.js` に push するブロックが2つあり、片方は
//    `{name, position, npbTeam, draftRound, year}` だけの旧形式で**同じ選手を
//    二重登録**していた。playerId を持たないので重複ガードをすり抜け、能力も
//    持たないので `evaluateNpbAbility` が既定値（投手37.5 / 野手38.6）を返し続ける。
//    実測で npbAlumni の **50%** が幽霊になり、`npbRosterLines` の分位を押し下げて
//    一軍の線を狂わせていた（見かけの一軍到達率が実NPBに偶然一致して見えた）。
//    画面側も `a.draftYear` が無くて「undefined年目」と出た。
const alumni = [];
for (const t of Object.values(TEAMS_DATA)) for (const a of (t.npbAlumni || [])) alumni.push(a);
const ghosts = alumni.filter(a => a.playerId == null || a.draftYear == null
  || (!a.pitching && !a.batting));
const dupKeys = new Set();
let dupes = 0;
for (const a of alumni) {
  const k = `${a.playerId}:${a.draftYear}`;
  if (dupKeys.has(k)) dupes++; else dupKeys.add(k);
}
r.assert('OB名鑑に能力なしの幽霊レコードが無い', ghosts.length === 0,
  `${alumni.length}件中 ${ghosts.length}件が playerId/draftYear/能力 のいずれかを欠く`);
r.assert('OB名鑑に同一選手の二重登録が無い', dupes === 0, `重複 ${dupes}件`);
r.assert('同じ選手 id が2球団に居ない（毎年の年度更新の後）', twoTeams.length === 0, twoTeams.length ? `${twoTeams.length}件 例: ${twoTeams.slice(0, 3).join(' / ')}` : '0件');
// 4チームの都市対抗: 優勝2000・準優勝1000・ベスト4（初戦負け）500。出ていない球団は0
r.assert('大会成績の予算ボーナスが年度更新で入る（優勝/準優勝/ベスト4/不出場）',
  JSON.stringify(bonusAfterY1) === JSON.stringify([2000, 1000, 500, 500, 0]), `1年目の後: ${JSON.stringify(bonusAfterY1)}`);
if (YEARS >= 2) {
  r.assert('大会の無い翌年は大会成績ボーナスが0に戻る（持ち越さない）',
    bonusAfterY2?.every(v => !v), `2年目の後: ${JSON.stringify(bonusAfterY2)}`);
}
r.print();

// --- 参考: ドラフト比率の推移（初年が最も忠実）---
if (first) {
  const t = first.draftTotal || 1;
  console.log(`  初年ドラフト比率(最も忠実): 高${Math.round(first.bySource.highschool/t*100)}% ` +
    `大${Math.round(first.bySource.university/t*100)}% 社${Math.round(first.bySource.corporate/t*100)}% ` +
    `独${Math.round(first.bySource.independent/t*100)}%  （CLAUDE.md目標: 高30/大35/社20/独14）`);
  console.log('  注) 年を追うと高校比率が上がる傾向は、実試合を消化せず出場由来の成長/表彰を');
  console.log('      過小評価する近似の影響を含む。比率推移は参考値、クラブ/人口/年齢が合否対象。\n');
}

process.exit(r.passed ? 0 : 1);
