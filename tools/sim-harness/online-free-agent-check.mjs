// ============================================================
// 自由契約の選手（シーズン中の獲得。先方要望 #18。`server/freeAgents.mjs`）の検査。
//
//   1. 対象は解雇された元プロだけ（大学卒業生・高卒の不指名者は出ない）
//   2. 同じ選手に申し込みが重なったら前年の順位が下の球団が獲る。人の球団と CPU が重なったら人が獲る
//   3. 週1人の上限・名簿の上限・自分で解雇した選手を断る
//   4. CPU は人数が減ったときだけ獲り、ふだんは獲らない
//   5. 獲った選手の CPU の値段はその年は1で、年が替わるとふつうに戻る（画面の見込みメーターとサーバーが一致）
//   6. 自主トレで伸びるのは条件に合う選手だけで、伸び幅が決めた範囲に収まる
//   7. 前の版（23）の保存を読んで、新しい版で動く
// ============================================================
import assert from 'node:assert/strict';
import {
  createLeague,
  defaultPhasePlan,
  submitPhase,
  advanceLeagueDay,
} from '../../server/leagueEngine.mjs';
import {
  claimFreeAgent,
  freeAgentWindowOpen,
  jstWeekKey,
  cpuNeedOf,
  applySelfTraining,
  SELF_TRAIN_MAX_AGE,
  SELF_TRAIN_DISCIPLINE,
  SELF_TRAIN_GAIN,
  SELF_TRAIN_RATE,
} from '../../server/freeAgents.mjs';
import { createTradeJudge } from '../../server/tradeJudge.mjs';
import { projectLeague, projectTeamInfo } from '../../server/projection.mjs';
import { setTradeValues } from '../../src/online/tradeSearch.js';
import { ROSTER_LIMIT, ONLINE_SCHEMA } from '../../src/online/shared.js';
import { migrateLeague } from '../../src/online/leagueMigration.js';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const clone = (v) => JSON.parse(JSON.stringify(v));
// 月曜（JST）の朝。シーズンの1週間の中で進める
const MON = '2026-11-30T00:30:00.000Z';
const TUE = '2026-12-01T00:30:00.000Z';
const NEXT_MON = '2026-12-07T00:30:00.000Z';

const league = createLeague({ members: [{ userId: 'a' }, { userId: 'b' }], now: MON });
const resolveDefaults = () => {
  const phaseId = league.phase.id;
  for (const m of league.members)
    submitPhase(league, m.userId, { phaseId, plan: defaultPhasePlan(league, m.teamName), ready: true }, MON);
};
resolveDefaults();
resolveDefaults();
assert.equal(league.phase, null, '初期メンバーとキャンプの後はシーズン');
assert.ok(freeAgentWindowOpen(league), '公式戦の間は申し込める');

const year = league.season.year;
const names = league.season.settings.teamNames;
const [A, B] = league.members.map((m) => m.teamName);
const cpuTeams = names.filter((n) => n !== A && n !== B);

// ---- プールを作る（外の球団の選手を写して、元プロと大学卒業生に分ける） ----
const outside = Object.entries(league.game.teams).find(
  ([n, t]) => !names.includes(n) && (t.players || []).length > 20 && !t.universityData,
);
assert.ok(outside, '写す元の外の球団がある');
let nextId = 9_000_000;
const make = (from, extra) => ({ ...clone(from), id: nextId++, isStarter: false, battingOrder: 0, ...extra });
const src = outside[1].players;
const pitcherSrc = src.filter((p) => p.position === 'pitcher');
const catcherSrc = src.filter((p) => p.position === 'catcher');
const fielderSrc = src.filter((p) => !['pitcher', 'catcher'].includes(p.position));
assert.ok(pitcherSrc.length && catcherSrc.length && fielderSrc.length);
const exPro = (from, team, extra = {}) =>
  make(from, { previousTeam: team, releasedYear: year - 1, attemptsInPool: 1, seasonFinalizedYear: year - 1, ...extra });
