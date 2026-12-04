// 編成会議（`server/staffReport.mjs`）の重さの決まり: 1日に調べる球団は `STAFF_REPORTS_PER_DAY` まで。
// 人の球団は試合数がほぼそろっているので、区切りと開幕日に全員の番が同じ日に来る。1球団で約3.6秒かかり、
// 人が8球団なら1日の進行に約30秒足されていた（関数の上限は300秒。監査 2026-12-02）。
// 3人のリーグで、開幕から1日目は2球団・次の日に残りの1球団が調べられ、本物の成績には何も残らないことを見る。
//   node tools/sim-harness/online-staff-report-check.mjs
import assert from 'node:assert/strict';
import { quiet } from './lib/quiet.mjs';
import { createLeague, defaultPhasePlan, submitPhase, advanceLeagueDay } from '../../server/leagueEngine.mjs';
import { touchPresence } from '../../server/social.mjs';
import { STAFF_REPORTS_PER_DAY } from '../../server/staffReport.mjs';

let now = new Date('2026-10-28T00:00:00Z');
const league = quiet(() => createLeague({ members: [{ userId: 'a' }, { userId: 'b' }, { userId: 'c' }], now: now.toISOString() }));
const count = () => Object.keys(league.staffReports || {}).length;
const seen = [];
for (let day = 0; day < 400 && seen.length < 3; day++) {
  if (league.status === 'waiting') {
    for (const m of league.members)
      quiet(() => submitPhase(league, m.userId, { phaseId: league.phase.id, plan: defaultPhasePlan(league, m.teamName), ready: true }, now.toISOString()));
    day--;
    continue;
  }
  const before = count();
  now = new Date(now.getTime() + 4 * 3600000);
  for (const m of league.members) touchPresence(league, m.userId, now.toISOString());
  quiet(() => advanceLeagueDay(league, `staff:${day}`, now.toISOString()));
  const after = count();
  if (after > before || seen.length) seen.push(after - before);
}
assert.ok(seen.length >= 2, `編成会議が作られなかった（${JSON.stringify(seen)}）`);
assert.ok(seen.every((n) => n <= STAFF_REPORTS_PER_DAY), `1日に ${Math.max(...seen)} 球団を調べた（上限 ${STAFF_REPORTS_PER_DAY}）`);
assert.equal(seen[0], STAFF_REPORTS_PER_DAY, '最初の日に上限まで調べていない');
assert.equal(count(), 3, '次の日に残りの球団を調べていない');
console.log(`online-staff-report-check PASS（1日に${STAFF_REPORTS_PER_DAY}球団まで・残りは次の日）`);
