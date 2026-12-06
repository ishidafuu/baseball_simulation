// 重い球（生まれつきの低回転。`src/game/heavyBall.js`）の検査。
// ⚠ いしだ 2026-12-05「スピンの低い球は作ることができない。ある意味才能」「20以下に付ける」。
//   node tools/sim-harness/heavy-ball-check.mjs
import assert from 'node:assert/strict';
import { markHeavyBall, HEAVY_BALL_SPIN_MAX } from '../../src/game/heavyBall.js';
import { calculateBattedBallPhysics, lowSpinEvMult, SPIN_VALLEY_LOW, SPIN_VALLEY_HIGH } from '../../src/simulation-logic.js';
import { withSeededRandom } from '../../src/game/rng.js';
import { MIGRATIONS } from '../../src/online/leagueMigration.js';
import { ONLINE_SCHEMA } from '../../src/online/shared.js';
import { migrateSaveData, CURRENT_SAVE_VERSION } from '../../src/game/saveMigration.js';
import { createCandidatePlayer } from '../../src/season/playerFactory.js';

const pitcher = (spinRate, extra = {}) => ({ position: 'pitcher', pitching: { spinRate }, ...extra });

// 1. 付ける線は回転20以下。投手と二刀流だけ。一度付いたら回転を伸ばしても消えない
{
  assert.equal(HEAVY_BALL_SPIN_MAX, 20);
  const p20 = pitcher(20);
  assert.equal(markHeavyBall(p20), true);
  assert.equal(p20.pitching.heavyBall, true);
  const p21 = pitcher(21);
  assert.equal(markHeavyBall(p21), false);
  assert.equal(p21.pitching.heavyBall, undefined);
  const fielder = { position: 'short', pitching: { spinRate: 5 } };
  assert.equal(markHeavyBall(fielder), false, '野手に付けた');
  const twoWay = { position: 'short', isTwoWay: true, pitching: { spinRate: 10 } };
  assert.equal(markHeavyBall(twoWay), true, '二刀流に付かない');
  p20.pitching.spinRate = 60;
  assert.equal(markHeavyBall(p20), false);
  assert.equal(p20.pitching.heavyBall, true, '回転を伸ばしたら消えた（才能なので消えない）');
}

// 2. 新しく生まれる選手: 回転20以下の投手にだけ付く
{
  let seen = 0;
  for (let i = 0; i < 400; i++) {
    const p = createCandidatePlayer({ position: 'pitcher' });
    const low = (p.pitching?.spinRate ?? 99) <= HEAVY_BALL_SPIN_MAX;
    assert.equal(!!p.pitching?.heavyBall, low && (p.position === 'pitcher' || !!p.isTwoWay), `回転${p.pitching?.spinRate}の${p.position}の印が違う`);
    if (p.pitching?.heavyBall) seen++;
  }
  console.log(`  生まれた投手400人のうち重い球 ${seen}人`);
}

// 3. 効き目: 直球系を打たれたとき、同じ乱数なら打球の初速と角度が下がる。変化球には効かない
{
  const batter = { meet: 60, power: 60, eye: 50, bats: 'right' };
  const contact = { exitVelocity: 150, meetQuality: 0.8, isContact: true };
  const hit = (heavyBall, type) =>
    withSeededRandom(42, () =>
      calculateBattedBallPhysics(batter, { velocity: 145, throws: 'right', spinRate: 15, heavyBall }, { type, velocity: 145, level: 50 }, contact),
    );
  for (const type of ['straight', 'twoSeam', 'cutter']) {
    const plain = hit(false, type);
    const heavy = hit(true, type);
    assert.ok(heavy.exitVelocity < plain.exitVelocity, `${type}: 重い球で打球が弱くならない`);
    assert.ok(heavy.launchAngle < plain.launchAngle, `${type}: 重い球で打球の角度が下がらない`);
  }
  assert.deepEqual(hit(true, 'slider'), hit(false, 'slider'), '変化球にも重い球が効いている');
}

// 3'. 回転の谷（いしだ 2026-12-06「40〜50が最も打ちやすいゾーンにしたい」）: 直球系は40以上で打球を弱めず、
//     39以下は低いほど弱める（0で×0.94）。51以上は空振りで効く（ここでは打球は変えない）
{
  assert.deepEqual([SPIN_VALLEY_LOW, SPIN_VALLEY_HIGH], [40, 50]);
  for (const spin of [40, 45, 50, 70, 100]) assert.equal(lowSpinEvMult(spin), 1, `回転${spin}で打球が弱まる`);
  assert.ok(Math.abs(lowSpinEvMult(20) - 0.97) < 1e-9);
  assert.ok(Math.abs(lowSpinEvMult(0) - 0.94) < 1e-9);
  assert.ok(lowSpinEvMult(10) < lowSpinEvMult(30), '低いほど打球が弱くならない');
}

// 4. 前からいる選手: オンラインの移行の段（24→25）と一人用の移行（2.18.0）で、いまの回転20以下の投手に付く
{
  const step = MIGRATIONS.find((s) => s.from === 24 && s.to === 25);
  assert.ok(step, '版24→25の段が無い');
  assert.equal(ONLINE_SCHEMA, 25);
  const league = {
    game: {
      teams: { A: { players: [pitcher(18), pitcher(40), { position: 'center', pitching: { spinRate: 10 } }] } },
      released: [pitcher(12)],
    },
  };
  step.apply(league);
  step.apply(league); // 何度当てても同じ
  assert.deepEqual(
    league.game.teams.A.players.map((p) => !!p.pitching.heavyBall),
    [true, false, false],
  );
  assert.equal(league.game.released[0].pitching.heavyBall, true);

  const save = {
    version: '2.17.0',
    teamsData: { A: { players: [pitcher(20), pitcher(21)] } },
    releasedPlayersPool: [pitcher(3)],
  };
  const { data, applied } = migrateSaveData(save);
  assert.ok(applied.includes('2.18.0'), '一人用の移行 2.18.0 が当たらない');
  assert.equal(data.version, CURRENT_SAVE_VERSION);
  assert.deepEqual(data.teamsData.A.players.map((p) => !!p.pitching.heavyBall), [true, false]);
  assert.equal(data.releasedPlayersPool[0].pitching.heavyBall, true);
}

console.log('heavy-ball-check PASS（回転の谷40〜50・回転20以下の投手・二刀流だけ・伸ばしても消えない・直球系だけ弱く低い打球・オンライン版25と一人用2.18.0の移行）');