const cpuA = cpuTeams[0];
const target = exPro(fielderSrc[0], cpuA, { name: '的場一郎' });
const ownA = exPro(fielderSrc[1], A, { name: '元自軍二郎' });
const catcherBest = exPro(catcherSrc[0], cpuA, { name: '捕手一番', fielding: { ...catcherSrc[0].fielding, defense: 90 } });
const catcherNext = exPro(catcherSrc[0], cpuA, { name: '捕手二番', fielding: { ...catcherSrc[0].fielding, defense: 40 } });
const pitcherEx = exPro(pitcherSrc[0], cpuA, { name: '投手三郎' });
const graduate = make(fielderSrc[2], { name: '大卒四郎', origin: 'university', isReleasedCandidate: true });
// ⚠ 元から居るプールは外す（捕手の数などを決めた形にする）
league.game.released = [target, ownA, catcherBest, catcherNext, pitcherEx, graduate];

// 1回進めると芯の一覧ができる（CPU は満員なので獲らない＝4 の前半）
const before = Object.fromEntries(names.map((n) => [n, league.game.teams[n].players.length]));
for (const n of cpuTeams) assert.equal(cpuNeedOf(league.game.teams[n].players), null, `${n} は足りている`);
advanceLeagueDay(league, 'fa:list', MON);
for (const n of cpuTeams)
  assert.equal(league.game.teams[n].players.length, before[n], 'CPU は人数が足りていれば獲らない');
const listed = league.freeAgents.players.map((p) => p.name).sort();
assert.deepEqual(
  listed,
  ['元自軍二郎', '捕手一番', '捕手二番', '投手三郎', '的場一郎'].sort(),
  '対象は解雇された元プロだけ（大学卒業生は出ない）',
);
const viewA = projectLeague({ league, sessions: {} }, 'a', null, null);
assert.ok(viewA.freeAgents, 'ビューに一覧がある');
assert.ok(!viewA.freeAgents.players.some((p) => p.name === '大卒四郎'));
assert.equal(viewA.freeAgents.players.find((p) => p.name === '元自軍二郎').ownRelease, true);
assert.equal(viewA.freeAgents.players.find((p) => p.name === '的場一郎').yearsFree, 1);

// 画面（PC の表・スマホのカード）を描いてみる（esbuild でまとめて renderToString。`online-panels-render-check` と同じやり方）
{
  const here = dirname(fileURLToPath(import.meta.url));
  const out = await build({
    stdin: {
      contents: `import React from 'react';
import { renderToString } from 'react-dom/server';
import FreeAgentPanel from '../../src/online/FreeAgentPanel.jsx';
import { setTeamLabels } from '../../src/online/gameText.js';
export { React, renderToString, FreeAgentPanel, setTeamLabels };`,
      resolveDir: here,
      loader: 'jsx',
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
    jsx: 'automatic',
    loader: { '.js': 'jsx', '.css': 'empty' },
    logLevel: 'error',
    banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  });
  const dir = await mkdtemp(join(tmpdir(), 'free-agent-'));
  try {
    const file = join(dir, 'panel.mjs');
    await writeFile(file, out.outputFiles[0].text);
    const { React, renderToString, FreeAgentPanel, setTeamLabels } = await import(file);
    setTeamLabels(viewA.teamLabels);
    const props = { view: viewA, busy: false, run: () => {}, command: () => {} };
    for (const mobile of [false, true]) {
      const html = renderToString(React.createElement(FreeAgentPanel, { ...props, mobile }));
      assert.match(html, /自由契約の選手/);
      assert.match(html, /的場一郎/);
      assert.match(html, /申し込む/);
      assert.match(html, /今週の獲得 <b>0(<!-- -->)?\/1<\/b>/);
      assert.doesNotMatch(html, /大卒四郎/, '大学卒業生は出ない');
      assert.match(html, /自分で解雇した選手/, '自分で解雇した選手は押せない理由を出す');
    }
    // 期間の外（一覧が無い）は何も描かない
    assert.equal(renderToString(React.createElement(FreeAgentPanel, { ...props, view: { ...viewA, freeAgents: null } })), '');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// ---- 3. 断るもの ----
assert.throws(() => claimFreeAgent(league, 'a', { playerId: ownA.id }, TUE), /自分で解雇/);
assert.throws(() => claimFreeAgent(league, 'a', { playerId: graduate.id }, TUE), /獲得できません/);

// ---- 2. 重なったら前年の順位が下の球団。B を下にする ----
league.history.push({
  year: year - 1,
  standings: names.map((team) => ({ team, winRate: team === B ? 0.3 : team === A ? 0.6 : 0.5 })),
});
claimFreeAgent(league, 'a', { playerId: target.id }, TUE);
claimFreeAgent(league, 'b', { playerId: target.id }, TUE);
// 出し直しは差し替え（1球団1つ）
claimFreeAgent(league, 'a', { playerId: catcherNext.id }, TUE);
claimFreeAgent(league, 'a', { playerId: target.id }, TUE);
assert.equal(league.freeAgentClaims.filter((c) => c.team === A).length, 1);
advanceLeagueDay(league, 'fa:claims', TUE);
const teamB = league.game.teams[B].players;
const signed = teamB.find((p) => p.name === '的場一郎');
assert.ok(signed, '前年の順位が下の B が獲る');
assert.equal(signed.freeSignedYear, year, '獲った選手に印');
assert.ok(!league.game.teams[A].players.some((p) => p.name === '的場一郎'));
const inboxA = league.members.find((m) => m.userId === 'a').inbox;
assert.ok(inboxA.some((n) => n.type === 'freeAgentMissed' && /先に獲得/.test(n.text)), 'A に獲れなかった知らせ');
const inboxB = league.members.find((m) => m.userId === 'b').inbox;
assert.ok(inboxB.some((n) => n.type === 'freeAgentSigned'), 'B に獲った知らせ');
assert.ok(
  league.transactions.some((t) => t.kind === 'signing' && t.moves.some((m) => m.name === '的場一郎' && m.to === B)),
  '取引の記録に入団',
);
assert.ok(signed.careerHistory.some((h) => h.type === 'independent' && h.year === year && h.label === B));
assert.ok(!league.game.released.some((p) => p.id === target.id), 'プールから抜ける');
assert.ok(!league.freeAgents.players.some((p) => p.id === target.id), '一覧から消える');

// 週1人の上限（同じ週）。翌週はまた申し込める
assert.throws(() => claimFreeAgent(league, 'b', { playerId: pitcherEx.id }, TUE), /今週はもう1人/);
assert.equal(league.freeAgentSigned[B], jstWeekKey(TUE));
claimFreeAgent(league, 'b', { playerId: pitcherEx.id }, NEXT_MON);
claimFreeAgent(league, 'b', { withdraw: true }, NEXT_MON);
assert.equal((league.freeAgentClaims || []).length, 0, '取り下げ');

// 名簿の上限
{
  const saved = league.game.teams[A].players;
  const filler = saved.slice(0, ROSTER_LIMIT - saved.length).map((p) => ({ ...p, id: nextId++ }));
  league.game.teams[A].players = [...saved, ...filler];
  assert.equal(league.game.teams[A].players.length, ROSTER_LIMIT);
  assert.throws(() => claimFreeAgent(league, 'a', { playerId: pitcherEx.id }, TUE), /上限/);
  league.game.teams[A].players = saved;
}

// ---- 5. トレードの値段 ----
const teams = Object.fromEntries(names.map((n) => [n, league.game.teams[n].players]));
const judge = createTradeJudge(teams, { year });
const signedNow = league.game.teams[B].players.find((p) => p.name === '的場一郎');
assert.equal(judge.valueOf(signedNow), 1, '受け取る側の値段は1');
assert.ok(judge.valueOf(signedNow, B) > 1, '出す側はふつうの値段（監査 2026-12-02）');
assert.deepEqual(judge.setValuesOf([signedNow], B), [judge.valueOf(signedNow, B)], 'まとめて出すときもふつうの値段');
assert.equal(judge.setValuesOf([signedNow])[0], 1, '球団名なし（受け取る）は1');
const nextYear = createTradeJudge(teams, { year: year + 1 });
assert.ok(nextYear.valueOf(signedNow) > 1, '年が替わるとふつうの値段に戻る');
// 画面の見込みメーター（サーバーが載せた値段と印）とサーバーの判断が一致する
const info = projectTeamInfo({ league, sessions: {} }, 'a', B);
const shown = info.roster.find((p) => p.id === signedNow.id);
assert.equal(shown.freeSigned, true, '名簿に印');

// ---- 4 の後半と 2 の後半: CPU は捕手0人になったら獲る。人の申し込みと重なったら人が先 ----
{
  const cpu = league.game.teams[cpuA];
  cpu.players = cpu.players.filter((p) => p.position !== 'catcher');
  assert.equal(cpuNeedOf(cpu.players), 'catcher');
  claimFreeAgent(league, 'a', { playerId: catcherBest.id }, NEXT_MON);
  advanceLeagueDay(league, 'fa:cpu', NEXT_MON);
  assert.ok(league.game.teams[A].players.some((p) => p.name === '捕手一番'), '人の球団が先に獲る');
  const cpuCatchers = league.game.teams[cpuA].players.filter((p) => p.position === 'catcher');
  assert.deepEqual(cpuCatchers.map((p) => p.name), ['捕手二番'], 'CPU は残った捕手を獲る');
  assert.equal(cpuCatchers[0].freeSignedYear, year);
  // ⚠ 監査 2026-12-02: CPU が自由契約で獲った選手を、人がつまらない選手1人で引き取れないこと。
  //    CPU が出すときの値段（事情こみ・画面の元の値段 `tradeBase`）はふつう、受け取るときだけ1
  {
    const now = createTradeJudge(Object.fromEntries(names.map((n) => [n, league.game.teams[n].players])), { year });
    const signedCpu = cpuCatchers[0];
    assert.ok(now.valueOf(signedCpu, cpuA) > 1, 'CPU が自由契約で獲った選手を値段1で出す');
    const cpuInfo = projectTeamInfo({ league, sessions: {} }, 'a', cpuA);
    const row = cpuInfo.roster.find((p) => p.id === signedCpu.id);
    assert.equal(row.freeSigned, true);
    assert.ok(row.tradeValue > 1 && row.tradeBase > 1, '画面の値段が1');
    assert.deepEqual(
      setTradeValues(cpuInfo.roster, [row], (p) => p.tradeBase),
      now.setValuesOf([signedCpu], cpuA),
      'Web の見込み（CPU が出す）とサーバーの値段が違う',
    );
  }
  // 次の日は足りているので獲らない
  const size = league.game.teams[cpuA].players.length;
  advanceLeagueDay(league, 'fa:cpu2', NEXT_MON);
  assert.equal(league.game.teams[cpuA].players.length, size, '足りたら獲らない');
}

// ---- 4 の続き: おるすばん中の人の球団は、監督が CPU と同じく補う（いしだ 2026-12-03）。来ている人は補わない ----
{
  const memberB = league.members.find((m) => m.teamName === B);
  const memberA = league.members.find((m) => m.teamName === A);
  for (const name of [A, B])
    league.game.teams[name].players = league.game.teams[name].players.filter((p) => p.position !== 'catcher');
  league.game.released.push(
    exPro(catcherSrc[0], cpuA, { name: '捕手五番' }),
    exPro(catcherSrc[0], cpuA, { name: '捕手六番' }),
  );
  memberB.away = true;
  // ⚠ 来ている人は「来た時刻」も今にする（古いと進行の頭でおるすばんになる。`markAway`）
  Object.assign(memberA, { away: false, lastSeenAt: NEXT_MON });
  advanceLeagueDay(league, 'fa:away', NEXT_MON);
  const catchersOf = (name) => league.game.teams[name].players.filter((p) => p.position === 'catcher');
  assert.equal(catchersOf(B).length, 1, 'おるすばんの球団が捕手0人のまま（監督が補っていない）');
  assert.ok(
    (memberB.inbox || []).some((m) => /おるすばんの間に、監督が/.test(m.text || '')),
    'おるすばんの補充のお知らせが無い',
  );
  assert.equal(catchersOf(A).length, 0, '来ている人の球団を勝手に補った');
  memberB.away = false;
}

// ---- 6. 自主トレ ----
{
  const base = fielderSrc[3];
  const pool = [];
  for (let i = 0; i < 400; i++) {
    const age = 20 + (i % 12); // 20〜31
    const discipline = 40 + ((i * 7) % 60); // 40〜99
    pool.push(make(base, { age, personality: { discipline, mental: 50 }, batting: { ...base.batting, meet: 40, power: 40, eye: 40 } }));
  }
  const pitcher = make(pitcherSrc[0], { age: 22, personality: { discipline: 90, mental: 50 } });
  pool.push(pitcher);
  const before = clone(pool);
  const count = applySelfTraining(pool, year + 1);
  const eligible = before.filter((p) => p.age <= SELF_TRAIN_MAX_AGE && p.personality.discipline >= SELF_TRAIN_DISCIPLINE);
  assert.ok(count > 0 && count <= eligible.length);
  const rate = count / eligible.length;
  assert.ok(Math.abs(rate - SELF_TRAIN_RATE) < 0.15, `伸びる割合が決めた値の近く（${rate.toFixed(2)}）`);
  const [lo, hi] = SELF_TRAIN_GAIN;
  pool.forEach((p, i) => {
    const was = before[i];
    const ok = was.age <= SELF_TRAIN_MAX_AGE && was.personality.discipline >= SELF_TRAIN_DISCIPLINE;
    if (!p.selfTrained) {
      assert.deepEqual(p.batting, was.batting, '伸びない人は変わらない');
      return;
    }
    assert.ok(ok, '伸びるのは条件に合う人だけ');
    assert.equal(p.selfTrained, year + 1);
    if (p.position === 'pitcher') return;
    for (const key of ['meet', 'power', 'eye']) {
      const gain = p.batting[key] - was.batting[key];
      assert.ok(gain >= lo && gain <= hi, `伸び幅 ${gain} が ${lo}〜${hi}`);
    }
  });
  // 次の年は選び直す（前の年の印は外れる）
  const old = { ...pool.find((p) => p.selfTrained), age: 40 };
  applySelfTraining([old], year + 2);
  assert.equal(old.selfTrained, undefined, '条件から外れたら印も外れる');
}

// ---- 7. 移行: 23 の保存を読んで動く ----
{
  const old = clone(league);
  old.schema = 23;
  delete old.freeAgents;
  delete old.freeAgentClaims;
  delete old.freeAgentSigned;
  for (const n of names) for (const p of old.game.teams[n].players) delete p.freeSignedYear;
  const { changed } = migrateLeague(old, { now: NEXT_MON });
  assert.ok(changed);
  assert.equal(old.schema, ONLINE_SCHEMA);
  advanceLeagueDay(old, 'fa:migrated', NEXT_MON);
  assert.ok(old.freeAgents, '移行した保存でも一覧ができる');
  claimFreeAgent(old, 'a', { playerId: pitcherEx.id }, NEXT_MON);
}

console.log(
  'online-free-agent-check PASS（対象は元プロだけ・前年下位が優先・人が CPU より先・週1人・上限・自分で解雇は不可・CPU は足りないときだけ・受け取るときの値段は1・出すときはふつう・自主トレの条件と幅・版23から移行）',
);
